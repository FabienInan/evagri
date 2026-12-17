import { MUNICIPALITES_QUEBEC_TUPLES, type MunicipaliteQuebec } from "./municipalites-quebec"

/**
 * Rapprochement d'un nom de ville (tel qu'il arrive dans les exports) avec son MRC, à partir du répertoire officiel.
 *
 * Les exports écrivent les noms en abréviations et en majuscules sans accents (« ST-ANDRE », « STE-FELICITE (MATANE) »),
 * parfois suivis d'un code de statut (« (P) » paroisse, « (M) » municipalité, « (V) » ville, « (C) » canton) ou d'un
 * indice qui désigne la MRC ou la municipalité voisine (« (BEAUCE) »). L'indice sert à départager les homonymes.
 */

export type StatutRapprochement =
  | "unique" // une seule municipalité porte ce nom
  | "par-indice" // homonymes départagés par l'indice entre parenthèses
  | "par-prefixe" // nom tronqué par l'export, un seul nom officiel le commence
  | "ambigu" // homonymes dans plusieurs MRC, aucun indice ne tranche
  | "absent" // aucune municipalité du répertoire ne correspond

export interface ResultatMrc {
  statut: StatutRapprochement
  mrc: string | null
  municipalite: MunicipaliteQuebec | null
  /** Pour un homonyme ambigu : les MRC possibles, à choisir par l'évaluateur. Vide sinon. */
  candidats: string[]
}

/** Longueur à partir de laquelle l'export tronque souvent le nom (ex. « STE-CATHERINE-DE-LA-JACQUES-CA »). */
const LONGUEUR_TRONCATURE = 28

/** Noms de municipalité sous forme exacte, sans accents ni ponctuation, abréviations développées. */
export function normaliserNomVille(valeur: string): string {
  const sansAccents = valeur.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase()
  const alnum = sansAccents.replace(/['’]/g, " ").replace(/[^A-Z0-9]+/g, " ").trim()
  return alnum
    .replace(/^STE\b/, "SAINTE")
    .replace(/^ST\b/, "SAINT")
    .replace(/\bSTE\b/g, "SAINTE")
    .replace(/\bST\b/g, "SAINT")
    .replace(/\s+/g, " ")
    .trim()
}

/** Sépare « STE-PERPETUE (M) (L'ISLET) » en nom et indice : les codes de statut (une ou deux lettres) sont retirés. */
export function separerIndice(valeur: string): { nom: string; indice: string | null } {
  const sansStatut = valeur.trim().replace(/\(\s*[A-Za-z]{1,2}\s*\)/g, " ")
  const correspondance = sansStatut.match(/^(.*?)\s*\(([^)]*)\)\s*(.*)$/)
  if (!correspondance) return { nom: sansStatut.replace(/\s+/g, " ").trim(), indice: null }
  const nom = `${correspondance[1]} ${correspondance[3]}`.replace(/\s+/g, " ").trim()
  const indice = correspondance[2].trim()
  return { nom, indice: indice || null }
}

interface EntreeRepertoire {
  municipalite: MunicipaliteQuebec
  cle: string
  cleMrc: string
}

const ENTREES: EntreeRepertoire[] = MUNICIPALITES_QUEBEC_TUPLES.map(([code, nom, type, mrc, region]) => ({
  municipalite: { code, nom, type, mrc, region },
  cle: normaliserNomVille(nom),
  cleMrc: mrc ? normaliserNomVille(mrc) : "",
}))

const PAR_CLE = new Map<string, EntreeRepertoire[]>()
for (const entree of ENTREES) {
  const liste = PAR_CLE.get(entree.cle) ?? []
  liste.push(entree)
  PAR_CLE.set(entree.cle, liste)
}

function departager(candidats: EntreeRepertoire[], indice: string | null): EntreeRepertoire[] {
  if (!indice) return candidats
  const cle = normaliserNomVille(indice)
  return candidats.filter((c) => c.cleMrc === cle || c.cle === cle || (c.cleMrc !== "" && c.cleMrc.includes(cle)))
}

/** Homonymes non départagés : aucune MRC imposée, les candidats sont listés pour l'évaluateur. */
function ambigu(candidats: EntreeRepertoire[]): ResultatMrc {
  const mrcs = [...new Set(candidats.map((c) => c.municipalite.mrc).filter((m): m is string => m !== null))]
  return { statut: "ambigu", mrc: null, municipalite: null, candidats: mrcs }
}

function resultat(statut: StatutRapprochement, candidats: EntreeRepertoire[]): ResultatMrc {
  const premier = candidats[0]?.municipalite ?? null
  return { statut, mrc: premier?.mrc ?? null, municipalite: premier, candidats: [] }
}

/** Trouve la MRC d'une ville telle qu'écrite dans un export. */
export function trouverMrcPourVille(valeur: string): ResultatMrc {
  const { nom, indice } = separerIndice(valeur)
  const cle = normaliserNomVille(nom)
  if (!cle) return { statut: "absent", mrc: null, municipalite: null, candidats: [] }

  const exacts = PAR_CLE.get(cle) ?? []
  if (exacts.length === 1) return resultat("unique", exacts)
  if (exacts.length > 1) {
    const memeMrc = exacts.every((c) => c.municipalite.mrc === exacts[0].municipalite.mrc)
    if (memeMrc) return resultat("unique", exacts)
    const departage = departager(exacts, indice)
    if (departage.length >= 1 && departage.every((c) => c.municipalite.mrc === departage[0].municipalite.mrc)) {
      return resultat("par-indice", departage)
    }
    return ambigu(exacts)
  }

  if (cle.length >= LONGUEUR_TRONCATURE) {
    const prefixes = ENTREES.filter((e) => e.cle.startsWith(cle))
    if (prefixes.length >= 1 && prefixes.every((c) => c.municipalite.mrc === prefixes[0].municipalite.mrc)) {
      return resultat("par-prefixe", prefixes)
    }
    if (prefixes.length > 1) return ambigu(prefixes)
  }

  return { statut: "absent", mrc: null, municipalite: null, candidats: [] }
}
