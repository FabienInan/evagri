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
  vide: "est vide",
}

/** Opérateur « est vide » : la transaction n'a aucune valeur pour le champ. Il n'utilise pas de valeur saisie. */
export const OPERATEUR_VIDE = "vide" as const

/** Types de filtre qui proposent « est vide » (les filtres de statut, de type ou de zone n'ont pas de valeur à vider). */
const TYPES_AVEC_OPERATEUR_VIDE: FilterType[] = [
  "RECHERCHE_TEXTE",
  "PLAGE_NUMERIQUE",
  "PLAGE_DATE",
  "LISTE",
  "MULTI_SELECT",
  "NUMERO_LOT",
]

/** Opérateur négatif → opérateur positif correspondant. Le filtre négatif est la négation du positif. */
export const OPERATEURS_NEGATIFS: Partial<Record<FilterOperator, FilterOperator>> = {
  "!contient": "contient",
}

export const DEFAULT_OPERATEURS: Record<FilterType, FilterOperator[]> = {
  PLAGE_NUMERIQUE: ["=", "+", "-", "entre", "vide"],
  PLAGE_DATE: ["=", "+", "-", "entre", "vide"],
  LISTE: ["in", "vide"],
  MULTI_SELECT: ["in", "vide"],
  RECHERCHE_TEXTE: ["contient", "!contient", "vide"],
  BOOLEEN: ["="],
  NUMERO_LOT: ["has", "vide"],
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
  // « est vide » est ajouté aux filtres créés avant son introduction, comme les opérateurs négatifs.
  if (TYPES_AVEC_OPERATEUR_VIDE.includes(type) && !list.includes(OPERATEUR_VIDE)) list.push(OPERATEUR_VIDE)
  return list
}
