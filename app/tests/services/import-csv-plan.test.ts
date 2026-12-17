import { describe, it, expect } from "vitest"
import { planifierImportCsv } from "@/services/import-csv-plan"
import type { TransactionCsv } from "@/parsers/csv-evagri.parser"

function transaction(numero: string, lots: string[]): TransactionCsv {
  return { numero_inscription: numero, lots_cadastraux: lots } as unknown as TransactionCsv
}

describe("planifierImportCsv", () => {
  it("crée une transaction dont le numéro est inconnu", () => {
    const [action] = planifierImportCsv([transaction("1", ["A"])], new Set())
    expect(action.type).toBe("creer")
  })

  it("ignore toute transaction dont le numéro est déjà en base, même avec un lot nouveau", () => {
    const [action] = planifierImportCsv([transaction("1", ["A", "NOUVEAU"])], new Set(["1"]))
    expect(action).toEqual({ type: "ignorer", numero: "1" })
  })

  it("traite chaque transaction du fichier, dans l'ordre", () => {
    const actions = planifierImportCsv([transaction("1", ["A"]), transaction("2", ["X"])], new Set(["1"]))
    expect(actions.map((a) => a.type)).toEqual(["ignorer", "creer"])
  })
})
