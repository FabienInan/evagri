import { defineConfig, devices } from "@playwright/test"
import { loadEnv } from "./e2e/env"

// Captures d'écran pour le wiki utilisateur. Réutilise les données de test e2e (fictives) : aucune donnée réelle
// n'est lue ni affichée. Lancer : npx playwright test -c playwright.docs.config.ts
loadEnv()

// Les captures ne doivent JAMAIS s'exécuter dans l'organisation réelle (celle de DEFAULT_ORGANISATION_ID dans .env) :
// l'installation e2e y crée des lignes de test. On force l'organisation de test de l'utilisateur e2e.
const ORGANISATION_TEST = "56e58f94-2ef3-497f-812d-98e2b874d542"
process.env.DEFAULT_ORGANISATION_ID = ORGANISATION_TEST

const PORT = Number(process.env.E2E_PORT ?? 3001)
const baseURL = process.env.E2E_BASE_URL ?? `http://localhost:${PORT}`

export default defineConfig({
  testDir: "./docs-capture",
  globalSetup: "./e2e/global-setup.ts",
  globalTeardown: "./e2e/global-teardown.ts",
  fullyParallel: false,
  workers: 1,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: [["list"]],
  use: {
    baseURL,
    viewport: { width: 1440, height: 900 },
    actionTimeout: 15_000,
    navigationTimeout: 60_000,
    colorScheme: "light",
  },
  projects: [
    { name: "setup", testMatch: /.*auth\.setup\.ts/, testDir: "./e2e" },
    {
      name: "capture",
      testMatch: /.*\.capture\.ts/,
      dependencies: ["setup"],
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 }, storageState: "e2e/.auth/user.json" },
    },
  ],
  webServer: {
    command: `npm run dev -- -p ${PORT}`,
    env: { AUTH_URL: baseURL },
    url: `${baseURL}/api/health`,
    reuseExistingServer: true,
    timeout: 180_000,
  },
})
