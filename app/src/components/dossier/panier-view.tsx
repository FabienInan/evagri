"use client"


import type { DossierLocalisation } from "@/components/transaction-map/dossier-pin"
import { useCallback, useMemo, useState, useTransition } from "react"
import { useLocalStorageValue } from "@/lib/local-storage-store"
import dynamic from "next/dynamic"
import { useRouter } from "next/navigation"
import { Eye, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { DataTable, type DataTableColumn } from "@/components/data-table"
import { removeTransactionFromPanier } from "@/server/actions/dossier"
import { sortTransactionRows } from "@/lib/transaction-sort"
import { buildPanierDetailQuery } from "@/lib/transaction-filters"
import { buildTransactionFieldColumns } from "@/lib/transaction-columns"
import { formatCellValue } from "@/lib/format"
import { computeIndicateursAjustesByTransaction } from "@/lib/analyse-dossier"
import { colonnesAjusteesChamps } from "@/lib/excel-export"
import {
  collectFieldCodes,
  panierColumnsForType,
  resolvePanierFieldCode,
} from "@/lib/panier-columns"
import {
  DEFAULT_PANIER_SORT,
  parsePanierSort,
  panierSortStorageKey,
  savePanierSort,
} from "@/lib/panier-sort-preference"
import { PanierExcelExport } from "@/components/dossier/panier-excel-export"
import { PanierDeleteButton } from "@/components/dossier/panier-delete-button"
import { PanierTauxCroissanceButton } from "@/components/dossier/panier-taux-croissance-button"
import type { ImportedField } from "@/lib/imported-fields"
import type { SerializedTransaction } from "@/types/transaction"
import type { ChampEnrichissableConfig } from "@/types/champ"

// Leaflet touche `window` : la carte d'export est rendue côté client uniquement, comme la carte générale.
const PanierMapExport = dynamic(
  () => import("@/components/dossier/panier-map-export").then((m) => m.PanierMapExport),
  { ssr: false }
)

function usePanierColumns(
  importedFields: ImportedField[],
  champs: ChampEnrichissableConfig[],
  typeCode: string | null,
  candidates: readonly string[],
  adjustedById: Record<string, Record<string, number | null>>,
  numeroById: Record<string, number>,
  onView: (row: SerializedTransaction) => void,
  onRemove: (row: SerializedTransaction) => void
): DataTableColumn<SerializedTransaction>[] {
  return useMemo(() => {
    // Numéro de la transaction dans la liste affichée (1, 2, 3…), repris sur la carte exportée.
    const numeroCol: DataTableColumn<SerializedTransaction> = {
      key: "numero_transaction",
      label: "N°",
      numeric: true,
      sortable: false,
      defaultVisible: true,
      minWidth: 56,
      priority: 10,
      render: (row) => (numeroById[row.id] !== undefined ? String(numeroById[row.id]) : "—"),
    }

    // Un panier typé affiche exactement les colonnes prévues pour son type ; sans type, on garde les colonnes
    // de la liste des transactions (champs importés visibles, enrichissables masquées par défaut).
    const spec = panierColumnsForType(typeCode)
    const allFieldCols = buildTransactionFieldColumns({ importedFields, champs })
    const typedCols: DataTableColumn<SerializedTransaction>[] = spec
      ? spec.map((column) => {
          if (column.kind === "ajuste") {
            return {
              key: column.key,
              label: column.label,
              numeric: true,
              sortable: false,
              defaultVisible: true,
              minWidth: 130,
              priority: 1,
              render: (row) => formatCellValue(adjustedById[row.id]?.[column.key] ?? null, column.typeDonnees),
            }
          }
          const code = resolvePanierFieldCode(column.key, candidates) ?? column.key
          return {
            key: code,
            label: column.label,
            numeric: column.typeDonnees === "DECIMAL" || column.typeDonnees === "ENTIER",
            sortable: true,
            defaultVisible: true,
            minWidth: 130,
            priority: 1,
            render: (row) => formatCellValue(row.fields[code], column.typeDonnees),
          }
        })
      : allFieldCols
    // Un panier typé : ses colonnes sont visibles, et toutes les autres colonnes de transaction restent disponibles
    // dans le menu « Colonnes », masquées par défaut.
    const fieldCols: DataTableColumn<SerializedTransaction>[] = spec
      ? (() => {
          const typedKeys = new Set(typedCols.map((column) => column.key))
          return [
            ...typedCols,
            ...allFieldCols
              .filter((column) => !typedKeys.has(column.key))
              .map((column) => ({ ...column, defaultVisible: false })),
          ]
        })()
      : typedCols

    const actionCol: DataTableColumn<SerializedTransaction> = {
      key: "retirer",
      label: "",
      defaultVisible: true,
      minWidth: 88,
      locked: true,
      immovable: true,
      fixedWidth: 88,
      render: (row) => (
        <div className="flex justify-end" onClick={(e) => e.stopPropagation()}>
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 text-muted-foreground hover:text-foreground"
            title="Voir la transaction"
            onClick={() => onView(row)}
          >
            <Eye className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 text-muted-foreground hover:text-destructive"
            title="Retirer du panier"
            onClick={() => onRemove(row)}
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      ),
    }

    // Champs calculés dépendant du prix : leur valeur ajustée au temps (« … ajusté ») s'affiche et s'exporte.
    // Affichée seulement si la colonne du champ calculé est affichée (dependsOn), donc exportée avec elle.
    const colonnesDisponibles = new Set(fieldCols.map((column) => column.key))
    const ajustesChampsCols: DataTableColumn<SerializedTransaction>[] = colonnesAjusteesChamps(champs).map((column) => ({
      key: column.key,
      label: column.label,
      numeric: true,
      sortable: false,
      defaultVisible: true,
      minWidth: 130,
      priority: 1,
      dependsOn: column.dependDeChamp && colonnesDisponibles.has(column.dependDeChamp) ? column.dependDeChamp : undefined,
      render: (row) => formatCellValue(adjustedById[row.id]?.[column.key] ?? null, column.typeDonnees),
    }))

    return [numeroCol, ...fieldCols, ...ajustesChampsCols, actionCol]
  }, [importedFields, champs, typeCode, candidates, adjustedById, numeroById, onView, onRemove])
}

export function PanierView({
  panierId,
  nom,
  transactions,
  importedFields,
  champs,
  dateEvaluation,
  tauxCroissancePct,
  typeTransactionNom,
  typeTransactionCode,
  dossierLocalisation,
}: {
  panierId: string
  nom: string
  transactions: SerializedTransaction[]
  importedFields: ImportedField[]
  champs: ChampEnrichissableConfig[]
  /** Date d'évaluation du dossier (AAAA-MM-JJ), pour les indicateurs ajustés à l'export. */
  dateEvaluation: string | null
  /** Taux de croissance du panier en pourcentage, pour les indicateurs ajustés à l'export. */
  tauxCroissancePct: number | null
  /** Type de transaction du panier, affiché à côté de son nom. */
  typeTransactionNom: string | null
  /** Code du type (`Typologie.code`), qui choisit les colonnes affichées. */
  typeTransactionCode: string | null
  /** Localisation du dossier du panier, affichée en pin jaune sur la carte exportée. */
  dossierLocalisation: DossierLocalisation | null
}) {
  const [rows, setRows] = useState(transactions)
  // Préférences de colonnes propres au type : un changement de configuration par type ne reprend pas l'ancien
  // réglage enregistré dans le navigateur pour ce panier.
  // v2 : réinitialise les colonnes affichées enregistrées avant la configuration par type.
  const tableStorageKey = `panier-table:v2:${panierId}:${typeTransactionCode ?? "defaut"}`
  const sortStorageKey = panierSortStorageKey(panierId)
  // Tri mémorisé par panier, lu pendant le rendu : pas d'effet, donc pas de décalage après l'hydratation.
  const sort = parsePanierSort(useLocalStorageValue(sortStorageKey)) ?? DEFAULT_PANIER_SORT
  const sortField = sort.field
  const sortOrder = sort.order
  const [, startTransition] = useTransition()
  const router = useRouter()
  // Colonnes affichées dans le tableau, dans leur ordre à l'écran : ce sont celles de l'export Excel.
  const [visibleKeys, setVisibleKeys] = useState<string[]>([])
  const handleVisibleColumns = useCallback(
    (visible: DataTableColumn<SerializedTransaction>[]) => {
      const keys = visible.map((column) => column.key)
      // Même liste de colonnes : on garde l'état précédent, pour ne pas relancer un rendu en boucle.
      setVisibleKeys((prev) => (prev.length === keys.length && prev.every((k, i) => k === keys[i]) ? prev : keys))
    },
    []
  )

  function handleSort(field: string) {
    const nextOrder = field === sortField && sortOrder === "asc" ? "desc" : "asc"
    savePanierSort(sortStorageKey, { field, order: nextOrder })
  }

  // Contexte transmis à la fiche : la navigation Précédent/Suivant s'y limite aux transactions
  // déjà dans ce panier, dans le même ordre que la liste affichée ici.
  const detailQuery = useMemo(
    () => buildPanierDetailQuery({ panierId, sortField, sortOrder }),
    [panierId, sortField, sortOrder]
  )

  // Stables (useCallback) : elles entrent dans les colonnes du tableau, qui ne doivent pas être recréées à chaque rendu.
  const handleView = useCallback(
    (row: SerializedTransaction) => {
      router.push(`/transactions/${row.id}${detailQuery}`)
    },
    [router, detailQuery]
  )

  const handleRemove = useCallback(
    (row: SerializedTransaction) => {
      // Optimiste : on retire la ligne tout de suite, le serveur confirme ensuite.
      setRows((prev) => prev.filter((r) => r.id !== row.id))
      startTransition(async () => {
        const res = await removeTransactionFromPanier(panierId, row.id)
        // Échec côté serveur ({ ok: false }) : on réinsère la ligne pour ne pas mentir à l'utilisateur.
        if (!res.ok) {
          setRows((prev) => (prev.some((r) => r.id === row.id) ? prev : [...prev, row]))
        }
      })
    },
    [panierId]
  )

  // Indicateurs ajustés affichés dans la liste : mêmes calculs que l'export, à partir du dossier et du panier.
  const adjustedById = useMemo(
    () =>
      dateEvaluation !== null && tauxCroissancePct !== null
        ? computeIndicateursAjustesByTransaction({ dateEvaluation, tauxCroissancePct }, rows, champs)
        : {},
    [rows, dateEvaluation, tauxCroissancePct, champs]
  )
  const candidates = useMemo(
    () => collectFieldCodes(champs, importedFields.map((field) => field.code), rows),
    [champs, importedFields, rows]
  )

  const sorted = useMemo(
    () => sortTransactionRows(rows, sortField, sortOrder),
    [rows, sortField, sortOrder]
  )
  const numeroById = useMemo(() => {
    const map: Record<string, number> = {}
    sorted.forEach((row, index) => {
      map[row.id] = index + 1
    })
    return map
  }, [sorted])

  const columns = usePanierColumns(
    importedFields,
    champs,
    typeTransactionCode,
    candidates,
    adjustedById,
    numeroById,
    handleView,
    handleRemove
  )

  return (
    <DataTable
      storageKey={tableStorageKey}
      columns={columns}
      rows={sorted}
      rowKey={(row) => row.id}
      onRowClick={handleView}
      sortField={sortField}
      sortOrder={sortOrder}
      onSort={handleSort}
      columnMenuAlphabetical
      columnMenuSearchable
      // La liste remplit l'écran : pas de défilement de la page, seul le tableau défile.
      fillHeight
      // Un panier typé affiche toutes ses colonnes prévues par défaut, quitte à faire défiler le tableau.
      fitToWidth={typeTransactionCode === null}
      onVisibleColumnsChange={handleVisibleColumns}
      title={
        <span className="flex min-w-0 items-center gap-2">
          <span className="truncate">{nom}</span>
          {typeTransactionNom && (
            <Badge variant="secondary" className="shrink-0">
              {typeTransactionNom}
            </Badge>
          )}
        </span>
      }
      totalCount={rows.length}
      toolbar={
        <>
          <PanierExcelExport
            transactions={sorted}
            visibleKeys={visibleKeys}
            nom={nom}
            importedFields={importedFields}
            champs={champs}
            dateEvaluation={dateEvaluation}
            tauxCroissancePct={tauxCroissancePct}
            typeTransactionCode={typeTransactionCode}
            numeroByTransaction={numeroById}
          />
          <PanierMapExport
            transactions={sorted}
            nom={nom}
            numerotation="ordre"
            dossier={dossierLocalisation}
          />
          <PanierTauxCroissanceButton panierId={panierId} tauxCroissancePct={tauxCroissancePct} />
          <span aria-hidden="true" className="mx-1 hidden h-5 w-px bg-border sm:block" />
          <PanierDeleteButton panierId={panierId} nom={nom} />
        </>
      }
      emptyMessage="Aucune transaction dans ce panier"
    />
  )
}
