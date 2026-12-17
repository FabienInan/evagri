import Decimal from "decimal.js"
import { prisma } from "@/lib/prisma"
import { parseCsvEvagri, TYPOLOGIE_CSV_EXPORT, type TransactionCsv } from "@/parsers/csv-evagri.parser"
import { planifierImportCsv, type ActionImportCsv } from "@/services/import-csv-plan"
import { createAuditLog } from "@/repositories/audit.repository"
import { findChampByCodeMachine } from "@/repositories/enrichment.repository"
import {
  createImportation,
  findTypologieByCode,
  incrementImportationCounters,
  markImportationFailed,
  updateImportationResults,
} from "@/repositories/import.repository"
import { createImportedTransactions } from "@/repositories/transaction.repository"
import type { EnrichmentValueInput } from "@/types/import"

/** Système source des transactions issues de l'export JLR (distinct de EXISTANT_EVAGRI). */
export const SYSTEME_SOURCE_CSV = "CSV_EVAGRI"
const WRITE_BATCH_SIZE = 200
const LOOKUP_CHUNK = 500

export interface ResultatImportCsv {
  importationId: string
  creees: number
  ignorees: number
  champsAbsents: string[]
  errors: { numero: string; message: string }[]
}

/** Valeur d'une colonne du CSV, sous la forme stockée dans valeur_champ. */
type ValeurPrete = Omit<EnrichmentValueInput, "champId">

/** Valeurs d'une transaction CSV, par code de champ. Les champs vides ne figurent pas. */
export function valeursDeTransaction(t: TransactionCsv): Record<string, ValeurPrete> {
  const out: Record<string, ValeurPrete> = {}
  const texte = (code: string, v: string | undefined) => {
    if (v) out[code] = { valeurTexte: v }
  }
  const nombre = (code: string, v: number | undefined) => {
    if (v !== undefined && Number.isFinite(v)) out[code] = { valeurNombre: new Decimal(v) }
  }
  texte("numero_inscription", t.numero_inscription)
  if (t.date_vente) out["date_vente"] = { valeurDate: new Date(`${t.date_vente}T00:00:00.000Z`) }
  nombre("prix_vente", t.prix_vente)
  texte("vendeur", t.vendeur)
  texte("acheteur", t.acheteur)
  if (t.lots_cadastraux && t.lots_cadastraux.length > 0) {
    out["lots_cadastraux"] = { valeurTexteMultiple: t.lots_cadastraux }
  }
  texte("mrc", t.mrc)
  texte("municipalite", t.municipalite)
  texte("adresse", t.adresse)
  nombre("superficie_totale_hectare", t.superficie_totale_hectare)
  nombre("valeur_fonciere_batiment", t.valeur_fonciere_batiment)
  nombre("valeur_fonciere_terrain", t.valeur_fonciere_terrain)
  nombre("valeur_fonciere_totale", t.valeur_fonciere_totale)
  texte("periode_evaluation", t.periode_evaluation)
  nombre("superficie_batiment_m2", t.superficie_batiment_m2)
  nombre("nombre_etages", t.nombre_etages)
  nombre("nombre_logements", t.nombre_logements)
  texte("categorie_batiment_code", t.categorie_batiment_code)
  texte("activite_code", t.activite_code)
  texte("activite_nom", t.activite_nom)
  return out
}

function parPaquets<T>(items: T[], taille: number): T[][] {
  const paquets: T[][] = []
  for (let i = 0; i < items.length; i += taille) paquets.push(items.slice(i, i + taille))
  return paquets
}

/** Numéros d'inscription déjà présents en base : ils sont ignorés entièrement à l'import. */
async function chargerNumerosConnus(organisationId: string, numeros: string[]): Promise<Set<string>> {
  const connus = new Set<string>()
  for (const paquet of parPaquets(numeros, LOOKUP_CHUNK)) {
    const valeurs = await prisma.valeurChamp.findMany({
      where: { champ: { organisationId, codeMachine: "numero_inscription" }, valeurTexte: { in: paquet } },
      select: { valeurTexte: true },
    })
    for (const v of valeurs) if (v.valeurTexte) connus.add(v.valeurTexte)
  }
  return connus
}

/**
 * Importe un export CSV JLR. Un numéro d'inscription inconnu de la base est créé avec ses lots ; un numéro déjà en
 * base est ignoré entièrement. Les lignes d'un même numéro dans le fichier sont sommées avant l'écriture.
 */
export async function importerCsvEvagri({
  organisationId,
  octets,
  origine,
}: {
  organisationId: string
  octets: Uint8Array
  origine?: string
}): Promise<ResultatImportCsv> {
  const importation = await createImportation(organisationId, SYSTEME_SOURCE_CSV)
  const errors: { numero: string; message: string }[] = []
  const champsAbsents = new Set<string>()

  try {
    const transactions = parseCsvEvagri(octets)
    const numeros = [...new Set(transactions.map((t) => t.numero_inscription).filter((n): n is string => !!n))]
    await incrementImportationCounters(importation.id, { lignesTotal: transactions.length })

    const numerosConnus = await chargerNumerosConnus(organisationId, numeros)
    const actions = planifierImportCsv(transactions, numerosConnus)

    // Champs de destination : un champ absent est signalé, sa valeur n'est pas écrite.
    const codes = [...new Set(transactions.flatMap((t) => Object.keys(valeursDeTransaction(t))))]
    const champs = new Map<string, string>()
    for (const code of codes) {
      const champ = await findChampByCodeMachine(organisationId, code)
      if (champ) champs.set(code, champ.id)
      else champsAbsents.add(code)
    }

    const typeChamp = await findChampByCodeMachine(organisationId, "typeTransaction")
    const typologie = await findTypologieByCode(organisationId, TYPOLOGIE_CSV_EXPORT)
    const typologieValue = typeChamp && typologie ? { champId: typeChamp.id, valeurTexte: typologie.nom } : null

    const enValeurs = (t: TransactionCsv): EnrichmentValueInput[] =>
      Object.entries(valeursDeTransaction(t)).flatMap(([code, valeur]) => {
        const champId = champs.get(code)
        return champId ? [{ champId, ...valeur }] : []
      })

    // Créations : écrites par paquets ; un paquet en échec est repris ligne à ligne pour isoler les fautifs.
    const creations = actions.filter((a): a is Extract<ActionImportCsv, { type: "creer" }> => a.type === "creer")
    let creees = 0
    for (const paquet of parPaquets(creations, WRITE_BATCH_SIZE)) {
      const inputs = paquet.map((a) => ({
        organisationId,
        importationId: importation.id,
        systemeSource: SYSTEME_SOURCE_CSV,
        statut: "NON_ANALYSEE",
        enrichmentValues: enValeurs(a.transaction),
        typologieValue,
      }))
      try {
        await createImportedTransactions(inputs)
        creees += inputs.length
      } catch {
        for (let i = 0; i < inputs.length; i++) {
          try {
            await createImportedTransactions([inputs[i]])
            creees++
          } catch (e) {
            errors.push({ numero: paquet[i].transaction.numero_inscription ?? "", message: (e as Error).message })
          }
        }
      }
    }

    const ignorees = actions.filter((a) => a.type === "ignorer").length
    const champsAbsentsListe = [...champsAbsents]
    await updateImportationResults(importation.id, {
      statut: errors.length > 0 ? "TERMINE_AVEC_ERREURS" : "TERMINE",
      lignesTotal: transactions.length,
      lignesInserees: creees,
      lignesIgnorees: ignorees,
      lignesErreurs: errors.length,
      details: { errors, champsAbsents: champsAbsentsListe, ...(origine ? { origine } : {}) },
    })
    await createAuditLog({
      organisationId,
      tableCible: "importation",
      enregistrementId: importation.id,
      action: "INSERT",
      diff: { lignesTotal: transactions.length, creees, ignorees, typeSource: SYSTEME_SOURCE_CSV },
    })

    return {
      importationId: importation.id,
      creees,
      ignorees,
      champsAbsents: champsAbsentsListe,
      errors,
    }
  } catch (e) {
    await markImportationFailed(importation.id, e as Error)
    throw e
  }
}
