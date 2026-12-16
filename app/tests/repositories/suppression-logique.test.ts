import { describe, it, expect, beforeAll, afterAll } from "vitest"
import { prisma } from "@/lib/prisma"
import type { JournalBase } from "@/repositories/audit.repository"
import {
  deletePanier,
  findDossierById,
  listDossiers,
  listElementsSupprimes,
  listPaniersByDossier,
  restaurerDossier,
  restaurerPanier,
  supprimerDossier,
} from "@/repositories/dossier.repository"

const JOURNAL: JournalBase = { tableCible: "panier", action: "TEST", diff: {} }
let orgId = ""
let dossierId = ""
let panierSeulId = ""
let panierCascadeId = ""

beforeAll(async () => {
  const org = await prisma.organisation.create({ data: { nom: "Test suppression logique" } })
  orgId = org.id
  const dossier = await prisma.dossier.create({ data: { organisationId: orgId, numeroDossier: "26-SL-001" } })
  dossierId = dossier.id
  // Un panier supprimé séparément avant la suppression du dossier : il ne doit pas revenir avec le dossier.
  const seul = await prisma.panier.create({ data: { organisationId: orgId, dossierId, nom: "Panier supprimé seul" } })
  panierSeulId = seul.id
  const cascade = await prisma.panier.create({ data: { organisationId: orgId, dossierId, nom: "Panier du dossier" } })
  panierCascadeId = cascade.id
  await deletePanier(orgId, panierSeulId, JOURNAL)
})

afterAll(async () => {
  await prisma.journalAudit.deleteMany({ where: { organisationId: orgId } })
  await prisma.panierTransaction.deleteMany({ where: { panier: { organisationId: orgId } } })
  await prisma.panier.deleteMany({ where: { organisationId: orgId } })
  await prisma.dossier.deleteMany({ where: { organisationId: orgId } })
  await prisma.organisation.deleteMany({ where: { id: orgId } })
  await prisma.$disconnect()
})

describe("suppression logique des paniers", () => {
  it("un panier supprimé disparaît de la liste du dossier mais reste en base", async () => {
    const visibles = await listPaniersByDossier(orgId, dossierId)
    expect(visibles.map((p) => p.id)).toEqual([panierCascadeId])
    const brut = await prisma.panier.findUnique({ where: { id: panierSeulId } })
    expect(brut?.actif).toBe(false)
    expect(brut?.dateSuppression).not.toBeNull()
  })

  it("un panier déjà supprimé ne peut pas être supprimé une seconde fois", async () => {
    expect(await deletePanier(orgId, panierSeulId, JOURNAL)).toBe(false)
  })

  it("restaurerPanier remet le panier dans la liste", async () => {
    expect(await restaurerPanier(orgId, panierSeulId, JOURNAL)).toBe("ok")
    const visibles = await listPaniersByDossier(orgId, dossierId)
    expect(visibles.map((p) => p.id).sort()).toEqual([panierCascadeId, panierSeulId].sort())
    await deletePanier(orgId, panierSeulId, JOURNAL)
  })
})

describe("suppression et restauration d'un dossier avec ses paniers", () => {
  it("supprimerDossier retire le dossier et ses paniers actifs des listes", async () => {
    expect(await supprimerDossier(orgId, dossierId, JOURNAL)).toBe(true)
    expect((await listDossiers(orgId)).map((d) => d.id)).not.toContain(dossierId)
    expect(await findDossierById(orgId, dossierId)).toBeNull()
    const cascade = await prisma.panier.findUnique({ where: { id: panierCascadeId } })
    expect(cascade?.actif).toBe(false)
  })

  it("un dossier déjà supprimé ne peut pas être supprimé une seconde fois", async () => {
    expect(await supprimerDossier(orgId, dossierId, JOURNAL)).toBe(false)
  })

  it("un panier de dossier supprimé n'est pas restaurable seul", async () => {
    expect(await restaurerPanier(orgId, panierCascadeId, JOURNAL)).toBe("dossier-supprime")
    const brut = await prisma.panier.findUnique({ where: { id: panierCascadeId } })
    expect(brut?.actif).toBe(false)
  })

  it("les éléments supprimés listent le dossier, et non ses paniers pris à part", async () => {
    const { dossiers, paniers } = await listElementsSupprimes(orgId)
    expect(dossiers.map((d) => d.id)).toEqual([dossierId])
    // Le panier supprimé seul appartient à un dossier supprimé : il revient avec le dossier, pas à part.
    expect(paniers).toEqual([])
  })

  it("restaurerDossier restaure le dossier et ses paniers supprimés avec lui, pas le panier supprimé seul", async () => {
    expect(await restaurerDossier(orgId, dossierId, JOURNAL)).toBe(true)
    expect(await findDossierById(orgId, dossierId)).not.toBeNull()
    const visibles = await listPaniersByDossier(orgId, dossierId)
    expect(visibles.map((p) => p.id)).toEqual([panierCascadeId])
    const seul = await prisma.panier.findUnique({ where: { id: panierSeulId } })
    expect(seul?.actif).toBe(false)
    const cascade = await prisma.panier.findUnique({ where: { id: panierCascadeId } })
    expect(cascade?.actif).toBe(true)
    expect(cascade?.dateSuppression).toBeNull()
  })

  it("restaurerDossier refuse un dossier qui n'est pas supprimé", async () => {
    expect(await restaurerDossier(orgId, dossierId, JOURNAL)).toBe(false)
  })

  it("restaurerPanier fonctionne une fois le dossier restauré", async () => {
    expect(await restaurerPanier(orgId, panierSeulId, JOURNAL)).toBe("ok")
    const visibles = await listPaniersByDossier(orgId, dossierId)
    expect(visibles.map((p) => p.id).sort()).toEqual([panierCascadeId, panierSeulId].sort())
  })

  it("le compteur de paniers ignore les paniers supprimés", async () => {
    await deletePanier(orgId, panierSeulId, JOURNAL)
    const dossier = await findDossierById(orgId, dossierId)
    expect(dossier?._count.paniers).toBe(1)
  })
})
