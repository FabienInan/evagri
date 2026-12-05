import { normalizeEnrichmentText } from "@/lib/normalization/transforms"
import { inferType } from "@/parsers/excel.parser"
import type { TypeDonneesChamp } from "@/types/champ"

/**
 * Premier import manuel (aucune transaction en base) : le type et les options d'un champ enrichissable sont
 * déduits uniquement des valeurs du fichier, sans le catalogue.
 */

/** Au-delà de ce nombre de valeurs distinctes, une colonne texte reste TEXTE et n'est pas une liste. */
export const SEUIL_VALEURS_LISTE = 30

export interface TypeDepuisFichier {
  typeDonnees: TypeDonneesChamp
  optionsListe: string[] | null
}

function estVide(valeur: unknown): boolean {
  return valeur === null || valeur === undefined || (typeof valeur === "string" && valeur.trim() === "")
}

/**
 * Type et options d'une colonne à partir de toutes ses valeurs non vides :
 * - seulement des nombres (ou des textes numériques) : DECIMAL si une valeur a une décimale, sinon ENTIER ;
 * - textes seuls, au plus SEUIL_VALEURS_LISTE valeurs distinctes après normalisation : LISTE, options = ces valeurs ;
 * - le reste : TEXTE.
 * Les valeurs sont normalisées comme à l'import (`normalizeEnrichmentText`), donc les options correspondent
 * exactement à ce qui sera stocké.
 */
export function determinerTypeDepuisFichier(codeMachine: string, valeurs: unknown[]): TypeDepuisFichier {
  const presentes = valeurs.filter((v) => !estVide(v))
  if (presentes.length === 0) return { typeDonnees: "TEXTE", optionsListe: null }

  // Une colonne de dates n'est pas une liste : le type DATE n'est pas traité ici.
  if (presentes.some((v) => v instanceof Date)) return { typeDonnees: "TEXTE", optionsListe: null }

  const types = presentes.map((v) => (typeof v === "string" || typeof v === "number" ? inferType(v) : "TEXTE"))
  if (types.every((t) => t === "ENTIER" || t === "DECIMAL")) {
    return { typeDonnees: types.includes("DECIMAL") ? "DECIMAL" : "ENTIER", optionsListe: null }
  }

  const options = [
    ...new Set(presentes.map((v) => normalizeEnrichmentText(codeMachine, String(v)).trim()).filter((s) => s !== "")),
  ].sort((a, b) => a.localeCompare(b, "fr"))
  if (options.length <= SEUIL_VALEURS_LISTE) return { typeDonnees: "LISTE", optionsListe: options }

  return { typeDonnees: "TEXTE", optionsListe: null }
}
