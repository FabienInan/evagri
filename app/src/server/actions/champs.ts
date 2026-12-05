"use server"

import { utilisateurPourZone, verifierZone } from "@/lib/session"
import { revalidatePath } from "next/cache"
import { Prisma } from "@prisma/client"
import {
  createChampEnrichissable,
  findChampByOrganisationAndCode,
  listChampsEnrichissablesByOrganisation,
  setChampActif,
  updateChampEnrichissable,
} from "@/repositories/champs.repository"
import { listTypologiesByOrganisation } from "@/repositories/typologie.repository"
import { deriveEstLectureSeule, formatChampInputErrors, normalizeChampInput, validateChampConfig } from "@/lib/champs"
import { IMPORTED_FIELDS } from "@/lib/imported-fields"
import { inferTypeDonneesFromRule } from "@/lib/calculator"
import { recalculerChampsCalcules } from "@/services/calcul.service"
import { placeChampInFicheLayout } from "@/server/fiche-layout"
import type { ChampEnrichissableConfig, ChampEnrichissableInput, TypeDonneesChamp } from "@/types/champ"
import { champInputSchema, type ChampInput } from "@/validators/champ.validator"
import { journaliser } from "@/server/journal"

export type { ChampInput } from "@/validators/champ.validator"

export async function listChamps() {
  const utilisateur = await utilisateurPourZone("configuration")
  if (!utilisateur) return []
  return listChampsEnrichissablesByOrganisation(utilisateur.organisationId)
}

export async function listTypologies() {
  const utilisateur = await utilisateurPourZone("configuration")
  if (!utilisateur) return []
  return listTypologiesByOrganisation(utilisateur.organisationId)
}

/**
 * Server actions return errors instead of throwing them: in production Next.js masks the message of a
 * thrown action error, so a validation message would reach the user as a generic error.
 */
export type ChampActionResult = { ok: true } | { ok: false; error: string }

/** A creation returns the created champ so callers can update local state without reloading. */
export type CreateChampResult =
  | { ok: true; champ: ChampEnrichissableConfig }
  | { ok: false; error: string }

/** safeParse so a ZodError is never surfaced as raw JSON, and its issues become a readable sentence. */
function parseChampInput(
  input: ChampInput
): { ok: true; data: ChampEnrichissableInput } | { ok: false; error: string } {
  const result = champInputSchema.safeParse(input)
  if (!result.success) {
    return { ok: false, error: formatChampInputErrors(result.error) }
  }
  return { ok: true, data: result.data }
}

/**
 * Catalogue the validation of a champ needs: the type of every imported field and of every other champ of the
 * organisation, and the rules those other champs carry. The champ being saved (`selfId`, absent on creation) is
 * excluded; its stored version is returned as `previous`.
 */
async function loadChampCatalogue(organisationId: string, selfId?: string) {
  const champs = await listChampsEnrichissablesByOrganisation(organisationId)
  const previous = champs.find((champ) => champ.id === selfId)
  // A champ can carry the code of an imported field (its own row); that code is not a conflict for itself.
  const knownFields = new Map<string, TypeDonneesChamp>(
    IMPORTED_FIELDS.filter((f) => f.code !== previous?.codeMachine).map((f) => [f.code, f.typeDonnees])
  )
  const otherRules = new Map<string, string>()

  for (const champ of champs) {
    if (champ.id === selfId) continue
    knownFields.set(champ.codeMachine, champ.typeDonnees)
    if (champ.regleCalcul) otherRules.set(champ.codeMachine, champ.regleCalcul)
  }
  return { knownFields, otherRules, previous }
}

/**
 * Un champ calculé n'a pas de type choisi : il prend le type déduit de sa règle (entier ou décimal).
 * Une règle non déductible est laissée telle quelle : la validation de la règle signale le champ fautif.
 */
function withCalculatedType<T extends { nature: string; regleCalcul: string | null; typeDonnees: TypeDonneesChamp }>(
  input: T,
  knownFields: ReadonlyMap<string, TypeDonneesChamp>
): T {
  if (input.nature !== "CALCULE" || !input.regleCalcul) return input
  const typeDonnees = inferTypeDonneesFromRule(input.regleCalcul, knownFields)
  return typeDonnees ? { ...input, typeDonnees } : input
}

export async function createChamp(input: ChampInput): Promise<CreateChampResult> {
  const acces = await verifierZone("configuration")
  if (!acces.ok) return acces
  const utilisateur = acces.utilisateur
  const organisationId = utilisateur.organisationId
  const parsed = parseChampInput(input)
  if (!parsed.ok) return parsed

  const existing = await findChampByOrganisationAndCode(organisationId, parsed.data.codeMachine)
  if (existing) {
    return { ok: false, error: "Un champ existe déjà avec ce code machine." }
  }

  const { knownFields, otherRules } = await loadChampCatalogue(organisationId)
  const normalized = withCalculatedType(normalizeChampInput(parsed.data), knownFields)
  const errors = validateChampConfig(normalized, knownFields, otherRules)
  if (errors.length > 0) {
    return { ok: false, error: errors[0].message }
  }

  let champ: ChampEnrichissableConfig
  try {
    champ = await createChampEnrichissable(organisationId, {
      ...normalized,
      // CALCULE is forced read-only regardless of the request (§6.5); other natures honor an explicit
      // value from the admin form and otherwise derive it from nature.
      estLectureSeule:
        normalized.nature === "CALCULE"
          ? true
          : parsed.data.estLectureSeule ?? deriveEstLectureSeule(normalized.nature),
    })
  } catch (error) {
    // A concurrent request can win the uniqueness race after the pre-check above.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return { ok: false, error: "Un champ existe déjà avec ce code machine." }
    }
    // Erreur inattendue : journalisée, et renvoyée à l'interface sans relancer l'exception (règle { ok, error }).
    console.error("createChamp: échec d'enregistrement", error)
    return { ok: false, error: "Impossible d'enregistrer le champ. Réessayez." }
  }

  if (normalized.regleCalcul) {
    await recalculerChampsCalcules(organisationId)
  }

  // Un champ à enrichir doit apparaître sur les fiches déjà existantes : on le place dans la disposition.
  if (champ.nature !== "CALCULE") {
    await placeChampInFicheLayout(organisationId, champ.id)
  }

  await journaliser(utilisateur, {

    tableCible: "champ",

    enregistrementId: champ.id,

    action: "INSERT",

    diff: { codeMachine: champ.codeMachine, nature: champ.nature },

  })

  revalidatePath("/admin/champs")
  revalidatePath("/transactions")
  return { ok: true, champ }
}

export async function updateChamp(id: string, input: ChampInput): Promise<ChampActionResult> {
  const acces = await verifierZone("configuration")
  if (!acces.ok) return acces
  const utilisateur = acces.utilisateur
  const organisationId = utilisateur.organisationId
  const parsed = parseChampInput(input)
  if (!parsed.ok) return parsed

  const { knownFields, otherRules, previous } = await loadChampCatalogue(organisationId, id)
  const normalized = withCalculatedType(normalizeChampInput(parsed.data), knownFields)
  // Un champ importé garde sa nature : elle est fixée par l'import, et l'import dépend d'elle.
  if (previous && (previous.nature === "IMPORTE") !== (normalized.nature === "IMPORTE")) {
    return { ok: false, error: "La nature d'un champ importé ne peut pas être modifiée." }
  }
  const errors = validateChampConfig(normalized, knownFields, otherRules)
  if (errors.length > 0) {
    return { ok: false, error: errors[0].message }
  }

  const updated = await updateChampEnrichissable(organisationId, id, {
    ...normalized,
    // CALCULE is forced read-only regardless of the request (§6.5); other natures honor an explicit
    // value from the admin form and otherwise derive it from nature.
    estLectureSeule:
      normalized.nature === "CALCULE"
        ? true
        : parsed.data.estLectureSeule ?? deriveEstLectureSeule(normalized.nature),
  })
  if (!updated) {
    return { ok: false, error: "Champ introuvable." }
  }

  // Stored CALCULE values depend on the rules: recompute when the rule was set, changed or removed.
  if (normalized.regleCalcul || previous?.regleCalcul) {
    await recalculerChampsCalcules(organisationId)
  }

  // Un champ calculé devenu saisissable doit apparaître dans la disposition des fiches, comme un champ créé.
  if (previous?.nature === "CALCULE" && normalized.nature !== "CALCULE") {
    await placeChampInFicheLayout(organisationId, id)
  }

  await journaliser(utilisateur, {

    tableCible: "champ",

    enregistrementId: id,

    action: "UPDATE",

    diff: { codeMachine: normalized.codeMachine, nature: normalized.nature },

  })

  revalidatePath("/admin/champs")
  return { ok: true }
}

export async function toggleChampActif(id: string, actif: boolean): Promise<ChampActionResult> {
  const acces = await verifierZone("configuration")
  if (!acces.ok) return acces
  const utilisateur = acces.utilisateur
  const organisationId = utilisateur.organisationId
  const updated = await setChampActif(organisationId, id, actif)
  if (!updated) {
    return { ok: false, error: "Champ introuvable." }
  }
  await journaliser(utilisateur, {
    tableCible: "champ",
    enregistrementId: id,
    action: "UPDATE",
    diff: { actif },
  })
  revalidatePath("/admin/champs")
  return { ok: true }
}
