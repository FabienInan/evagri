import { describe, it, expect, beforeAll, afterAll } from "vitest"
import { prisma } from "@/lib/prisma"
import { importerCsvEvagri } from "@/services/import-csv.service"

const ENTETES = [
  "NUMERO_TRX", "NO_ID_UEF", "DATE_TRX", "MONTANT_TRX", "TYPE_TRX", "IND_AGRICOLE", "CAT_BAT_CODE",
  "ADR_PROP", "VILLE", "NUM_LOT", "SUPERF_LOT", "LISTE_PROPRIO", "VENDEURS_LIST",
]

function fichier(lignes: string[][]): Uint8Array {
  const texte = [ENTETES.join(","), ...lignes.map((l) => l.join(","))].join("\n")
  return new TextEncoder().encode(texte)
}

const ligne = (numero: string, lot: string, superf = "20000") =>
  [numero, "1", "2026-05-01", "500000", "VENTE", "OUI", "8A", "1 rang", "ADSTOCK", lot, superf, "ACHETEUR A", "VENDEUR A"]

let orgId = ""
const CODES = ["numero_inscription", "lots_cadastraux", "prix_vente", "date_vente", "superficie_totale_hectare"]

beforeAll(async () => {
  const org = await prisma.organisation.create({ data: { nom: "Test import CSV" } })
  orgId = org.id
  await prisma.champ.createMany({
    data: CODES.map((codeMachine, i) => ({
      organisationId: orgId,
      codeMachine,
      nomAffichage: codeMachine,
      typeDonnees: codeMachine === "lots_cadastraux" ? "TEXTE_MULTIPLE" : codeMachine === "date_vente" ? "DATE" : codeMachine === "numero_inscription" ? "TEXTE" : "DECIMAL",
      nature: "IMPORTE",
      unite: "N/A",
      ordreAffichage: i,
      applicableATypes: [],
      estObligatoire: false,
      estLectureSeule: false,
    })),
  })
})

afterAll(async () => {
  await prisma.valeurChamp.deleteMany({ where: { transaction: { organisationId: orgId } } })
  await prisma.transaction.deleteMany({ where: { organisationId: orgId } })
  await prisma.importation.deleteMany({ where: { organisationId: orgId } })
  await prisma.champ.deleteMany({ where: { organisationId: orgId } })
  await prisma.journalAudit.deleteMany({ where: { organisationId: orgId } })
  await prisma.organisation.deleteMany({ where: { id: orgId } })
  await prisma.$disconnect()
})

describe("importerCsvEvagri", () => {
  it("crée les transactions inconnues, avec leurs lots", async () => {
    const r = await importerCsvEvagri({
      organisationId: orgId,
      octets: fichier([ligne("9001", "L1"), ligne("9001", "L2"), ligne("9002", "L3")]),
    })
    expect(r.creees).toBe(2)
    expect(r.errors).toEqual([])
    expect(r.champsAbsents).toContain("vendeur")
    const statuts = await prisma.transaction.findMany({ where: { organisationId: orgId }, select: { statut: true } })
    expect(statuts.every((t) => t.statut === "NON_ANALYSEE")).toBe(true)
    const lots = await prisma.valeurChamp.findFirst({
      where: { champ: { organisationId: orgId, codeMachine: "lots_cadastraux" }, transaction: { valeurs: { some: { champ: { codeMachine: "numero_inscription" }, valeurTexte: "9001" } } } },
    })
    expect(lots?.valeurTexteMultiple).toEqual(["L1", "L2"])
  })

  it("ignore un numéro déjà en base, même avec un lot qui n'y est pas", async () => {
    const r = await importerCsvEvagri({
      organisationId: orgId,
      octets: fichier([ligne("9001", "L1"), ligne("9001", "L2"), ligne("9001", "L4"), ligne("9002", "L3")]),
    })
    expect(r.creees).toBe(0)
    expect(r.ignorees).toBe(2)
    expect(await prisma.transaction.count({ where: { organisationId: orgId } })).toBe(2)
    const lots = await prisma.valeurChamp.findFirst({
      where: { champ: { organisationId: orgId, codeMachine: "lots_cadastraux" }, transaction: { valeurs: { some: { champ: { codeMachine: "numero_inscription" }, valeurTexte: "9001" } } } },
    })
    expect(lots?.valeurTexteMultiple).toEqual(["L1", "L2"])
  })

  it("somme les lignes d'un même numéro dans le fichier en une seule transaction", async () => {
    const r = await importerCsvEvagri({
      organisationId: orgId,
      octets: fichier([ligne("9100", "M1", "10000"), ligne("9100", "M2", "30000")]),
    })
    expect(r.creees).toBe(1)
    const sup = await prisma.valeurChamp.findFirst({
      where: { champ: { organisationId: orgId, codeMachine: "superficie_totale_hectare" }, transaction: { valeurs: { some: { champ: { codeMachine: "numero_inscription" }, valeurTexte: "9100" } } } },
    })
    expect(Number(sup?.valeurNombre)).toBeCloseTo(4)
    const lots = await prisma.valeurChamp.findFirst({
      where: { champ: { organisationId: orgId, codeMachine: "lots_cadastraux" }, transaction: { valeurs: { some: { champ: { codeMachine: "numero_inscription" }, valeurTexte: "9100" } } } },
    })
    expect(lots?.valeurTexteMultiple).toEqual(["M1", "M2"])
  })
})
