import { describe, it, expect } from "vitest"
import { normaliserNomVille, separerIndice, trouverMrcPourVille } from "@/lib/referentiel/mrc-par-ville"
import { MUNICIPALITES_QUEBEC_TUPLES } from "@/lib/referentiel/municipalites-quebec"

describe("normaliserNomVille", () => {
  it("développe ST et STE, retire accents et ponctuation", () => {
    expect(normaliserNomVille("ST-ANDRE")).toBe("SAINT ANDRE")
    expect(normaliserNomVille("STE-HELENE")).toBe("SAINTE HELENE")
    expect(normaliserNomVille("Saint-Sévère")).toBe("SAINT SEVERE")
    expect(normaliserNomVille("L'Ange-Gardien")).toBe("L ANGE GARDIEN")
  })
})

describe("separerIndice", () => {
  it("retire les codes de statut et garde l'indice", () => {
    expect(separerIndice("STE-PERPETUE (M) (L'ISLET)")).toEqual({ nom: "STE-PERPETUE", indice: "L'ISLET" })
    expect(separerIndice("ST-SEBASTIEN (P)")).toEqual({ nom: "ST-SEBASTIEN", indice: null })
    expect(separerIndice("ST-ELZEAR (BEAUCE)")).toEqual({ nom: "ST-ELZEAR", indice: "BEAUCE" })
  })
})

describe("trouverMrcPourVille", () => {
  it("rapproche une ville unique du répertoire officiel", () => {
    const r = trouverMrcPourVille("ADSTOCK")
    expect(r.statut).toBe("unique")
    expect(r.mrc).toBe("Les Appalaches")
  })

  it("accepte une ville écrite avec abréviation et code de statut", () => {
    const r = trouverMrcPourVille("STE-PERPETUE (M) (L'ISLET)")
    expect(r.mrc).toBe("L'Islet")
  })

  it("rattache une ville-territoire à elle-même", () => {
    expect(trouverMrcPourVille("Québec").mrc).toBe("Québec")
  })

  it("signale un homonyme sans indice comme ambigu", () => {
    const homonymes = new Set(
      MUNICIPALITES_QUEBEC_TUPLES.filter(([, nom]) => normaliserNomVille(nom) === "SAINT ANDRE").map(([, , , mrc]) => mrc)
    )
    if (homonymes.size > 1) {
      const r = trouverMrcPourVille("ST-ANDRE")
      expect(r.statut).toBe("ambigu")
      expect(r.mrc).toBeNull()
    }
  })

  it("retourne absent pour une ville inconnue", () => {
    const r = trouverMrcPourVille("VILLE INEXISTANTE XYZ")
    expect(r.statut).toBe("absent")
    expect(r.mrc).toBeNull()
  })
})
