import { describe, it, expect } from "vitest"
import { readFileSync } from "fs"
import { join } from "path"
import * as XLSX from "xlsx"
import { parseWorkbook, rowToSourceFields, extractNonEmptyEnrichmentHeaders, inferType } from "@/parsers/excel.parser"

const rawFixture = readFileSync(join(__dirname, "../fixtures/minimal.xlsx"))
const fixture = rawFixture.buffer.slice(rawFixture.byteOffset, rawFixture.byteOffset + rawFixture.byteLength)

describe("excel parser", () => {
  it("parses fixture with known sheets", () => {
    const parsed = parseWorkbook(fixture)
    expect(parsed.length).toBeGreaterThan(0)
    expect(parsed[0].typologieCode).toBe("TERRES_CULTIVEES")
    expect(parsed[0].rows.length).toBe(1)
  })

  it("maps a row to snake_case imported fields and treats coordinates as imported", () => {
    const row = {
      "No d'enr.": 22309676,
      "Date de l'acte ou de l'avant contrat": 42507,
      Vendeur: "Vendeur A",
      Acheteur: "Acheteur B",
      Lots: 5433069,
      "Prix de vente ($)": 36000,
      MRC: "Nicolet-Yamaska",
      "Ville/Municipalité": "Baie-du-Febvre",
      "Adresse complète": "Route Marie-Victorin",
      Latitude: "46.154336",
      Longitude: "-72.706115",
      "Superficie totale (ha)": 6.25,
      "Usage prédominant": "Cultures annuelles",
    }
    const mapped = rowToSourceFields(row)
    expect(mapped.numero_inscription).toBe(22309676)
    expect(mapped.date_vente).toBe(42507)
    expect(mapped.vendeur).toBe("Vendeur A")
    expect(mapped.acheteur).toBe("Acheteur B")
    expect(mapped.lots_cadastraux).toBe(5433069)
    expect(mapped.prix_vente).toBe(36000)
    expect(mapped.mrc).toBe("Nicolet-Yamaska")
    expect(mapped.municipalite).toBe("Baie-du-Febvre")
    expect(mapped.adresse).toBe("Route Marie-Victorin")
    expect(mapped.latitude).toBe("46.154336")
    expect(mapped.longitude).toBe("-72.706115")
    expect(mapped.superficie_totale_hectare).toBe(6.25)

    const candidates = extractNonEmptyEnrichmentHeaders([row])
    const headers = candidates.map((c) => c.header)
    expect(headers).not.toContain("Latitude")
    expect(headers).not.toContain("Longitude")
    expect(headers).toContain("Usage prédominant")
  })

  it("ignores source headers but keeps all enrichment columns", () => {
    const rows = [
      { "No d'enr.": "1", "Colonne vide": "", "Colonne pleine": "ABC" },
      { "No d'enr.": "2", "Colonne vide": null, "Colonne pleine": "DEF" },
    ]
    const candidates = extractNonEmptyEnrichmentHeaders(rows)
    expect(candidates.map((c) => c.header)).toEqual(["Colonne vide", "Colonne pleine"])
    expect(candidates.find((c) => c.header === "Colonne pleine")?.sample).toBe("ABC")
    expect(candidates.find((c) => c.header === "Colonne vide")?.sample).toBeNull()
  })

  it("infers types correctly", () => {
    expect(inferType(12.5)).toBe("DECIMAL")
    expect(inferType(12)).toBe("ENTIER")
    expect(inferType("texte")).toBe("TEXTE")
    expect(inferType(true)).toBe("BOOLEAN")
  })

  it("trims surrounding spaces off header keys", () => {
    const sheet = XLSX.utils.aoa_to_sheet([
      ["No d'enr.", "Colonne  "],
      [1, "ABC"],
    ])
    const workbook = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(workbook, sheet, "Terre")
    const buffer = XLSX.write(workbook, { type: "array", bookType: "xlsx" })

    const parsed = parseWorkbook(buffer)
    expect(Object.keys(parsed[0].rows[0])).toContain("Colonne")
  })
})

describe("parseWorkbook — feuilles non catégorisées", () => {
  const classeur = (feuilles: Record<string, unknown[][]>) => {
    const workbook = XLSX.utils.book_new()
    for (const [nom, aoa] of Object.entries(feuilles)) {
      XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(aoa), nom)
    }
    return XLSX.write(workbook, { type: "array", bookType: "xlsx" })
  }

  it("importe une feuille inconnue avec une colonne N° d'inscription en NON_CATEGORISE", () => {
    const parsed = parseWorkbook(classeur({ Ventes2026: [["No d'enr.", "Vendeur"], [22309676, "A"]] }))
    expect(parsed.map((p) => [p.sheet, p.typologieCode])).toEqual([["Ventes2026", "NON_CATEGORISE"]])
  })

  it("ignore une feuille inconnue sans colonne N° d'inscription", () => {
    const parsed = parseWorkbook(classeur({ "Listes valeurs": [["Plane", "Oui"]] }))
    expect(parsed).toEqual([])
  })

  it("garde Terre et Bois avec leur typologie, à côté d'une feuille non catégorisée", () => {
    const parsed = parseWorkbook(
      classeur({
        Terre: [["No d'enr.", "Vendeur"], [1, "A"]],
        Autre: [["No d'enr.", "Vendeur"], [2, "B"]],
      })
    )
    expect(parsed.map((p) => [p.sheet, p.typologieCode])).toEqual([
      ["Terre", "TERRES_CULTIVEES"],
      ["Autre", "NON_CATEGORISE"],
    ])
  })
})
