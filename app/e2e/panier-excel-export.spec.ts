import { expect, test } from "@playwright/test"
import { readFile } from "node:fs/promises"
import * as XLSX from "xlsx"
import { fixtures } from "./fixtures"

const fx = fixtures()

test("exporte directement les colonnes affichées, avec le prix actualisé", async ({ page }) => {
  await page.goto(`/paniers/${fx.paniers.source}`)

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Exporter Excel" }).click(),
  ])

  expect(download.suggestedFilename()).toMatch(/^export-.+\.xlsx$/)
  const path = await download.path()
  const workbook = XLSX.read(await readFile(path), { type: "buffer" })
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(workbook.Sheets[workbook.SheetNames[0]])

  expect(rows.length).toBeGreaterThan(0)
  // Colonnes importées visibles par défaut + indicateur ajusté calculé à partir du dossier et du panier.
  expect(rows[0]).toHaveProperty("N° d'inscription")
  expect(rows[0]).toHaveProperty("Prix actualisé")
})
