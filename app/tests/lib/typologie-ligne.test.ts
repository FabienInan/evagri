import { describe, expect, it } from "vitest"
import { typologieDeLigne } from "@/lib/typologie-ligne"

describe("typologieDeLigne", () => {
  it("garde le type de la feuille quand la colonne Maison est vide", () => {
    expect(typologieDeLigne("TERRES_CULTIVEES", { "Maison(s)": null, Vendeur: "A" })).toBe("TERRES_CULTIVEES")
    expect(typologieDeLigne("TERRES_BOISEES", { Maison: " " })).toBe("TERRES_BOISEES")
  })

  it("range en Ferme une ligne dont la colonne Maison(s) est renseignée", () => {
    expect(typologieDeLigne("TERRES_CULTIVEES", { "Maison(s)": "1 maison" })).toBe("FERME")
  })

  it("reconnaît la colonne Maison de la feuille Bois", () => {
    expect(typologieDeLigne("TERRES_BOISEES", { Maison: "Résidence" })).toBe("FERME")
  })

  it("accepte une valeur numérique", () => {
    expect(typologieDeLigne("TERRES_CULTIVEES", { "Maison(s)": 1 })).toBe("FERME")
  })
})
