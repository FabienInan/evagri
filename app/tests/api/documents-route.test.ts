import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const gardeMock = vi.hoisted(() => ({ gardeApi: vi.fn() }))
vi.mock("@/lib/api-guard", () => gardeMock)

const sessionMock = vi.hoisted(() => ({ getCurrentUser: vi.fn() }))
vi.mock("@/lib/session", () => sessionMock)

const repoMock = vi.hoisted(() => ({ findDocumentPourLecture: vi.fn() }))
vi.mock("@/repositories/fiche.repository", () => repoMock)

import { GET, cheminDansUploads } from "@/app/api/documents/[id]/route"

const PDF = Buffer.from("%PDF-1.4 contenu de test")
const CHEMIN = "uploads/actes/org-1/tx-1/30420525.pdf"

let racine: string
const appel = (id: string) => GET(new Request(`http://localhost/api/documents/${id}`), { params: Promise.resolve({ id }) })

beforeEach(async () => {
  racine = await mkdtemp(path.join(tmpdir(), "evagri-docs-"))
  await mkdir(path.join(racine, "uploads/actes/org-1/tx-1"), { recursive: true })
  await writeFile(path.join(racine, CHEMIN), PDF)
  vi.spyOn(process, "cwd").mockReturnValue(racine)
  gardeMock.gardeApi.mockResolvedValue(null)
  sessionMock.getCurrentUser.mockResolvedValue({ id: "u-1", organisationId: "org-1" })
  repoMock.findDocumentPourLecture.mockResolvedValue({ nomFichier: "30420525.pdf", cheminStockage: CHEMIN })
})

afterEach(async () => {
  vi.restoreAllMocks()
  vi.clearAllMocks()
  await rm(racine, { recursive: true, force: true })
})

describe("GET /api/documents/[id]", () => {
  it("renvoie la réponse de la garde sans rien lire quand la session est refusée", async () => {
    gardeMock.gardeApi.mockResolvedValue(new Response("refusé", { status: 401 }))
    const res = await appel("doc-1")
    expect(res.status).toBe(401)
    expect(repoMock.findDocumentPourLecture).not.toHaveBeenCalled()
  })

  it("cherche le document dans l'organisation de l'utilisateur", async () => {
    await appel("doc-1")
    expect(repoMock.findDocumentPourLecture).toHaveBeenCalledWith("org-1", "doc-1")
  })

  it("répond 404 quand le document n'appartient pas à l'organisation", async () => {
    repoMock.findDocumentPourLecture.mockResolvedValue(null)
    const res = await appel("doc-autre-org")
    expect(res.status).toBe(404)
  })

  it("refuse un chemin stocké qui sort de uploads/", async () => {
    repoMock.findDocumentPourLecture.mockResolvedValue({ nomFichier: "x.pdf", cheminStockage: "../../etc/passwd" })
    const res = await appel("doc-1")
    expect(res.status).toBe(404)
  })

  it("répond 404 quand le fichier n'est plus sur le serveur", async () => {
    repoMock.findDocumentPourLecture.mockResolvedValue({
      nomFichier: "absent.pdf",
      cheminStockage: "uploads/actes/org-1/tx-1/absent.pdf",
    })
    const res = await appel("doc-1")
    expect(res.status).toBe(404)
  })

  it("renvoie le PDF en affichage intégré, sans cache", async () => {
    const res = await appel("doc-1")
    expect(res.status).toBe(200)
    expect(res.headers.get("Content-Type")).toBe("application/pdf")
    expect(res.headers.get("Content-Disposition")).toContain("inline")
    expect(res.headers.get("Cache-Control")).toBe("private, no-store")
    expect(Buffer.from(await res.arrayBuffer()).equals(PDF)).toBe(true)
  })
})

describe("cheminDansUploads", () => {
  it("accepte un chemin sous uploads/", () => {
    expect(cheminDansUploads("uploads/actes/a/b/f.pdf", "/app")).toBe("/app/uploads/actes/a/b/f.pdf")
  })
  it("refuse la remontée de dossier et les chemins hors uploads/", () => {
    expect(cheminDansUploads("uploads/../secret.pdf", "/app")).toBeNull()
    expect(cheminDansUploads("/etc/passwd", "/app")).toBeNull()
    expect(cheminDansUploads("uploads-autre/f.pdf", "/app")).toBeNull()
  })
})
