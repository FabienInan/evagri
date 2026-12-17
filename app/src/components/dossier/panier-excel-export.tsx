"use client"

import { useMemo, useState } from "react"
import { FileSpreadsheet, Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { buildExportColumns, buildExportFileName, buildExportTable, NUMERO_TRANSACTION_KEY } from "@/lib/excel-export"
import type { ImportedField } from "@/lib/imported-fields"
import { computeIndicateursAjustesByTransaction } from "@/lib/analyse-dossier"
import { collectFieldCodes } from "@/lib/panier-columns"
import type { ChampEnrichissableConfig } from "@/types/champ"
import type { SerializedTransaction } from "@/types/transaction"
import { PANIER_TEMPLATE_PATH, buildPanierWorkbook } from "@/lib/panier-export-workbook"

/** Modèle de mise en forme du classeur, lu une seule fois par session. */
let templatePromise: Promise<Uint8Array> | null = null
function loadTemplate(): Promise<Uint8Array> {
  templatePromise ??= fetch(PANIER_TEMPLATE_PATH)
    .then((res) => {
      if (!res.ok) throw new Error(`Modèle introuvable (${res.status}).`)
      return res.arrayBuffer()
    })
    .then((buffer) => new Uint8Array(buffer))
  return templatePromise
}

/** Au-delà, l'export est refusé : le fichier se construit dans le navigateur. */
export const LIMITE_EXPORT_TRANSACTIONS = 50

/**
 * Export Excel d'un panier (§7.9). L'export reprend exactement le tableau affiché : mêmes colonnes, même ordre,
 * mêmes lignes et même tri. Les indicateurs ajustés se calculent à l'export, à partir de la date d'évaluation
 * du dossier et du taux de croissance du panier. Le classeur est généré côté client.
 */
export function PanierExcelExport({
  transactions,
  visibleKeys,
  nom,
  importedFields,
  champs,
  dateEvaluation,
  tauxCroissancePct,
  typeTransactionCode,
  numeroByTransaction,
}: {
  /** Transactions dans l'ordre affiché. */
  transactions: SerializedTransaction[]
  /** Numéro de ligne (colonne N°) de chaque transaction, tel qu'affiché. */
  numeroByTransaction: Record<string, number>
  /** Clés des colonnes affichées dans le tableau, dans leur ordre à l'écran. */
  visibleKeys: string[]
  nom: string
  importedFields: ImportedField[]
  champs: ChampEnrichissableConfig[]
  dateEvaluation: string | null
  tauxCroissancePct: number | null
  typeTransactionCode: string | null
}) {
  const candidates = useMemo(
    () => collectFieldCodes(champs, importedFields.map((field) => field.code), transactions),
    [champs, importedFields, transactions]
  )
  const columns = useMemo(
    () => buildExportColumns(importedFields, champs, typeTransactionCode, candidates),
    [importedFields, champs, typeTransactionCode, candidates]
  )
  const indicateursDisponibles = dateEvaluation !== null && tauxCroissancePct !== null
  const [exporting, setExporting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleExport() {
    setError(null)
    if (transactions.length > LIMITE_EXPORT_TRANSACTIONS) {
      setError(`L'export est limité à ${LIMITE_EXPORT_TRANSACTIONS} transactions (ce panier en contient ${transactions.length}).`)
      return
    }
    const exportable = visibleKeys.filter(
      (key) => key === NUMERO_TRANSACTION_KEY || columns.some((column) => column.key === key)
    )
    if (exportable.length === 0) {
      setError("Aucune colonne affichée à exporter.")
      return
    }

    setExporting(true)
    try {
      const hasAdjustedColumn = columns.some((column) => column.nature === "ajuste" && exportable.includes(column.key))
      const adjustedByTransaction =
        hasAdjustedColumn && dateEvaluation !== null && tauxCroissancePct !== null
          ? computeIndicateursAjustesByTransaction({ dateEvaluation, tauxCroissancePct }, transactions, champs)
          : {}

      const table = buildExportTable({
        transactions,
        importedFields,
        champs,
        adjustedByTransaction,
        selectedKeys: exportable,
        typeCode: typeTransactionCode,
        candidates,
        numeroByTransaction,
      })
      const template = await loadTemplate()
      const bytes = await buildPanierWorkbook(template, table)
      const blob = new Blob([bytes as Uint8Array<ArrayBuffer>], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      })
      const url = URL.createObjectURL(blob)
      const link = document.createElement("a")
      link.href = url
      link.download = buildExportFileName(nom)
      link.click()
      URL.revokeObjectURL(url)
    } catch {
      setError("Impossible de générer le fichier Excel.")
    } finally {
      setExporting(false)
    }
  }

  return (
    <>
      <Button
        variant="secondary"
        size="sm"
        className="h-8 gap-2 text-xs"
        onClick={handleExport}
        disabled={exporting || transactions.length === 0 || transactions.length > LIMITE_EXPORT_TRANSACTIONS}
        title={
          transactions.length === 0
            ? "Aucune transaction dans ce panier"
            : transactions.length > LIMITE_EXPORT_TRANSACTIONS
              ? `Export limité à ${LIMITE_EXPORT_TRANSACTIONS} transactions (ce panier en contient ${transactions.length})`
              : "Exporte les colonnes affichées dans le tableau"
        }
      >
        {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileSpreadsheet className="h-4 w-4" />}
        Exporter Excel
      </Button>
      {error && (
        <span role="alert" className="text-xs text-destructive">
          {error}
        </span>
      )}
      {!indicateursDisponibles && visibleKeys.some((key) => columns.some((c) => c.key === key && c.nature === "ajuste")) && (
        <span className="text-xs text-muted-foreground" title="Le taux se modifie depuis la barre du panier">
          Indicateurs ajustés vides : date d&apos;évaluation ou taux manquant
        </span>
      )}
    </>
  )
}
