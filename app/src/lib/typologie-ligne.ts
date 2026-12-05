/**
 * Type de transaction d'une ligne importée. Par défaut, le type de la feuille (Terre, Bois, …).
 * Une ligne qui a une colonne Maison renseignée est une transaction de type Ferme.
 */

/** En-têtes de la colonne Maison, selon la feuille (« Maison » dans Bois, « Maison(s) » dans Terre). */
const EN_TETES_MAISON = new Set(["maison", "maison(s)"])

export const TYPOLOGIE_FERME = "FERME"

function renseignee(valeur: unknown): boolean {
  if (valeur === null || valeur === undefined) return false
  return String(valeur).replace(/\s/g, "") !== ""
}

export function typologieDeLigne(typologieFeuille: string, row: Record<string, unknown>): string {
  const maison = Object.entries(row).some(([entete, valeur]) => EN_TETES_MAISON.has(entete.trim().toLowerCase()) && renseignee(valeur))
  return maison ? TYPOLOGIE_FERME : typologieFeuille
}
