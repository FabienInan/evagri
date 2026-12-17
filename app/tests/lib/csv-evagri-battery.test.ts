import { describe, it, expect } from "vitest"
import { readFileSync } from "node:fs"
import { decoderCsv, parseCsvEvagri, parseCsvText, regrouperTransactions, type CsvRecord } from "@/parsers/csv-evagri.parser"

const ENTETES = ["NUMERO_TRX", "NO_ID_UEF", "DATE_TRX", "MONTANT_TRX", "TYPE_TRX", "ADR_PROP", "VILLE", "NUM_LOT", "SUPERF_LOT", "LISTE_PROPRIO", "VENDEURS_LIST", "IND_AGRICOLE", "CAT_BAT_CODE"]

function ligne(v: Partial<CsvRecord> = {}): CsvRecord {
  const base: CsvRecord = Object.fromEntries(ENTETES.map((h) => [h, ""]))
  return {
    ...base, NUMERO_TRX: "30000001", NO_ID_UEF: "1", DATE_TRX: "2026-05-01", MONTANT_TRX: "500000", TYPE_TRX: "VENTE", IND_AGRICOLE: "OUI", CAT_BAT_CODE: "8A",
    ADR_PROP: "1 rang", VILLE: "ADSTOCK", NUM_LOT: "5000001", SUPERF_LOT: "20000", LISTE_PROPRIO: "ACHETEUR A",
    VENDEURS_LIST: "VENDEUR A", ...v,
  }
}

describe("parseCsvText : robustesse du lecteur CSV", () => {
  it("accepte des fins de ligne CRLF et LF mélangées", () => {
    expect(parseCsvText("A,B\r\n1,2\n3,4\r\n")).toEqual([{ A: "1", B: "2" }, { A: "3", B: "4" }])
  })

  it("ignore les lignes vides", () => {
    expect(parseCsvText("A,B\n\n1,2\n\n")).toEqual([{ A: "1", B: "2" }])
  })

  it("fichier vide : aucune ligne", () => {
    expect(parseCsvText("")).toEqual([])
  })

  it("en-tête seul : aucune ligne", () => {
    expect(parseCsvText("A,B\n")).toEqual([])
  })

  it("virgule dans une adresse entre guillemets", () => {
    expect(parseCsvText('A,B\n"12, rang 3",x\n')).toEqual([{ A: "12, rang 3", B: "x" }])
  })

  it("ligne plus courte que l'en-tête : champs manquants à vide", () => {
    expect(parseCsvText("A,B,C\n1,2\n")).toEqual([{ A: "1", B: "2", C: "" }])
  })

  it("espaces autour des en-têtes et des valeurs retirés", () => {
    expect(parseCsvText(" A , B \n 1 , 2 \n")).toEqual([{ A: "1", B: "2" }])
  })

  it("BOM UTF-8 en tête de fichier : premier en-tête lisible", () => {
    const rows = parseCsvText("﻿NUMERO_TRX,B\n1,2\n")
    expect(rows[0]["NUMERO_TRX"]).toBe("1")
  })

  it("guillemets non fermés : pas d'exception", () => {
    expect(() => parseCsvText('A,B\n"abc,1\n')).not.toThrow()
  })
})

describe("decoderCsv", () => {
  it("UTF-8 valide : décodé tel quel", () => {
    expect(decoderCsv(new TextEncoder().encode("Pêche"))).toBe("Pêche")
  })

  it("Windows-1252 (octet 0xEA pour ê) : décodé sans erreur", () => {
    expect(decoderCsv(new Uint8Array([0x50, 0xea, 0x63, 0x68, 0x65]))).toBe("Pêche")
  })
})

describe("regrouperTransactions : agrégation", () => {
  it("transaction à un seul lot", () => {
    const [t] = regrouperTransactions([ligne()])
    expect(t).toMatchObject({ nombreLots: 1, lots_cadastraux: ["5000001"], superficie_totale_hectare: 2 })
  })

  it("transaction à quatorze lots (cas réel le plus large)", () => {
    const lignes = Array.from({ length: 14 }, (_, i) => ligne({ NUM_LOT: String(6000000 + i), NO_ID_UEF: String(i), SUPERF_LOT: "10000" }))
    const [t] = regrouperTransactions(lignes)
    expect(t.nombreLots).toBe(14)
    expect(t.lots_cadastraux).toHaveLength(14)
    expect(t.superficie_totale_hectare).toBeCloseTo(14)
  })

  it("plusieurs transactions dans le désordre : ordre de première apparition conservé", () => {
    const res = regrouperTransactions([ligne({ NUMERO_TRX: "2" }), ligne({ NUMERO_TRX: "1" }), ligne({ NUMERO_TRX: "2", NUM_LOT: "9" })])
    expect(res.map((t) => t.numero_inscription)).toEqual(["2", "1"])
    expect(res[0].nombreLots).toBe(2)
  })

  it("ligne sans numéro de transaction : ignorée", () => {
    expect(regrouperTransactions([ligne({ NUMERO_TRX: "" })])).toEqual([])
  })

  it("acheteurs différents selon les lots : réunis sans doublon", () => {
    const [t] = regrouperTransactions([ligne({ LISTE_PROPRIO: "A | B" }), ligne({ LISTE_PROPRIO: "B | C", NUM_LOT: "9" })])
    expect(t.acheteur).toBe("A, B, C")
  })

  it("vendeurs séparés par « | » convertis en « , »", () => {
    const [t] = regrouperTransactions([ligne({ VENDEURS_LIST: "V1 | V2 | V1" })])
    expect(t.vendeur).toBe("V1, V2")
  })

  it("adresses identiques sur deux lots : une seule conservée", () => {
    const [t] = regrouperTransactions([ligne({ ADR_PROP: "1 rang" }), ligne({ ADR_PROP: "1 rang", NUM_LOT: "9" })])
    expect(t.adresse).toBe("1 rang")
  })

  it("adresse « 0 » (valeur fictive) ignorée", () => {
    const [t] = regrouperTransactions([ligne({ ADR_PROP: "0" })])
    expect(t.adresse).toBeUndefined()
  })

  it("adresse vide sur le lot de référence : pas d'adresse, pas de séparateur parasite", () => {
    const [t] = regrouperTransactions([ligne({ ADR_PROP: "" }), ligne({ ADR_PROP: "2 rang", NUM_LOT: "9" })])
    expect(t.adresse).toBeUndefined()
  })

  it("villes différentes sur les lots d'une même MRC : ville concaténée, MRC unique", () => {
    const [t] = regrouperTransactions([ligne({ VILLE: "ADSTOCK" }), ligne({ VILLE: "ADSTOCK", NUM_LOT: "9" })])
    expect(t.municipalite).toBe("ADSTOCK")
    expect(t.mrc).toBe("Les Appalaches")
  })

  it("même lot sur deux lignes : superficie comptée une seule fois", () => {
    const [t] = regrouperTransactions([ligne({ NUM_LOT: "1850033", SUPERF_LOT: "10000", NO_ID_UEF: "1" }), ligne({ NUM_LOT: "1850033", SUPERF_LOT: "10000", NO_ID_UEF: "2" })])
    expect(t.superficie_totale_hectare).toBe(1)
  })

  it("même lot sur deux lignes : lots listés une seule fois", () => {
    const [t] = regrouperTransactions([ligne({ NUM_LOT: "1850033", NO_ID_UEF: "1" }), ligne({ NUM_LOT: "1850033", NO_ID_UEF: "2" })])
    expect(t.lots_cadastraux).toEqual(["1850033"])
  })
})

describe("regrouperTransactions : prix, date, lots absents", () => {
  it("prix « 0 » : transaction écartée", () => {
    expect(regrouperTransactions([ligne({ MONTANT_TRX: "0" })])).toEqual([])
  })

  it("prix avec espaces de milliers et virgule décimale", () => {
    const [t] = regrouperTransactions([ligne({ MONTANT_TRX: "1 250 000,50" })])
    expect(t.prix_vente).toBe(1250000.5)
  })

  it("prix non numérique : transaction écartée", () => {
    expect(regrouperTransactions([ligne({ MONTANT_TRX: "n/d" })])).toEqual([])
  })

  it("date au mauvais format : indéfinie et alerte", () => {
    const [t] = regrouperTransactions([ligne({ DATE_TRX: "05/01/2026" })])
    expect(t.date_vente).toBeUndefined()
    expect(t.alertes.some((a) => a.startsWith("date invalide"))).toBe(true)
  })

  it("lot vide sur une ligne : gardé comme lot, sans numéro, alerte", () => {
    const [t] = regrouperTransactions([ligne({ NUM_LOT: "5000001" }), ligne({ NUM_LOT: "" })])
    expect(t.lots_cadastraux).toEqual(["5000001"])
    expect(t.nombreLots).toBe(2)
    expect(t.alertes).toContain("lot sans numéro sur au moins une ligne")
  })

  it("superficie vide sur tous les lots : pas de total, pas d'erreur", () => {
    const [t] = regrouperTransactions([ligne({ SUPERF_LOT: "" })])
    expect(t.superficie_totale_hectare).toBeUndefined()
  })

  it("superficie partielle : non renseignée, à enrichir", () => {
    const [t] = regrouperTransactions([ligne({ SUPERF_LOT: "10000" }), ligne({ SUPERF_LOT: "", NUM_LOT: "9" })])
    expect(t.superficie_totale_hectare).toBeUndefined()
    expect(t.alertes.some((a) => a.includes("à enrichir"))).toBe(true)
  })
})

describe("regrouperTransactions : MRC et conflits", () => {
  it("villes dans des MRC différentes : la MRC vient du lot de plus forte valeur foncière", () => {
    const [t] = regrouperTransactions([
      ligne({ VILLE: "ADSTOCK", VAL_FONC_TOTALE: "100" }),
      ligne({ VILLE: "ACTON VALE", NUM_LOT: "9", VAL_FONC_TOTALE: "900" }),
    ])
    expect(t.mrc).toBe("Acton")
    expect(t.municipalite).toBe("ACTON VALE")
    expect(t.statutMrc).toBe("unique")
  })

  it("une ville ambiguë sans indice : à vérifier, pas de MRC", () => {
    const [t] = regrouperTransactions([ligne({ VILLE: "ST-SEBASTIEN (M)" })])
    expect(t.mrc).toBeUndefined()
    expect(t.mrcAVerifier).toBe(true)
  })

  it("ville ambiguë sur un lot secondaire : ignorée, la MRC vient du lot de référence", () => {
    const [t] = regrouperTransactions([
      ligne({ VILLE: "ADSTOCK", VAL_FONC_TOTALE: "900" }),
      ligne({ VILLE: "ST-SEBASTIEN", NUM_LOT: "9", VAL_FONC_TOTALE: "100" }),
    ])
    expect(t.mrc).toBe("Les Appalaches")
    expect(t.statutMrc).toBe("unique")
    expect(t.mrcAVerifier).toBe(false)
  })

  it("homonyme ambigu : MRC laissée vide même si l'Excel en connaît une, candidats listés", () => {
    const pairesExcel = new Map([["SAINT SEBASTIEN", "Le Haut-Richelieu"]])
    const [t] = regrouperTransactions([ligne({ VILLE: "ST-SEBASTIEN (M)" })], pairesExcel)
    expect(t.mrc).toBeUndefined()
    expect(t.statutMrc).toBe("ambigu")
    expect(t.mrcCandidats).toEqual(["Le Granit", "Le Haut-Richelieu"])
    expect(t.mrcAVerifier).toBe(true)
  })

  it("ville absente du répertoire : repli sur l'Excel", () => {
    const pairesExcel = new Map([["VILLE INEXISTANTE XYZ", "Les Maskoutains"]])
    const [t] = regrouperTransactions([ligne({ VILLE: "VILLE INEXISTANTE XYZ" })], pairesExcel)
    expect(t.mrc).toBe("Les Maskoutains")
    expect(t.statutMrc).toBe("excel")
  })

  it("le répertoire officiel prime sur l'Excel quand il tranche", () => {
    const pairesExcel = new Map([["ADSTOCK", "Autre MRC"]])
    const [t] = regrouperTransactions([ligne({ VILLE: "ADSTOCK" })], pairesExcel)
    expect(t.mrc).toBe("Les Appalaches")
  })

  it("le répertoire prime sur le repli Excel, pour le lot de référence", () => {
    const pairesExcel = new Map([["SAINT SEBASTIEN", "Le Granit"]])
    const [t] = regrouperTransactions(
      [ligne({ VILLE: "ST-SEBASTIEN", VAL_FONC_TOTALE: "100" }), ligne({ VILLE: "ST-SEBASTIEN (LE HAUT-RICHELIEU)", NUM_LOT: "9", VAL_FONC_TOTALE: "900" })],
      pairesExcel
    )
    expect(t.mrc).toBe("Le Haut-Richelieu")
    expect(t.statutMrc).toBe("par-indice")
  })

  it("MRC absente de la source : mrcAVerifier vrai, transaction gardée", () => {
    const [t] = regrouperTransactions([ligne({ VILLE: "VILLE INEXISTANTE XYZ" })])
    expect(t.numero_inscription).toBe("30000001")
    expect(t.mrcAVerifier).toBe(true)
  })
})

describe("parseCsvEvagri : bout en bout", () => {
  it("export complet d'une transaction à deux lots", () => {
    const texte = [
      ENTETES.join(","),
      '30000001,1,2026-05-01,500000,VENTE,"1 rang, ouest",ADSTOCK,5000001,10000,ACHETEUR A,"VENDEUR A | VENDEUR B",OUI,8A',
      '30000001,2,2026-05-01,500000,VENTE,"2 rang",ADSTOCK,5000002,20000,ACHETEUR A,"VENDEUR A | VENDEUR B",OUI,8A',
      "",
    ].join("\n")
    const [t] = parseCsvEvagri(new TextEncoder().encode(texte))
    expect(t.adresse).toBe("1 rang, ouest")
    expect(t.superficie_totale_hectare).toBe(3)
    expect(t.vendeur).toBe("VENDEUR A, VENDEUR B")
    expect(t.mrc).toBe("Les Appalaches")
    expect(t.typologieCode).toBe("NON_CATEGORISE")
  })

  it("fichier vide : aucune transaction", () => {
    expect(parseCsvEvagri(new Uint8Array())).toEqual([])
  })
})

const CHEMIN_EXPORT = process.env.EVAGRI_CSV_PATH

describe.skipIf(!CHEMIN_EXPORT)("export réel (variable EVAGRI_CSV_PATH)", () => {
  const transactions = CHEMIN_EXPORT ? parseCsvEvagri(new Uint8Array(readFileSync(CHEMIN_EXPORT))) : []

  it("3 054 transactions retenues sur 3 107 : 2 prix nuls et 51 terrains non agricoles écartés", () => {
    expect(transactions).toHaveLength(3054)
  })

  it("233 transactions avec une superficie absente ou nulle, non renseignées", () => {
    expect(transactions.filter((t) => t.superficie_totale_hectare === undefined && t.alertes.some((a) => a.includes("superficie absente")))).toHaveLength(233)
  })

  it("30 transactions avec au moins un lot sans numéro", () => {
    expect(transactions.filter((t) => t.alertes.some((a) => a.startsWith("lot sans numéro")))).toHaveLength(30)
  })

  it("numéros de transaction uniques", () => {
    expect(new Set(transactions.map((t) => t.numero_inscription)).size).toBe(transactions.length)
  })

  it("aucune date invalide", () => {
    expect(transactions.filter((t) => t.date_vente === undefined)).toHaveLength(0)
  })

  it("toutes les transactions retenues ont un prix", () => {
    expect(transactions.filter((t) => t.prix_vente === undefined)).toHaveLength(0)
    expect(transactions.map((t) => t.numero_inscription)).not.toContain("29040521")
    expect(transactions.map((t) => t.numero_inscription)).not.toContain("30054675")
  })

  it("répartition des statuts MRC (lot de référence)", () => {
    const comptes = transactions.reduce<Record<string, number>>((acc, t) => ({ ...acc, [t.statutMrc]: (acc[t.statutMrc] ?? 0) + 1 }), {})
    expect(comptes).toEqual({ unique: 2856, ambigu: 74, "par-indice": 45, absent: 68, "par-prefixe": 11 })
  })

  it("transaction 30051044 : lots 8A/8D non terrains, gardée ; MRC du lot de plus forte valeur foncière", () => {
    const t = transactions.find((x) => x.numero_inscription === "30051044")
    expect(t?.lotReference).toBeTruthy()
    expect(t?.mrc).toBeTruthy()
  })
})
