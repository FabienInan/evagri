import { test, expect, type Page } from "@playwright/test"
import { resolve } from "node:path"
import { fixtures } from "../e2e/fixtures"

// Dossier de sortie : le wiki utilisateur (mkdocs), à côté du dépôt de l'application.
const OUT = resolve(process.cwd(), "../evagri-wiki/docs/utilisateur/images")

async function shot(page: Page, nom: string) {
  await page.waitForLoadState("networkidle")
  // Masque le badge et l'overlay d'erreur du mode développement Next.js, absents en production.
  await page.addStyleTag({ content: "nextjs-portal, [data-nextjs-toast], [data-nextjs-dev-tools-button] { display: none !important; }" })
  await page.waitForTimeout(600)
  await page.screenshot({ path: resolve(OUT, `${nom}.png`), fullPage: false })
}

test.describe.configure({ mode: "serial" })

test("captures des écrans du guide", async ({ page }) => {
  const f = fixtures()

  await page.goto("/transactions")
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
  await shot(page, "transactions-liste")

  await page.goto(`/transactions/${f.transactions.t1}`)
  await page.waitForLoadState("networkidle")
  await shot(page, "fiche-transaction")

  await page.goto("/transactions/map")
  await shot(page, "carte")

  await page.goto("/dossiers")
  await shot(page, "dossiers-liste")

  await page.goto(`/dossiers/${f.dossierId}`)
  await shot(page, "dossier-detail")

  await page.goto(`/paniers/${f.paniers.source}`)
  await shot(page, "panier")

  await page.goto("/admin/champs")
  await shot(page, "admin-champs")

  await page.goto("/admin/filters")
  await shot(page, "admin-filtres")

  await page.goto("/admin/import")
  await shot(page, "admin-imports")

  await page.goto("/admin/utilisateurs")
  await shot(page, "admin-utilisateurs")

  await page.goto("/compte/mot-de-passe")
  await shot(page, "compte-mot-de-passe")
})

test("capture de la page de connexion", async ({ browser }) => {
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] }, viewport: { width: 1440, height: 900 } })
  const page = await context.newPage()
  await page.goto("/login")
  await shot(page, "connexion")
  await context.close()
})
