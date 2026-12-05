import { ensureEnrichmentChamps, reconfigurerChampPremierImport } from "@/repositories/enrichment.repository"
import { countTransactions } from "@/repositories/transaction.repository"
import { determinerTypeDepuisFichier } from "@/lib/configuration-champs-import"
import { recommendFilterType } from "@/lib/filters"
import type { EnrichmentChamp } from "@/types/import"
import {
  createImportation,
  findTypologieByCode,
  incrementImportationCounters,
  markImportationFailed,
  updateImportationResults,
} from "@/repositories/import.repository"
import { createAuditLog } from "@/repositories/audit.repository"
import { importSheet } from "@/services/import.service"
import { rowToSourceFields, type parseWorkbook } from "@/parsers/excel.parser"
import { TYPOLOGIE_FERME, typologieDeLigne } from "@/lib/typologie-ligne"
import type { ParsedRow } from "@/types/import"

export type FeuillesExcel = ReturnType<typeof parseWorkbook>

export interface ResultatImportFeuilles {
  importationId: string
  totalRows: number
  inserted: number
  ignored: number
  errors: { sheet: string; row: number; message: string }[]
}

/**
 * Importe des feuilles EVAGRI déjà lues (import manuel ou import automatique planifié).
 * Crée l'enregistrement d'importation, puis le marque en échec et relance l'erreur si le traitement casse.
 */
/**
 * Premier import (aucune transaction en base) : chaque champ enrichissable des feuilles est reconfiguré à partir
 * des valeurs du fichier, toutes feuilles confondues (type, options de liste, types de transaction applicables).
 */
async function configurerChampsDuPremierImport(
  organisationId: string,
  preparees: { sheet: FeuillesExcel[number]; enrichmentChamps: EnrichmentChamp[] }[]
): Promise<void> {
  const colonnes = new Map<string, { champs: EnrichmentChamp[]; valeurs: unknown[]; typologies: Set<string> }>()
  for (const { sheet, enrichmentChamps } of preparees) {
    const typologiesFeuille = new Set(sheet.rows.map((r) => typologieDeLigne(sheet.typologieCode, r)))
    for (const champ of enrichmentChamps) {
      const colonne = colonnes.get(champ.codeMachine) ?? { champs: [], valeurs: [], typologies: new Set<string>() }
      colonne.champs.push(champ)
      colonne.valeurs.push(...sheet.rows.map((r) => r[champ.header]))
      for (const code of typologiesFeuille) colonne.typologies.add(code)
      colonnes.set(champ.codeMachine, colonne)
    }
  }

  for (const [codeMachine, colonne] of colonnes) {
    const { typeDonnees, optionsListe } = determinerTypeDepuisFichier(codeMachine, colonne.valeurs)
    const applicableATypes = [...colonne.typologies]
    const nomAffichage = colonne.champs[0].header
    const typeFiltreRecommande = recommendFilterType({ codeMachine, nomAffichage, typeDonnees })
    const numerique = typeDonnees === "DECIMAL" || typeDonnees === "ENTIER"
    for (const champ of colonne.champs) {
      await reconfigurerChampPremierImport(champ.id, {
        typeDonnees,
        optionsListe,
        applicableATypes,
        typeFiltreRecommande,
        ...(numerique ? {} : { unite: "N/A" }),
      })
      champ.typeDonnees = typeDonnees
    }
  }
}

export async function importerFeuillesExcel({
  organisationId,
  parsed,
  utilisateurId,
  origine,
  configurerChamps = false,
}: {
  organisationId: string
  parsed: FeuillesExcel
  utilisateurId?: string
  /** Libellé de provenance conservé dans les détails (ex. "AUTOMATIQUE"). */
  origine?: string
  /** Import manuel : sur un premier import (aucune transaction), les champs sont configurés depuis le fichier. */
  configurerChamps?: boolean
}): Promise<ResultatImportFeuilles> {
  const importation = await createImportation(organisationId, "EXISTANT_EVAGRI")

  let totalRows = 0
  let totalInserted = 0
  let totalIgnored = 0
  const allErrors: { sheet: string; row: number; message: string }[] = []

  try {
    const premierImport = configurerChamps && (await countTransactions({ organisationId })) === 0

    const preparees: { sheet: FeuillesExcel[number]; typologieNom: string; enrichmentChamps: EnrichmentChamp[] }[] = []
    for (const sheet of parsed) {
      const typologie = await findTypologieByCode(organisationId, sheet.typologieCode)
      if (!typologie) {
        allErrors.push({ sheet: sheet.sheet, row: 0, message: `Typologie ${sheet.typologieCode} inconnue` })
        continue
      }
      const enrichmentChamps = await ensureEnrichmentChamps(organisationId, sheet.rows, { ignorerCatalogue: premierImport })
      preparees.push({ sheet, typologieNom: typologie.nom, enrichmentChamps })
    }

    if (premierImport) await configurerChampsDuPremierImport(organisationId, preparees)

    const typologieFerme = await findTypologieByCode(organisationId, TYPOLOGIE_FERME)
    for (const { sheet, typologieNom, enrichmentChamps } of preparees) {
      const typologiesParLigne = sheet.rows.map((r) => {
        const code = typologieDeLigne(sheet.typologieCode, r)
        return code === TYPOLOGIE_FERME && typologieFerme
          ? { code, nom: typologieFerme.nom }
          : { code: sheet.typologieCode, nom: typologieNom }
      })
      if (!typologieFerme && sheet.rows.some((r) => typologieDeLigne(sheet.typologieCode, r) === TYPOLOGIE_FERME)) {
        allErrors.push({ sheet: sheet.sheet, row: 0, message: `Typologie ${TYPOLOGIE_FERME} inconnue` })
        continue
      }
      const rows = sheet.rows.map((r) => rowToSourceFields(r) as ParsedRow)
      totalRows += rows.length
      // Publish the total upfront so the UI shows progress against a known denominator.
      await incrementImportationCounters(importation.id, { lignesTotal: rows.length })

      const { inserted, ignored, errors } = await importSheet({
        organisationId,
        rows,
        rawRows: sheet.rows,
        enrichmentChamps,
        systemeSource: "EXISTANT_EVAGRI",
        importationId: importation.id,
        typologieNom,
        typologieCode: sheet.typologieCode,
        typologiesParLigne,
      })

      totalInserted += inserted
      totalIgnored += ignored
      allErrors.push(...errors.map((e) => ({ ...e, sheet: sheet.sheet })))
    }

    await updateImportationResults(importation.id, {
      statut: allErrors.length > 0 ? "TERMINE_AVEC_ERREURS" : "TERMINE",
      lignesTotal: totalRows,
      lignesInserees: totalInserted,
      lignesIgnorees: totalIgnored,
      lignesErreurs: allErrors.length,
      details: { errors: allErrors, ...(origine ? { origine } : {}) },
    })
  } catch (e) {
    await markImportationFailed(importation.id, e as Error)
    throw e
  }

  await createAuditLog({
    organisationId,
    ...(utilisateurId ? { utilisateurId } : {}),
    tableCible: "importation",
    enregistrementId: importation.id,
    action: "INSERT",
    diff: { lignesTotal: totalRows, lignesInserees: totalInserted, typeSource: "EXISTANT_EVAGRI" },
  })

  return { importationId: importation.id, totalRows, inserted: totalInserted, ignored: totalIgnored, errors: allErrors }
}
