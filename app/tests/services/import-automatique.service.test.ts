import { beforeEach, describe, expect, it, vi } from "vitest"

const prismaMock = vi.hoisted(() => ({
  importAutomatique: { findMany: vi.fn(), updateMany: vi.fn(), update: vi.fn() },
}))
vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }))

const fsMock = vi.hoisted(() => ({
  readdir: vi.fn(),
  stat: vi.fn(),
  readFile: vi.fn(),
  mkdir: vi.fn(),
  rename: vi.fn(),
  access: vi.fn(),
}))
vi.mock("node:fs/promises", () => ({ default: fsMock, ...fsMock }))

vi.mock("@/parsers/excel.parser", () => ({
  parseWorkbook: vi.fn(() => [{ sheet: "Terre", typologieCode: "TERRES_CULTIVEES", rows: [{}] }]),
}))

const importerMock = vi.hoisted(() => ({ importerFeuillesExcel: vi.fn() }))
vi.mock("@/services/import-excel.service", () => importerMock)

const csvMock = vi.hoisted(() => ({ importerCsvEvagri: vi.fn() }))
vi.mock("@/services/import-csv.service", () => csvMock)

import {
  choisirFichierImport,
  executerImportsAutomatiques,
  type FichierCandidat,
} from "@/services/import-automatique.service"

// Lundi 7 déc. 2026, 07:00 heure de Montréal : le passage de 06:00 est dû si rien n'a été exécuté.
const maintenant = new Date("2026-12-07T12:00:00Z")
const mtime = new Date("2026-12-06T20:00:00Z")
const signatureAttendue = `base.xlsx|10|${mtime.getTime()}`

function configBase(surcharge: Record<string, unknown> = {}) {
  return {
    id: "cfg-1",
    organisationId: "org-1",
    actif: true,
    dossier: "/app/imports",
    signatureDernierFichier: null,
    ...surcharge,
  }
}

function fichierSur(disque: string) {
  fsMock.readdir.mockResolvedValue(["base.xlsx", "notes.txt"])
  fsMock.stat.mockImplementation(async (chemin: string) => ({
    isFile: () => true,
    size: 10,
    mtime: chemin.endsWith("base.xlsx") ? mtime : new Date(0),
  }))
  fsMock.readFile.mockResolvedValue(Buffer.from(disque))
  fsMock.mkdir.mockResolvedValue(undefined)
  fsMock.rename.mockResolvedValue(undefined)
  fsMock.access.mockRejectedValue(new Error("ENOENT"))
}

beforeEach(() => {
  vi.clearAllMocks()
  prismaMock.importAutomatique.updateMany.mockResolvedValue({ count: 1 })
  prismaMock.importAutomatique.update.mockResolvedValue({})
  importerMock.importerFeuillesExcel.mockResolvedValue({
    importationId: "imp-1",
    totalRows: 1,
    inserted: 1,
    ignored: 0,
    errors: [],
  })
})

describe("choisirFichierImport", () => {
  const f = (nom: string, minutes: number): FichierCandidat => ({
    nom,
    taille: 1,
    modifieLe: new Date(minutes * 60000),
  })

  it("prend le classeur le plus récemment modifié", () => {
    expect(choisirFichierImport([f("ancien.xlsx", 1), f("nouveau.xlsx", 5), f("milieu.xlsx", 3)])?.nom).toBe(
      "nouveau.xlsx"
    )
  })
  it("ignore les fichiers temporaires Excel, les autres formats et accepte l'extension en majuscules", () => {
    expect(choisirFichierImport([f("~$base.xlsx", 9), f("notes.txt", 8), f("BASE.XLSX", 2)])?.nom).toBe("BASE.XLSX")
  })
  it("prend l'export JLR (.csv) quand il est le plus récent", () => {
    expect(choisirFichierImport([f("base.xlsx", 1), f("EVAGRI_20261215.CSV", 5)])?.nom).toBe("EVAGRI_20261215.CSV")
  })
  it("renvoie null quand il n'y a aucun classeur ni export", () => {
    expect(choisirFichierImport([f("notes.txt", 1), f("~$base.xlsx", 2)])).toBeNull()
    expect(choisirFichierImport([])).toBeNull()
  })
})

describe("executerImportsAutomatiques", () => {
  it("ne fait rien sans configuration active", async () => {
    prismaMock.importAutomatique.findMany.mockResolvedValue([])
    expect(await executerImportsAutomatiques(maintenant)).toEqual([])
    expect(importerMock.importerFeuillesExcel).not.toHaveBeenCalled()
  })

  it("ne lit pas le dossier quand aucun dossier n'est défini", async () => {
    prismaMock.importAutomatique.findMany.mockResolvedValue([configBase({ dossier: null })])
    const [res] = await executerImportsAutomatiques(maintenant)
    expect(res.statut).toBe("DOSSIER_NON_DEFINI")
    expect(fsMock.readdir).not.toHaveBeenCalled()
  })

  it("un fichier déjà importé ne réécrit pas le résultat du dernier import", async () => {
    prismaMock.importAutomatique.findMany.mockResolvedValue([configBase({ signatureDernierFichier: signatureAttendue })])
    fichierSur("contenu")
    const [res] = await executerImportsAutomatiques(maintenant)
    expect(res.statut).toBe("DEJA_IMPORTE")
    expect(importerMock.importerFeuillesExcel).not.toHaveBeenCalled()
    // Seule la libération du verrou est écrite.
    expect(prismaMock.importAutomatique.update).toHaveBeenCalledTimes(1)
    expect(prismaMock.importAutomatique.update).toHaveBeenCalledWith({ where: { id: "cfg-1" }, data: { enCours: false } })
  })

  it("n'importe pas deux fois en même temps : le verrou refuse le second déclenchement", async () => {
    prismaMock.importAutomatique.findMany.mockResolvedValue([configBase()])
    prismaMock.importAutomatique.updateMany.mockResolvedValue({ count: 0 })
    const [res] = await executerImportsAutomatiques(maintenant)
    expect(res.statut).toBe("DEJA_EN_COURS")
    expect(importerMock.importerFeuillesExcel).not.toHaveBeenCalled()
  })

  it("sans fichier, ne enregistre rien : le passage sera retenté au cycle suivant", async () => {
    prismaMock.importAutomatique.findMany.mockResolvedValue([configBase()])
    fsMock.readdir.mockResolvedValue([])
    const [res] = await executerImportsAutomatiques(maintenant)
    expect(res.statut).toBe("AUCUN_FICHIER")
    // Seule la libération du verrou est écrite.
    expect(prismaMock.importAutomatique.update).toHaveBeenCalledTimes(1)
    expect(prismaMock.importAutomatique.update).toHaveBeenCalledWith({
      where: { id: "cfg-1" },
      data: { enCours: false },
    })
  })

  it("importe le fichier du dossier en tant qu'import automatique et enregistre le résultat", async () => {
    prismaMock.importAutomatique.findMany.mockResolvedValue([configBase()])
    fichierSur("contenu")
    const [res] = await executerImportsAutomatiques(maintenant)

    expect(res.statut).toBe("IMPORTE")
    expect(res.message).toContain("base.xlsx")
    expect(res.message).toContain("1 transaction(s) insérée(s)")
    expect(importerMock.importerFeuillesExcel).toHaveBeenCalledWith(
      expect.objectContaining({ organisationId: "org-1", origine: "AUTOMATIQUE" })
    )
    expect(prismaMock.importAutomatique.update).toHaveBeenCalledWith({
      where: { id: "cfg-1" },
      data: expect.objectContaining({
        derniereExecution: maintenant,
        derniereExecutionStatut: "IMPORTE",
        signatureDernierFichier: signatureAttendue,
        derniereImportationId: "imp-1",
      }),
    })
  })

  it("ne réimporte pas un fichier identique au dernier importé", async () => {
    prismaMock.importAutomatique.findMany.mockResolvedValue([
      configBase({ signatureDernierFichier: signatureAttendue }),
    ])
    fichierSur("contenu")
    const [res] = await executerImportsAutomatiques(maintenant)
    expect(res.statut).toBe("DEJA_IMPORTE")
    expect(importerMock.importerFeuillesExcel).not.toHaveBeenCalled()
  })

  it("un import en échec garde la signature : le fichier cassé n'est pas réessayé toutes les 15 minutes", async () => {
    prismaMock.importAutomatique.findMany.mockResolvedValue([configBase()])
    fichierSur("contenu")
    importerMock.importerFeuillesExcel.mockRejectedValue(new Error("base indisponible"))
    const [res] = await executerImportsAutomatiques(maintenant)

    expect(res.statut).toBe("ERREUR")
    expect(res.message).toContain("base indisponible")
    expect(prismaMock.importAutomatique.update).toHaveBeenCalledWith({
      where: { id: "cfg-1" },
      data: expect.objectContaining({ derniereExecutionStatut: "ERREUR", signatureDernierFichier: signatureAttendue }),
    })
  })

  it("libère le verrou même quand l'import échoue", async () => {
    prismaMock.importAutomatique.findMany.mockResolvedValue([configBase()])
    fichierSur("contenu")
    importerMock.importerFeuillesExcel.mockRejectedValue(new Error("boom"))
    await executerImportsAutomatiques(maintenant)
    expect(prismaMock.importAutomatique.update).toHaveBeenLastCalledWith({
      where: { id: "cfg-1" },
      data: { enCours: false },
    })
  })

  it("signale un classeur sans feuille reconnue", async () => {
    const parser = await import("@/parsers/excel.parser")
    vi.mocked(parser.parseWorkbook).mockReturnValueOnce([])
    prismaMock.importAutomatique.findMany.mockResolvedValue([configBase()])
    fichierSur("contenu")
    const [res] = await executerImportsAutomatiques(maintenant)
    expect(res.statut).toBe("ERREUR")
    expect(res.message).toContain("Aucune feuille reconnue")
    expect(importerMock.importerFeuillesExcel).not.toHaveBeenCalled()
  })

  it("signale un dossier illisible au lieu de faire tomber le cron", async () => {
    prismaMock.importAutomatique.findMany.mockResolvedValue([configBase()])
    fsMock.readdir.mockRejectedValue(new Error("ENOENT"))
    const [res] = await executerImportsAutomatiques(maintenant)
    expect(res.statut).toBe("ERREUR")
    expect(res.message).toContain("Dossier illisible")
  })
})

describe("archivage après import", () => {
  it("range le fichier importé dans le sous-dossier olds", async () => {
    prismaMock.importAutomatique.findMany.mockResolvedValue([configBase()])
    fichierSur("contenu")
    const res = (await executerImportsAutomatiques(maintenant))[0]
    expect(res.statut).toBe("IMPORTE")
    expect(fsMock.mkdir).toHaveBeenCalledWith("/app/imports/olds", { recursive: true })
    expect(fsMock.rename).toHaveBeenCalledWith("/app/imports/base.xlsx", "/app/imports/olds/base.xlsx")
    expect(res.message).toContain("Fichier rangé")
  })

  it("ne range pas un fichier en erreur : il reste à sa place pour être remplacé", async () => {
    prismaMock.importAutomatique.findMany.mockResolvedValue([configBase()])
    fichierSur("contenu")
    importerMock.importerFeuillesExcel.mockRejectedValueOnce(new Error("boom"))
    const res = (await executerImportsAutomatiques(maintenant))[0]
    expect(res.statut).toBe("ERREUR")
    expect(fsMock.rename).not.toHaveBeenCalled()
  })

  it("horodate le nom quand un fichier de même nom existe déjà dans olds", async () => {
    prismaMock.importAutomatique.findMany.mockResolvedValue([configBase()])
    fichierSur("contenu")
    fsMock.access.mockResolvedValue(undefined)
    const res = (await executerImportsAutomatiques(maintenant))[0]
    expect(res.statut).toBe("IMPORTE")
    const cible = fsMock.rename.mock.calls[0][1] as string
    expect(cible).toMatch(/^\/app\/imports\/olds\/base-\d+\.xlsx$/)
  })
})
