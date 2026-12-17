import type { ChampEnrichissableConfig, TypeDonneesChamp } from "@/types/champ"
import { isImportedFieldCode, type ImportedField } from "@/lib/imported-fields"
import type { SerializedTransaction, SerializedValue } from "@/types/transaction"
import { panierColumnsForType, resolvePanierFieldCode } from "@/lib/panier-columns"
import { ruleIdentifiers } from "@/lib/calculator"
import { recomputeIndicateurs } from "@/lib/fiche"

export type ExportColumnNature = "importe" | "saisissable" | "calcule" | "ajuste"

export interface ExportColumn {
  /** codeMachine du champ réel, ou clé fixe pour un indicateur ajusté. */
  key: string
  label: string
  nature: ExportColumnNature
  typeDonnees: TypeDonneesChamp
  defaultVisible: boolean
  /** Colonne prévue pour le type de transaction du panier (en tête de l'export). */
  inType?: boolean
  /** Pour un indicateur ajusté d'un champ calculé : codeMachine du champ dont il dépend. */
  dependDeChamp?: string
}

export const EXPORT_NATURE_LABELS: Record<ExportColumnNature, string> = {
  importe: "Champs importés",
  saisissable: "Champs à enrichir",
  calcule: "Indicateurs calculés",
  ajuste: "Indicateurs ajustés",
}

/** Indicateurs calculés uniquement dans le contexte de l'export (§7.8.2 / §7.9.3). */
export const ADJUSTED_EXPORT_COLUMNS: ExportColumn[] = [
  { key: "prix_actualise", label: "Prix actualisé", nature: "ajuste", typeDonnees: "DECIMAL", defaultVisible: true },
  { key: "taux_global_ajuste", label: "Taux global ajusté ($/ha)", nature: "ajuste", typeDonnees: "ENTIER", defaultVisible: true },
  { key: "taux_residuel_cultive_ajuste", label: "Taux résiduel cultivé ajusté ($/ha)", nature: "ajuste", typeDonnees: "ENTIER", defaultVisible: true },
  { key: "taux_residuel_boise_ajuste", label: "Taux résiduel boisé ajusté ($/ha)", nature: "ajuste", typeDonnees: "ENTIER", defaultVisible: true },
]

/** Indicateurs calculés déjà couverts par une colonne fixe ci-dessus : aucune colonne générique en double. */
const CHAMPS_AJUSTES_FIXES = new Set(["taux_global", "taux_residuel_cultive", "taux_residuel_boisee"])

/** Clé de colonne d'un champ calculé ajusté. Le préfixe évite toute collision avec les clés fixes. */
export const cleAjusteChamp = (codeMachine: string): string => `ajuste__${codeMachine}`

/**
 * Champs calculés dont le résultat dépend du prix de vente, directement ou via un autre champ calculé.
 * Chacun reçoit une version ajustée au temps : même règle, prix de vente remplacé par le prix actualisé.
 */
export function champsCalculesDependantDuPrix(champs: ChampEnrichissableConfig[]): ChampEnrichissableConfig[] {
  const calcules = champs.filter((champ) => champ.nature === "CALCULE" && champ.regleCalcul)
  const dependants = new Set<string>(["prix_vente"])
  const retenus = new Set<string>()
  let changed = true
  while (changed) {
    changed = false
    for (const champ of calcules) {
      if (retenus.has(champ.codeMachine)) continue
      if (ruleIdentifiers(champ.regleCalcul as string).some((id) => dependants.has(id))) {
        retenus.add(champ.codeMachine)
        dependants.add(champ.codeMachine)
        changed = true
      }
    }
  }
  return calcules.filter((champ) => retenus.has(champ.codeMachine))
}

/** Colonnes d'export générées pour les champs calculés dépendant du prix (voir `champsCalculesDependantDuPrix`). */
export function colonnesAjusteesChamps(champs: ChampEnrichissableConfig[]): ExportColumn[] {
  return champsCalculesDependantDuPrix(champs)
    .filter((champ) => champ.actif && !CHAMPS_AJUSTES_FIXES.has(champ.codeMachine))
    .map((champ) => ({
      key: cleAjusteChamp(champ.codeMachine),
      label: `${champ.nomAffichage} ajusté`,
      nature: "ajuste",
      typeDonnees: champ.typeDonnees,
      defaultVisible: true,
      dependDeChamp: champ.codeMachine,
    }))
}

/**
 * Paramètres des indicateurs ajustés : la date d'évaluation vient du dossier, le taux de croissance du panier.
 * Les valeurs de référence (taux boisé, taux cultivé, valeurs des constructions) ne se choisissent pas à l'export :
 * elles sont lues sur chaque transaction.
 */
export interface ExportAnalysisParams {
  tauxCroissancePct: number
  /** Date d'évaluation au format `YYYY-MM-DD`. */
  dateEvaluation: string
}

/**
 * Colonnes proposées à l'export : catalogue importé, puis champs saisissables et calculés actifs, puis les
 * indicateurs ajustés. Les champs de la base qui doublonnent un code importé sont ignorés.
 */
export function buildExportColumns(
  importedFields: ImportedField[],
  champs: ChampEnrichissableConfig[],
  typeCode: string | null = null,
  candidates: readonly string[] = []
): ExportColumn[] {
  const imported: ExportColumn[] = importedFields.map((field) => ({
    key: field.code,
    label: field.label,
    nature: "importe",
    typeDonnees: field.typeDonnees,
    defaultVisible: field.display.defaultVisible,
  }))

  const enrichis: ExportColumn[] = champs
    .filter(
      (champ) =>
        champ.actif &&
        champ.nature !== "IMPORTE" &&
        !isImportedFieldCode(champ.codeMachine)
    )
    .sort((a, b) => a.ordreAffichage - b.ordreAffichage)
    .map((champ) => ({
      key: champ.codeMachine,
      label: champ.nomAffichage,
      nature: champ.nature === "CALCULE" ? "calcule" : "saisissable",
      typeDonnees: champ.typeDonnees,
      defaultVisible: champ.estAffiche,
    }))

  const base = [...imported, ...enrichis, ...ADJUSTED_EXPORT_COLUMNS, ...colonnesAjusteesChamps(champs)]
  const spec = panierColumnsForType(typeCode)
  if (!spec) return base

  // Colonnes du type, dans l'ordre prévu. Un nom absent de la base est rapproché d'un champ réel (casse,
  // accents, une lettre d'écart) ; à défaut, la clé prévue est conservée.
  const typed: ExportColumn[] = spec.map((column) => {
    if (column.kind === "ajuste") {
      return { key: column.key, label: column.label, nature: "ajuste", typeDonnees: column.typeDonnees, defaultVisible: true, inType: true }
    }
    const code = resolvePanierFieldCode(column.key, candidates) ?? column.key
    const champ = champs.find((c) => c.codeMachine === code)
    const nature: ExportColumnNature = champ
      ? champ.nature === "CALCULE"
        ? "calcule"
        : champ.nature === "IMPORTE"
          ? "importe"
          : "saisissable"
      : isImportedFieldCode(code)
        ? "importe"
        : "saisissable"
    return { key: code, label: column.label, nature, typeDonnees: column.typeDonnees, defaultVisible: true, inType: true }
  })

  const typedKeys = new Set(typed.map((column) => column.key))
  const rest = base
    .filter((column) => !typedKeys.has(column.key))
    .map((column) => ({ ...column, defaultVisible: false }))
  return [...typed, ...rest]
}

function toNumber(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null
  if (typeof value === "string" && value.trim() !== "") {
    const n = Number(value)
    return Number.isFinite(n) ? n : null
  }
  return null
}

/**
 * Prix actualisé (§7.8.2) : `prix_vente × (1 + taux) ^ ((date_evaluation − date_vente) / 365)`.
 * Retourne null dès qu'une donnée indispensable manque plutôt que d'inventer une valeur.
 */
export function computePrixActualise(
  fields: SerializedTransaction["fields"],
  params: Pick<ExportAnalysisParams, "tauxCroissancePct" | "dateEvaluation">
): number | null {
  const prix = toNumber(fields.prix_vente)
  if (prix === null) return null

  const dateVente = typeof fields.date_vente === "string" ? new Date(fields.date_vente) : null
  const dateEvaluation = new Date(params.dateEvaluation)
  if (!dateVente || Number.isNaN(dateVente.getTime()) || Number.isNaN(dateEvaluation.getTime())) return null
  if (!Number.isFinite(params.tauxCroissancePct)) return null

  const base = 1 + params.tauxCroissancePct / 100
  // Une base nulle ou négative rendrait la puissance fractionnaire non définie : on laisse la case vide.
  if (base <= 0) return null

  const jours = (dateEvaluation.getTime() - dateVente.getTime()) / 86_400_000
  const value = prix * Math.pow(base, jours / 365)
  return Number.isFinite(value) ? Math.round(value * 100) / 100 : null
}

function normalizeCode(code: string): string {
  return code
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
}

/** Résout la première valeur numérique dont le codeMachine normalisé satisfait le prédicat. */
function findNumericField(
  fields: SerializedTransaction["fields"],
  matches: (normalizedCode: string) => boolean
): number | null {
  for (const [code, value] of Object.entries(fields)) {
    if (!matches(normalizeCode(code))) continue
    const n = toNumber(value)
    if (n !== null) return n
  }
  return null
}

const roundInt = (value: number | null): number | null => (value === null ? null : Math.round(value))

/**
 * Indicateurs ajustés dans le temps (§7.8.2). Les surfaces sont retrouvées par code normalisé car les
 * libellés importés varient (`superficie_cultive_ha`, `superficieCultivée`, …). Les valeurs de référence
 * absentes comptent pour 0, ce qui correspond à un taux résiduel calculé sans construction à soustraire.
 */
export function computeAdjustedValues(
  fields: SerializedTransaction["fields"],
  params: ExportAnalysisParams
): Record<string, number | null> {
  const prixAjuste = computePrixActualise(fields, params)
  const superficieTotale = findNumericField(fields, (code) => code.startsWith("superficietotale"))
  const cultivee = findNumericField(fields, (code) => code.startsWith("superficiecultiv"))
  const boisee = findNumericField(fields, (code) => code.startsWith("superficiebois"))

  const tauxBoise = findNumericField(fields, (code) => code === "tauxboiseref") ?? 0
  const tauxCultive = findNumericField(fields, (code) => code === "tauxcultiveref") ?? 0
  const valeurBatiment = findNumericField(fields, (code) => code === "valeurbatiments") ?? 0
  const valeurMaison = findNumericField(fields, (code) => code === "valeurmaison") ?? 0
  const valeurTerrain = findNumericField(fields, (code) => code === "valeurterrainresidentiel") ?? 0

  const constructions = valeurBatiment + valeurMaison + valeurTerrain

  return {
    prix_actualise: prixAjuste,
    taux_global_ajuste:
      prixAjuste !== null && superficieTotale !== null && superficieTotale > 0
        ? roundInt(prixAjuste / superficieTotale)
        : null,
    taux_residuel_cultive_ajuste:
      prixAjuste !== null && cultivee !== null && cultivee > 0
        ? roundInt((prixAjuste - (boisee ?? 0) * tauxBoise - constructions) / cultivee)
        : null,
    taux_residuel_boise_ajuste:
      prixAjuste !== null && boisee !== null && boisee > 0
        ? roundInt((prixAjuste - (cultivee ?? 0) * tauxCultive - constructions) / boisee)
        : null,
  }
}

/**
 * Valeurs ajustées des champs calculés dépendant du prix : le prix de vente est remplacé par le prix actualisé,
 * puis toute la chaîne de règles est recalculée. Les autres valeurs de la transaction ne changent pas.
 */
export function computeValeursAjusteesChamps(
  fields: SerializedTransaction["fields"],
  prixActualise: number | null,
  champs: ChampEnrichissableConfig[]
): Record<string, number | null> {
  const dependants = champsCalculesDependantDuPrix(champs).filter(
    (champ) => champ.actif && !CHAMPS_AJUSTES_FIXES.has(champ.codeMachine)
  )
  if (dependants.length === 0) return {}

  const numeriques: Record<string, number | null> = {}
  for (const [code, value] of Object.entries(fields)) numeriques[code] = toNumber(value)
  numeriques.prix_vente = prixActualise

  const computed = recomputeIndicateurs(champs, { fields: numeriques })
  const out: Record<string, number | null> = {}
  for (const champ of dependants) out[cleAjusteChamp(champ.codeMachine)] = computed[champ.codeMachine] ?? null
  return out
}

function isTruthyText(value: SerializedValue): boolean {
  if (typeof value === "boolean") return value
  if (typeof value === "number") return value !== 0
  const normalized = String(value).trim().toLowerCase()
  return normalized !== "" && normalized !== "false" && normalized !== "0" && normalized !== "non"
}

/** Valeur prête pour une cellule Excel : nombres conservés tels quels, dates ISO, listes jointes. */
export function toCellValue(
  value: SerializedValue | undefined,
  typeDonnees: TypeDonneesChamp | null
): string | number | null {
  if (value === null || value === undefined || value === "") return null
  if (Array.isArray(value)) return value.length > 0 ? value.join(", ") : null

  switch (typeDonnees) {
    case "DATE": {
      const date = new Date(String(value))
      return Number.isNaN(date.getTime()) ? String(value) : date.toISOString().slice(0, 10)
    }
    case "BOOLEAN":
      return isTruthyText(value) ? "Oui" : "Non"
    case "DECIMAL":
    case "ENTIER": {
      const n = toNumber(value)
      return n !== null ? n : String(value)
    }
    default:
      if (typeof value === "boolean") return value ? "Oui" : "Non"
      return value
  }
}

export interface ExportTable {
  header: string[]
  rows: (string | number | null)[][]
}

/**
 * Construit la feuille de calcul (en-tête + lignes) pour les colonnes choisies. Les indicateurs ajustés
 * proviennent de l'Analyse de Dossier stockée, indexée par identifiant de transaction.
 */
/** Première colonne du tableau d'un panier : le numéro de ligne affiché (N°, 1, 2, 3…). */
export const NUMERO_TRANSACTION_KEY = "numero_transaction"
const NUMERO_TRANSACTION_COLUMN: ExportColumn = {
  key: NUMERO_TRANSACTION_KEY,
  label: "N°",
  nature: "calcule",
  typeDonnees: "ENTIER",
  defaultVisible: true,
}

export function buildExportTable(input: {
  transactions: SerializedTransaction[]
  importedFields: ImportedField[]
  champs: ChampEnrichissableConfig[]
  adjustedByTransaction: Record<string, Record<string, number | null>>
  selectedKeys: Iterable<string>
  typeCode?: string | null
  candidates?: readonly string[]
  /** Numéro de ligne de chaque transaction dans le tableau affiché (colonne N°). */
  numeroByTransaction?: Record<string, number>
}): ExportTable {
  // Ordre des clés reçues (celui du tableau affiché) ; les clés inconnues de l'export sont ignorées.
  const available = new Map(
    [
      ...buildExportColumns(input.importedFields, input.champs, input.typeCode ?? null, input.candidates ?? []),
      NUMERO_TRANSACTION_COLUMN,
    ].map((column) => [column.key, column])
  )
  const columns = [...new Set(input.selectedKeys)]
    .map((key) => available.get(key))
    .filter((column): column is ExportColumn => column !== undefined)

  const rows = input.transactions.map((transaction) => {
    const adjusted = input.adjustedByTransaction[transaction.id] ?? {}
    return columns.map((column) => {
      if (column.key === NUMERO_TRANSACTION_KEY) return input.numeroByTransaction?.[transaction.id] ?? null
      return column.nature === "ajuste"
        ? adjusted[column.key] ?? null
        : toCellValue(transaction.fields[column.key], column.typeDonnees)
    })
  })

  return { header: columns.map((column) => column.label), rows }
}

/** Nom de fichier du classeur, dérivé du nom du panier. */
export function buildExportFileName(nom: string): string {
  const slug = nom
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
  return `export-${slug || "panier"}.xlsx`
}
