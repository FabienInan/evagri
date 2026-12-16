import { describe, it, expect } from "vitest"
import { buildWhereClause, variantesNumeroLot } from "@/lib/filters/where"
import { joinFilterValues, splitFilterValues } from "@/lib/multi-value"

const multi = (value: string) =>
  buildWhereClause([{ id: "f", typeFiltre: "MULTI_SELECT", field: "type_de_culture", operator: "in", value } as never])

describe("filtre multi-sélection", () => {
  it("garde une option contenant une virgule comme une seule valeur", () => {
    expect(splitFilterValues(joinFilterValues(["Cultures annuelles, Prairie"]))).toEqual(["Cultures annuelles, Prairie"])
  })

  it("une seule valeur retrouve une transaction qui la contient dans une liste", () => {
    const clause = JSON.stringify(multi("Prairie"))
    // Le stockage garde « Cultures annuelles, Prairie » : « Prairie » seule doit y correspondre.
    expect(clause).toContain('"startsWith":"Prairie, "')
    expect(clause).toContain('"endsWith":", Prairie"')
    expect(clause).toContain('"contains":", Prairie, "')
    expect(clause).toContain('"equals":"Prairie"')
  })

  it("une option à virgule correspond à la valeur entière, sans découpage", () => {
    const clause = JSON.stringify(multi("Cultures annuelles, Prairie"))
    expect(clause).toContain('"equals":"Cultures annuelles, Prairie"')
    expect(clause).not.toContain('"equals":"Prairie"')
  })

  it("plusieurs valeurs sont reliées par OR", () => {
    const where = multi(joinFilterValues(["Prairie", "Maïs"])) as { AND: { valeurs: { some: { OR: unknown[] } } }[] }
    expect(where.AND[0].valeurs.some.OR).toHaveLength(8)
  })
})

describe("filtre numéro de lot", () => {
  it("cherche chaque numéro sous sa forme brute et groupée", () => {
    expect(variantesNumeroLot("6211995")).toEqual(["6211995", "6 211 995"])
  })

  it("accepte plusieurs numéros séparés par des virgules", () => {
    expect(variantesNumeroLot("6211995, 123")).toEqual(["6211995", "6 211 995", "123"])
  })

  it("trouve un lot saisi avec des espaces", () => {
    expect(variantesNumeroLot("6 211 995")).toEqual(["6211995", "6 211 995"])
  })
})

describe("filtre lots cadastraux configuré en texte", () => {
  it("cherche quand même dans les lots stockés, pas dans valeur_texte", () => {
    const where = buildWhereClause([
      { id: "f", typeFiltre: "RECHERCHE_TEXTE", field: "lots_cadastraux", operator: "contient", value: "6211995" } as never,
    ])
    const clause = JSON.stringify(where)
    expect(clause).toContain('"valeurTexteMultiple":{"hasSome":["6211995","6 211 995"]}')
    expect(clause).not.toContain('"valeurTexte"')
  })
})
