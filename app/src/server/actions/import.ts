"use server"

import { utilisateurPourZone, verifierZone } from "@/lib/session"
import { parseWorkbook } from "@/parsers/excel.parser"
import {
  findImportationById,
  listImports as listImportRecords,
  resetImportForRetry,
} from "@/repositories/import.repository"
import { importerFeuillesExcel } from "@/services/import-excel.service"
import { journaliser } from "@/server/journal"

export type ImportExcelResult =
  | { ok: true; totalRows: number; inserted: number; ignored: number; errors: { sheet: string; row: number; message: string }[] }
  | { ok: false; error: string }

/** Server actions return errors instead of throwing them: in production Next.js masks the message of a
 *  thrown action error, so a validation message would reach the user as a generic error. */
export async function importExcel(formData: FormData): Promise<ImportExcelResult> {
  const acces = await verifierZone("configuration")
  if (!acces.ok) return acces
  const utilisateur = acces.utilisateur
  const file = formData.get("file")
  if (!(file instanceof File)) return { ok: false, error: "No file provided" }

  let parsed: ReturnType<typeof parseWorkbook>
  try {
    const buffer = Buffer.from(await file.arrayBuffer())
    const arrayBuffer = buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength)
    parsed = parseWorkbook(arrayBuffer)
    if (parsed.length === 0) {
      return { ok: false, error: "Aucune feuille reconnue (Terre, Bois, ou feuille avec une colonne N° d'inscription)" }
    }
  } catch (e) {
    return { ok: false, error: (e as Error).message }
  }

  try {
    const resultat = await importerFeuillesExcel({
      organisationId: utilisateur.organisationId,
      parsed,
      utilisateurId: utilisateur.id,
      configurerChamps: true,
    })
    return {
      ok: true,
      totalRows: resultat.totalRows,
      inserted: resultat.inserted,
      ignored: resultat.ignored,
      errors: resultat.errors,
    }
  } catch (e) {
    return { ok: false, error: (e as Error).message }
  }
}

export async function listImports() {
  const utilisateur = await utilisateurPourZone("configuration")
  if (!utilisateur) return []
  return listImportRecords(utilisateur.organisationId)
}

export type RetryImportResult = { ok: true; message: string } | { ok: false; error: string }

export async function retryImport(importationId: string): Promise<RetryImportResult> {
  const acces = await verifierZone("configuration")
  if (!acces.ok) return acces
  const utilisateur = acces.utilisateur
  const organisationId = utilisateur.organisationId
  const importation = await findImportationById(importationId, organisationId)
  if (!importation) return { ok: false, error: "Importation introuvable" }
  if (importation.typeSource === "EXISTANT_EVAGRI") {
    return {
      ok: false,
      error: "Relance non disponible pour les imports Excel manuels. Veuillez ré-uploader le fichier.",
    }
  }

  await resetImportForRetry(importationId)
  await journaliser(utilisateur, {
    tableCible: "importation",
    enregistrementId: importationId,
    action: "RETRY",
    diff: {},
  })
  return { ok: true, message: "Importation marquée pour relance." }
}
