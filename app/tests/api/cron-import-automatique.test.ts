import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const executer = vi.hoisted(() => vi.fn())
vi.mock("@/services/import-automatique.service", () => ({ executerImportsAutomatiques: executer }))

import { POST } from "@/app/api/cron/import-automatique/route"

const URL_CRON = "http://localhost:3000/api/cron/import-automatique"

function requete(authorization?: string) {
  return new Request(URL_CRON, {
    method: "POST",
    headers: authorization === undefined ? {} : { authorization },
  })
}

describe("POST /api/cron/import-automatique", () => {
  beforeEach(() => {
    vi.stubEnv("CRON_SECRET", "secret-de-test-0123456789")
    executer.mockResolvedValue([{ organisationId: "org-1", statut: "DOSSIER_NON_DEFINI", message: "x" }])
  })
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.clearAllMocks()
  })

  it("refuse le déclenchement quand CRON_SECRET n'est pas configuré", async () => {
    vi.stubEnv("CRON_SECRET", "")
    const res = await POST(requete("Bearer quelconque"))
    expect(res.status).toBe(503)
    expect(executer).not.toHaveBeenCalled()
  })

  it("refuse sans en-tête Authorization", async () => {
    const res = await POST(requete())
    expect(res.status).toBe(401)
    expect(executer).not.toHaveBeenCalled()
  })

  it("refuse un mauvais secret, y compris un préfixe du bon secret", async () => {
    expect((await POST(requete("Bearer mauvais-secret-0123456789"))).status).toBe(401)
    expect((await POST(requete("Bearer secret-de-test"))).status).toBe(401)
    expect((await POST(requete("secret-de-test-0123456789"))).status).toBe(401)
    expect(executer).not.toHaveBeenCalled()
  })

  it("lance les imports planifiés avec le bon secret et renvoie le bilan", async () => {
    const res = await POST(requete("Bearer secret-de-test-0123456789"))
    expect(res.status).toBe(200)
    expect(executer).toHaveBeenCalledTimes(1)
    expect(executer.mock.calls[0][0]).toBeInstanceOf(Date)
    expect(await res.json()).toEqual({
      ok: true,
      resultats: [{ organisationId: "org-1", statut: "DOSSIER_NON_DEFINI", message: "x" }],
    })
  })
})
