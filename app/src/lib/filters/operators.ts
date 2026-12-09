import type { FilterOperator, FilterType } from "@/types/filter"

/** Libellés affichés à l'utilisateur. Les valeurs stockées (« + », « - », « !contient »…) restent inchangées. */
export const OPERATOR_LABELS: Record<FilterOperator, string> = {
  "=": "=",
  "+": "≥",
  "-": "≤",
  entre: "entre",
  in: "parmi",
  contient: "contient",
  "!contient": "ne contient pas",
  has: "contient",
}

/** Opérateur négatif → opérateur positif correspondant. Le filtre négatif est la négation du positif. */
export const OPERATEURS_NEGATIFS: Partial<Record<FilterOperator, FilterOperator>> = {
  "!contient": "contient",
}

export const DEFAULT_OPERATEURS: Record<FilterType, FilterOperator[]> = {
  PLAGE_NUMERIQUE: ["=", "+", "-", "entre"],
  PLAGE_DATE: ["=", "+", "-", "entre"],
  LISTE: ["in"],
  MULTI_SELECT: ["in"],
  RECHERCHE_TEXTE: ["contient", "!contient"],
  BOOLEEN: ["="],
  NUMERO_LOT: ["has"],
  TYPE_TRANSACTION: ["in"],
  STATUT: ["="],
  ZONE_GEO: ["in"],
  REVENTE: ["="],
}

/**
 * Opérateurs proposés pour un filtre. Les filtres créés avant l'ajout d'un opérateur gardent leur liste enregistrée :
 * les opérateurs négatifs par défaut (ex. « ne contient pas ») y sont ajoutés juste après leur équivalent positif.
 */
export function operateursProposes(type: FilterType, stored: FilterOperator[] | null | undefined): FilterOperator[] {
  const list: FilterOperator[] = stored && stored.length > 0 ? [...stored] : [...DEFAULT_OPERATEURS[type]]
  for (const op of DEFAULT_OPERATEURS[type]) {
    const positif = OPERATEURS_NEGATIFS[op]
    if (!positif || list.includes(op) || !list.includes(positif)) continue
    list.splice(list.indexOf(positif) + 1, 0, op)
  }
  return list
}
