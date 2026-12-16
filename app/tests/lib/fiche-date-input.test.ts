import { describe, it, expect } from "vitest"
import { valeurVersChampDate } from "@/lib/fiche"

describe("valeurVersChampDate", () => {
  it("garde le jour d'une date ISO stockée à minuit UTC", () => {
    expect(valeurVersChampDate("2025-06-19T00:00:00.000Z")).toBe("2025-06-19")
  })

  it("accepte une date déjà au format AAAA-MM-JJ", () => {
    expect(valeurVersChampDate("2025-06-19")).toBe("2025-06-19")
  })

  it("renvoie une chaîne vide sans valeur ou pour une date invalide", () => {
    expect(valeurVersChampDate(null)).toBe("")
    expect(valeurVersChampDate("")).toBe("")
    expect(valeurVersChampDate("pas une date")).toBe("")
  })
})
