import { describe, it, expect } from "vitest"
import { prisma } from "@/lib/prisma"
import { buildWhereClause } from "@/lib/filters/where"
import { operateursProposes, OPERATEUR_VIDE, OPERATOR_LABELS, DEFAULT_OPERATEURS } from "@/lib/filters/operators"
import type { FilterInput } from "@/types/filter"

const vide = (field: string, typeFiltre: FilterInput["typeFiltre"]): FilterInput => ({
  id: field,
  typeFiltre,
  field,
  operator: OPERATEUR_VIDE,
  value: "",
})

describe("opérateur « est vide »", () => {
  it("est proposé aux filtres de valeur, y compris ceux créés avant son introduction", () => {
    expect(operateursProposes("NUMERO_LOT", ["has"])).toEqual(["has", "vide"])
    expect(operateursProposes("LISTE", ["in"])).toEqual(["in", "vide"])
    expect(DEFAULT_OPERATEURS.PLAGE_NUMERIQUE).toContain("vide")
  })

  it("n'est pas proposé aux filtres de statut, de type ou de zone", () => {
    expect(operateursProposes("STATUT", ["="])).not.toContain("vide")
    expect(operateursProposes("ZONE_GEO", ["in"])).not.toContain("vide")
  })

  it("a un libellé affichable", () => {
    expect(OPERATOR_LABELS.vide).toBe("est vide")
  })

  it("se construit sans valeur saisie et exclut les transactions qui ont une valeur", () => {
    const clause = buildWhereClause([vide("lots_cadastraux", "NUMERO_LOT")])
    expect(clause).toEqual({
      AND: [
        {
          NOT: {
            valeurs: {
              some: {
                champ: { codeMachine: "lots_cadastraux" },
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
        },
      ],
    })
  })

  it("est une requête Prisma valide sur la base", async () => {
    // Exécution réelle : Prisma valide la clause (isEmpty sur une liste) ; l'organisation de test n'a pas de transaction.
    const rows = await prisma.transaction.findMany({
      where: buildWhereClause([vide("lots_cadastraux", "NUMERO_LOT")]),
      take: 1,
      select: { id: true },
    })
    expect(Array.isArray(rows)).toBe(true)
  })
})
