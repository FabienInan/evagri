import { describe, expect, it } from "vitest"
import { determinerTypeDepuisFichier, SEUIL_VALEURS_LISTE } from "@/lib/configuration-champs-import"

describe("determinerTypeDepuisFichier", () => {
  it("ignore les cellules vides et les espaces insécables", () => {
    expect(determinerTypeDepuisFichier("x", [null, "", " ", "Plane"])).toEqual({
      typeDonnees: "LISTE",
      optionsListe: ["Plane"],
    })
  })

  it("garde les colonnes numériques en numérique, sans options", () => {
    expect(determinerTypeDepuisFichier("superficie", [1, 2, 3])).toEqual({ typeDonnees: "ENTIER", optionsListe: null })
    expect(determinerTypeDepuisFichier("superficie", [1, 2.5, "3"])).toEqual({ typeDonnees: "DECIMAL", optionsListe: null })
  })

  it("fait une liste des textes à peu de valeurs distinctes, normalisées comme à l'import", () => {
    const resultat = determinerTypeDepuisFichier("topographie", ["Plane", "Plane ", "Sable", "Plane"])
    expect(resultat.typeDonnees).toBe("LISTE")
    expect(resultat.optionsListe).toEqual(["Plane", "Sable"])
  })

  it("reste TEXTE au-delà du seuil de valeurs distinctes", () => {
    const valeurs = Array.from({ length: SEUIL_VALEURS_LISTE + 1 }, (_, i) => `Adresse ${i}`)
    expect(determinerTypeDepuisFichier("adresse", valeurs)).toEqual({ typeDonnees: "TEXTE", optionsListe: null })
  })

  it("accepte exactement le seuil de valeurs distinctes", () => {
    const valeurs = Array.from({ length: SEUIL_VALEURS_LISTE }, (_, i) => `Valeur ${i}`)
    expect(determinerTypeDepuisFichier("code", valeurs).typeDonnees).toBe("LISTE")
  })

  it("fait une liste quand les valeurs mélangent texte et nombres, peu de valeurs distinctes", () => {
    expect(determinerTypeDepuisFichier("mixte", [1, "Plane", 2, 1])).toEqual({
      typeDonnees: "LISTE",
      optionsListe: ["1", "2", "Plane"],
    })
  })

  it("reste TEXTE pour une colonne de dates", () => {
    const dates = [new Date("2020-01-01"), new Date("2020-02-01")]
    expect(determinerTypeDepuisFichier("date", dates)).toEqual({ typeDonnees: "TEXTE", optionsListe: null })
  })

  it("reste TEXTE quand toutes les cellules sont vides", () => {
    expect(determinerTypeDepuisFichier("vide", [null, ""])).toEqual({ typeDonnees: "TEXTE", optionsListe: null })
  })
})
