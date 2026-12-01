import { beforeEach, describe, expect, it, vi } from "vitest"

const prismaMock = vi.hoisted(() => ({
  importAutomatique: { upsert: vi.fn(), findUnique: vi.fn() },
}))
vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }))

const sessionMock = vi.hoisted(() => ({ verifierZone: vi.fn(), utilisateurPourZone: vi.fn() }))
vi.mock("@/lib/session", () => sessionMock)

const journalMock = vi.hoisted(() => ({ journaliser: vi.fn() }))
vi.mock("@/server/journal", () => journalMock)

const fsMock = vi.hoisted(() => ({ stat: vi.fn() }))
vi.mock("node:fs/promises", () => ({ default: fsMock, ...fsMock }))

import { sauvegarderImportAutomatique } from "@/server/actions/import-automatique"

const utilisateur = { id: "u-1", organisationId: "org-1" }

const valide = {
  actif: true,
  dossier: "/app/imports",
  frequence: "HEBDOMADAIRE",
  jourSemaine: 1,
  heure: "06:00",
}

beforeEach(() => {
  vi.clearAllMocks()
  sessionMock.verifierZone.mockResolvedValue({ ok: true, utilisateur })
  fsMock.stat.mockResolvedValue({ isDirectory: () => true })
  prismaMock.importAutomatique.upsert.mockResolvedValue({ id: "cfg-1" })
})

describe("sauvegarderImportAutomatique", () => {
  it("refuse sans accès à la zone configuration", async () => {
    sessionMock.verifierZone.mockResolvedValue({ ok: false, error: "non autorisé" })
    const res = await sauvegarderImportAutomatique(valide)
    expect(res).toEqual({ ok: false, error: "non autorisé" })
    expect(prismaMock.importAutomatique.upsert).not.toHaveBeenCalled()
  })

  it("refuse une heure invalide", async () => {
    const res = await sauvegarderImportAutomatique({ ...valide, heure: "25:00" })
    expect(res.ok).toBe(false)
    expect(prismaMock.importAutomatique.upsert).not.toHaveBeenCalled()
  })

  it("exige un jour de semaine pour une fréquence hebdomadaire", async () => {
    const res = await sauvegarderImportAutomatique({ ...valide, jourSemaine: null })
    expect(res.ok).toBe(false)
    expect(prismaMock.importAutomatique.upsert).not.toHaveBeenCalled()
  })

  it("refuse un dossier relatif quand l'import est actif", async () => {
    const res = await sauvegarderImportAutomatique({ ...valide, dossier: "imports" })
    expect(res).toEqual({ ok: false, error: expect.stringContaining("absolu") })
    expect(prismaMock.importAutomatique.upsert).not.toHaveBeenCalled()
  })

  it("refuse un dossier qui n'existe pas sur le serveur", async () => {
    fsMock.stat.mockRejectedValue(new Error("ENOENT"))
    const res = await sauvegarderImportAutomatique(valide)
    expect(res).toEqual({ ok: false, error: expect.stringContaining("introuvable") })
    expect(prismaMock.importAutomatique.upsert).not.toHaveBeenCalled()
  })

  it("refuse un chemin qui est un fichier et non un dossier", async () => {
    fsMock.stat.mockResolvedValue({ isDirectory: () => false })
    const res = await sauvegarderImportAutomatique(valide)
    expect(res).toEqual({ ok: false, error: expect.stringContaining("n'est pas un dossier") })
  })

  it("enregistre une configuration valide et la journalise", async () => {
    const res = await sauvegarderImportAutomatique(valide)
    expect(res).toEqual({ ok: true })
    expect(prismaMock.importAutomatique.upsert).toHaveBeenCalledWith({
      where: { organisationId: "org-1" },
      create: expect.objectContaining({ organisationId: "org-1", actif: true, dossier: "/app/imports", jourSemaine: 1 }),
      update: expect.objectContaining({ actif: true, dossier: "/app/imports", heure: "06:00" }),
    })
    expect(journalMock.journaliser).toHaveBeenCalledWith(
      utilisateur,
      expect.objectContaining({ tableCible: "import_automatique", action: "UPDATE" })
    )
  })

  it("une fréquence quotidienne ne garde pas de jour de semaine", async () => {
    await sauvegarderImportAutomatique({ ...valide, frequence: "QUOTIDIENNE", jourSemaine: 3 })
    expect(prismaMock.importAutomatique.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        update: expect.objectContaining({ frequence: "QUOTIDIENNE", jourSemaine: null }),
      })
    )
  })

  it("une configuration désactivée n'exige ni dossier ni vérification du disque", async () => {
    const res = await sauvegarderImportAutomatique({ ...valide, actif: false, dossier: "" })
    expect(res).toEqual({ ok: true })
    expect(fsMock.stat).not.toHaveBeenCalled()
    expect(prismaMock.importAutomatique.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ update: expect.objectContaining({ actif: false, dossier: null }) })
    )
  })

  it("rejette une entrée malformée", async () => {
    const res = await sauvegarderImportAutomatique({ actif: "oui", frequence: "MENSUELLE" })
    expect(res.ok).toBe(false)
    expect(prismaMock.importAutomatique.upsert).not.toHaveBeenCalled()
  })
})
