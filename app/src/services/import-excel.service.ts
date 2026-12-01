import { ensureEnrichmentChamps } from "@/repositories/enrichment.repository"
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
export async function importerFeuillesExcel({
  organisationId,
  parsed,
  utilisateurId,
  origine,
}: {
  organisationId: string
  parsed: FeuillesExcel
  utilisateurId?: string
  /** Libellé de provenance conservé dans les détails (ex. "AUTOMATIQUE"). */
  origine?: string
}): Promise<ResultatImportFeuilles> {
  const importation = await createImportation(organisationId, "EXISTANT_EVAGRI")

  let totalRows = 0
  let totalInserted = 0
  let totalIgnored = 0
  const allErrors: { sheet: string; row: number; message: string }[] = []

  try {
    for (const sheet of parsed) {
      const typologie = await findTypologieByCode(organisationId, sheet.typologieCode)
      if (!typologie) {
        allErrors.push({ sheet: sheet.sheet, row: 0, message: `Typologie ${sheet.typologieCode} inconnue` })
        continue
      }

      const enrichmentChamps = await ensureEnrichmentChamps(organisationId, sheet.rows)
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
        typologieNom: typologie.nom,
        typologieCode: sheet.typologieCode,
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
