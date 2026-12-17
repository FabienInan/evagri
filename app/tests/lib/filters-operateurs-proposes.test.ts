import { describe, expect, it } from "vitest"
import { operateursProposes } from "@/lib/filters/operators"

describe("operateursProposes", () => {
  it("ajoute « ne contient pas » à un filtre texte enregistré avant cet opérateur", () => {
    expect(operateursProposes("RECHERCHE_TEXTE", ["contient"])).toEqual(["contient", "!contient", "vide"])
  })

  it("ne duplique pas un opérateur déjà enregistré", () => {
    expect(operateursProposes("RECHERCHE_TEXTE", ["contient", "!contient"])).toEqual(["contient", "!contient", "vide"])
  })

  it("utilise les opérateurs par défaut sans liste enregistrée", () => {
    expect(operateursProposes("RECHERCHE_TEXTE", null)).toEqual(["contient", "!contient", "vide"])
  })

  it("ne change pas les autres types", () => {
    expect(operateursProposes("PLAGE_NUMERIQUE", ["=", "+"])).toEqual(["=", "+", "vide"])
  })
})
