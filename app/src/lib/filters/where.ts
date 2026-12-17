import { Prisma } from "@prisma/client"
import { booleanTextMatches } from "@/lib/normalization/parsing"
import type { FilterInput, FilterOperator, FilterType } from "@/types/filter"
import { OPERATEURS_NEGATIFS, OPERATEUR_VIDE } from "./operators"
import { MULTI_VALUE_SEPARATOR, splitFilterValues } from "@/lib/multi-value"
import { formatNumeroLot } from "@/lib/lot-cadastral"

/** Formes sous lesquelles un numéro de lot peut être stocké : chiffres seuls, puis groupés par trois. */
export function variantesNumeroLot(value: string): string[] {
  const formes = value
    .split(/[,;|]/)
    .map((lot) => lot.replace(/\D/g, ""))
    .filter((digits) => digits !== "")
    .flatMap((digits) => [digits, formatNumeroLot(digits)])
  return Array.from(new Set(formes))
}

/** Une valeur stockée peut être une liste (« Cultures annuelles, Prairie ») : l'option choisie y figure si elle est
 *  la valeur entière, ou un élément de la liste, en début, au milieu ou en fin. */
function correspondanceElement(option: string): Prisma.ValeurChampWhereInput[] {
  const mode = "insensitive" as const
  const sep = MULTI_VALUE_SEPARATOR
  return [
    { valeurTexte: { equals: option, mode } },
    { valeurTexte: { startsWith: `${option}${sep}`, mode } },
    { valeurTexte: { endsWith: `${sep}${option}`, mode } },
    { valeurTexte: { contains: `${sep}${option}${sep}`, mode } },
  ]
}

function buildFieldWhereClause(
  field: string,
  typeFiltre: FilterType,
  operator: FilterOperator,
  value: string
): Prisma.TransactionWhereInput {
  // « est vide » : aucune valeur renseignée pour le champ (texte vide, liste de lots vide, aucune ligne).
  if (operator === OPERATEUR_VIDE) {
    return {
      NOT: {
        valeurs: {
          some: {
            champ: { codeMachine: field },
            OR: [
              { valeurNombre: { not: null } },
              { valeurTexte: { not: "" } },
              { valeurDate: { not: null } },
              { valeurBooleen: { not: null } },
              { valeurTexteMultiple: { isEmpty: false } },
            ],
          },
        },
      },
    }
  }
  // Un opérateur négatif est la négation de son équivalent positif : les transactions sans valeur y figurent.
  const positif = OPERATEURS_NEGATIFS[operator]
  if (positif) return { NOT: buildFieldWhereClause(field, typeFiltre, positif, value) }

  let valeurClause: Prisma.ValeurChampWhereInput = { champ: { codeMachine: field } }
  // Les lots cadastraux sont stockés dans valeur_texte_multiple, quel que soit le type de filtre configuré :
  // un filtre texte posé dessus cherchait valeur_texte, vide pour ces champs, et ne trouvait rien.
  const typeEffectif: FilterType = field === "lots_cadastraux" && typeFiltre === "RECHERCHE_TEXTE" ? "NUMERO_LOT" : typeFiltre

  switch (typeEffectif) {
    case "RECHERCHE_TEXTE":
      valeurClause = { ...valeurClause, valeurTexte: { contains: value, mode: "insensitive" } }
      break
    case "PLAGE_NUMERIQUE":
      if (operator === "entre") {
        const [min, max] = value.split("-").map(Number)
        valeurClause = { ...valeurClause, valeurNombre: { gte: min, lte: max } }
      } else if (operator === "+") valeurClause = { ...valeurClause, valeurNombre: { gte: Number(value) } }
      else if (operator === "-") valeurClause = { ...valeurClause, valeurNombre: { lte: Number(value) } }
      else valeurClause = { ...valeurClause, valeurNombre: { equals: Number(value) } }
      break
    case "PLAGE_DATE":
      if (operator === "entre") {
        const [start, end] = value.split(",").map((s) => new Date(s.trim()))
        valeurClause = { ...valeurClause, valeurDate: { gte: start, lte: end } }
      } else if (operator === "+") valeurClause = { ...valeurClause, valeurDate: { gte: new Date(value) } }
      else if (operator === "-") valeurClause = { ...valeurClause, valeurDate: { lte: new Date(value) } }
      else valeurClause = { ...valeurClause, valeurDate: { equals: new Date(value) } }
      break
    case "LISTE":
      valeurClause = { ...valeurClause, valeurTexte: { in: splitFilterValues(value), mode: "insensitive" } }
      break
    case "MULTI_SELECT":
      valeurClause = { ...valeurClause, OR: splitFilterValues(value).flatMap(correspondanceElement) }
      break
    case "BOOLEEN": {
      // Le champ ciblé peut être un vrai BOOLEAN (valeur_booleen) ou un champ TEXTE dont la réponse est
      // stockée telle quelle (« Oui »/« Non » dans valeur_texte). On matche les deux, sinon un filtre
      // booléen posé sur un champ texte renvoie zéro résultat en silence.
      const truthy = value === "true"
      valeurClause = {
        ...valeurClause,
        OR: [
          { valeurBooleen: truthy },
          { valeurTexte: { in: booleanTextMatches(truthy), mode: "insensitive" } },
        ],
      }
      break
    }
    case "NUMERO_LOT":
      // Plusieurs numéros possibles, séparés par des virgules ; chacun est cherché sous ses deux formes
      // (« 6211995 » et « 6 211 995 ») car le stockage n'est pas uniforme.
      valeurClause = { ...valeurClause, valeurTexteMultiple: { hasSome: variantesNumeroLot(value) } }
      break
    default:
      valeurClause = { ...valeurClause, valeurTexte: { contains: value, mode: "insensitive" } }
  }

  return { valeurs: { some: valeurClause } }
}

export function buildWhereClause(filters: FilterInput[]): Prisma.TransactionWhereInput {
  const andClauses: Prisma.TransactionWhereInput[] = []

  for (const f of filters) {
    if (!f.value && f.value !== "0" && f.operator !== OPERATEUR_VIDE) continue
    let clause: Prisma.TransactionWhereInput = {}

    switch (f.typeFiltre as FilterType) {
      case "RECHERCHE_TEXTE":
      case "PLAGE_NUMERIQUE":
      case "PLAGE_DATE":
      case "LISTE":
      case "MULTI_SELECT":
      case "BOOLEEN":
      case "NUMERO_LOT":
        clause = buildFieldWhereClause(f.field, f.typeFiltre as FilterType, f.operator as FilterOperator, f.value)
        break
      case "TYPE_TRANSACTION":
        clause = { valeurs: { some: { champ: { codeMachine: "typeTransaction" }, valeurTexte: { in: f.value.split(",") } } } }
        break
      case "STATUT":
        clause = { statut: f.operator === "=" ? (f.value as never) : { in: f.value.split(",") as never } }
        break
      case "ZONE_GEO":
      case "REVENTE":
        // appliqués de manière applicative après la requête
        break
    }

    if (Object.keys(clause).length > 0) andClauses.push(clause)
  }

  return andClauses.length > 0 ? { AND: andClauses } : {}
}
