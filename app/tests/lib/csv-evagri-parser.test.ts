import { describe, it, expect } from "vitest"
import { parseCsvText, regrouperTransactions, parseCsvEvagri, type CsvRecord } from "@/parsers/csv-evagri.parser"

const ENTETES = ["NUMERO_TRX", "NO_ID_UEF", "DATE_TRX", "MONTANT_TRX", "TYPE_TRX", "IND_AGRICOLE", "ADR_PROP", "VILLE", "NUM_LOT", "SUPERF_LOT", "LISTE_PROPRIO", "VENDEURS_LIST", "CAT_BAT_CODE"]

function ligne(v: Partial<CsvRecord>): CsvRecord {
  const base: CsvRecord = Object.fromEntries(ENTETES.map((h) => [h, ""]))
  return { ...base, NUMERO_TRX: "30000001", NO_ID_UEF: "1", DATE_TRX: "2026-05-01", MONTANT_TRX: "500000", TYPE_TRX: "VENTE", IND_AGRICOLE: "OUI", CAT_BAT_CODE: "8A",
    ADR_PROP: "1 rang", VILLE: "ADSTOCK", NUM_LOT: "5000001", SUPERF_LOT: "20000", LISTE_PROPRIO: "ACHETEUR A", VENDEURS_LIST: "VENDEUR A | VENDEUR B", ...v }
}

describe("parseCsvText", () => {
  it("lit les guillemets, les virgules dans les champs et les retours de ligne", () => {
    const rows = parseCsvText('"A","B"\r\n"x, y","multi\nligne"\r\n"", "z"\r\n')
    expect(rows).toEqual([
      { A: "x, y", B: "multi\nligne" },
      { A: "", B: "z" },
    ])
  })

  it("garde les guillemets doublés", () => {
    expect(parseCsvText('"A"\n"il dit ""oui"""\n')).toEqual([{ A: 'il dit "oui"' }])
  })
})

describe("regrouperTransactions", () => {
  it("regroupe les lignes d'un même NUMERO_TRX en une transaction, avec lots listés et prix unique", () => {
    const [t] = regrouperTransactions([
      ligne({ NUM_LOT: "5000001", SUPERF_LOT: "20000", NO_ID_UEF: "1" }),
      ligne({ NUM_LOT: "5000002", SUPERF_LOT: "30000", NO_ID_UEF: "2", ADR_PROP: "2 rang" }),
    ])
    expect(t.numero_inscription).toBe("30000001")
    expect(t.nombreLots).toBe(2)
    expect(t.lots_cadastraux).toEqual(["5000001", "5000002"])
    expect(t.prix_vente).toBe(500000)
    expect(t.superficie_totale_hectare).toBe(5)
    // Sans valeur foncière, le lot de référence est le premier : son adresse seule est retenue.
    expect(t.adresse).toBe("1 rang")
    expect(t.vendeur).toBe("VENDEUR A, VENDEUR B")
    expect(t.date_vente).toBe("2026-05-01")
    expect(t.typologieCode).toBe("NON_CATEGORISE")
  })

  it("sépare deux transactions de numéros différents", () => {
    const res = regrouperTransactions([ligne({ NUMERO_TRX: "1" }), ligne({ NUMERO_TRX: "2", NUM_LOT: "9" })])
    expect(res.map((t) => t.numero_inscription)).toEqual(["1", "2"])
  })

  it("rattache la MRC du répertoire officiel et ne signale rien si la ville est unique", () => {
    const [t] = regrouperTransactions([ligne({ VILLE: "ADSTOCK" })])
    expect(t.mrc).toBe("Les Appalaches")
    expect(t.statutMrc).toBe("unique")
    expect(t.mrcAVerifier).toBe(false)
  })

  it("signale une ville absente du répertoire et garde la transaction", () => {
    const [t] = regrouperTransactions([ligne({ VILLE: "VILLE INEXISTANTE XYZ" })])
    expect(t.mrc).toBeUndefined()
    expect(t.mrcAVerifier).toBe(true)
    expect(t.alertes.some((a) => a.includes("MRC non trouvée"))).toBe(true)
  })

  it("utilise l'Excel existant quand le répertoire ne tranche pas", () => {
    const pairesExcel = new Map([["VILLE INEXISTANTE XYZ", "Les Maskoutains"]])
    const [t] = regrouperTransactions([ligne({ VILLE: "VILLE INEXISTANTE XYZ" })], pairesExcel)
    expect(t.mrc).toBe("Les Maskoutains")
    expect(t.statutMrc).toBe("excel")
    expect(t.mrcAVerifier).toBe(true)
  })

  it("prend la MRC et la ville du lot de plus forte valeur foncière totale", () => {
    const [t] = regrouperTransactions([
      ligne({ VILLE: "ADSTOCK", NUM_LOT: "5000001", VAL_FONC_TOTALE: "100000" }),
      ligne({ VILLE: "ACTON VALE", NUM_LOT: "5000002", VAL_FONC_TOTALE: "900000", ADR_PROP: "9 rang" }),
    ])
    expect(t.municipalite).toBe("ACTON VALE")
    expect(t.adresse).toBe("9 rang")
    expect(t.lotReference).toBe("5000002")
    expect(t.statutMrc).toBe("unique")
    expect(t.mrc).toBe("Acton")
  })

  it("écarte les transactions au prix nul ou absent", () => {
    expect(regrouperTransactions([ligne({ MONTANT_TRX: "0" })])).toEqual([])
    expect(regrouperTransactions([ligne({ MONTANT_TRX: "" })])).toEqual([])
  })

  it("signale date invalide, et laisse la superficie vide si un lot n'en a pas", () => {
    const [t] = regrouperTransactions([
      ligne({ DATE_TRX: "pas une date" }),
      ligne({ SUPERF_LOT: "", NUM_LOT: "5000002" }),
    ])
    expect(t.date_vente).toBeUndefined()
    expect(t.superficie_totale_hectare).toBeUndefined()
    expect(t.alertes).toEqual(expect.arrayContaining(["date invalide : « pas une date »", "superficie absente sur au moins un lot : non renseignée, à enrichir"]))
  })

  it("compte un numéro de lot répété une seule fois pour la superficie et les valeurs", () => {
    const [t] = regrouperTransactions([
      ligne({ NUM_LOT: "1850033", SUPERF_LOT: "189800", NO_ID_UEF: "1", VAL_FONC_TOTALE: "100" }),
      ligne({ NUM_LOT: "1850033", SUPERF_LOT: "189800", NO_ID_UEF: "2", VAL_FONC_TOTALE: "100" }),
    ])
    expect(t.lots_cadastraux).toEqual(["1850033"])
    expect(t.nombreLots).toBe(1)
    expect(t.superficie_totale_hectare).toBeCloseTo(18.98)
    expect(t.valeur_fonciere_totale).toBe(100)
  })

  it("somme les valeurs foncières des lots et reprend bâtiment, étages et activité du lot de référence", () => {
    const [t] = regrouperTransactions([
      ligne({ NUM_LOT: "5000001", VAL_FONC_BAT: "10", VAL_FONC_TERR: "20", VAL_FONC_TOTALE: "30", PER_VAL_FONC: "2024-2026", SUPERF_BAT: "152", NB_ETAGE: "1", CUBF: "8199", CUBF_NOM: "Autres activités" }),
      ligne({ NUM_LOT: "5000002", VAL_FONC_BAT: "5", VAL_FONC_TERR: "7", VAL_FONC_TOTALE: "12", SUPERF_BAT: "0", CUBF: "1111" }),
    ])
    expect(t.valeur_fonciere_batiment).toBe(15)
    expect(t.valeur_fonciere_terrain).toBe(27)
    expect(t.valeur_fonciere_totale).toBe(42)
    expect(t.periode_evaluation).toBe("2024-2026")
    expect(t.superficie_batiment_m2).toBe(152)
    expect(t.nombre_etages).toBe(1)
    expect(t.activite_code).toBe("8199")
    expect(t.activite_nom).toBe("Autres activités")
  })

  it("importe nombre de logements et code de catégorie du bâtiment, du lot de référence", () => {
    const [t] = regrouperTransactions([
      ligne({ NUM_LOT: "5000001", VAL_FONC_TOTALE: "900", NB_LOG: "2", CAT_BAT_CODE: "HAB-01" }),
      ligne({ NUM_LOT: "5000002", VAL_FONC_TOTALE: "100", NB_LOG: "5", CAT_BAT_CODE: "AGR-09" }),
    ])
    expect(t.nombre_logements).toBe(2)
    expect(t.categorie_batiment_code).toBe("HAB-01")
  })
})

describe("parseCsvEvagri", () => {
  it("décode un export Windows-1252 et produit les transactions", () => {
    const texte = 'NUMERO_TRX,NO_ID_UEF,DATE_TRX,MONTANT_TRX,TYPE_TRX,IND_AGRICOLE,ADR_PROP,VILLE,NUM_LOT,SUPERF_LOT,LISTE_PROPRIO,VENDEURS_LIST,CAT_BAT_CODE\n30000001,1,2026-05-01,100,VENTE,OUI,"Rang Saint-Pêche","ADSTOCK",5000001,10000,"ACHETEUR A","VENDEUR A",8A\n'
    const octets = new TextEncoder().encode(texte)
    const [t] = parseCsvEvagri(octets)
    expect(t.adresse).toBe("Rang Saint-Pêche")
    expect(t.superficie_totale_hectare).toBe(1)
  })
  it("un lot terrain non agricole (catégorie T, IND_AGRICOLE NON) n'apparaît pas", () => {
    const [t] = regrouperTransactions([
      ligne({ NUM_LOT: "5000001", SUPERF_LOT: "20000", IND_AGRICOLE: "OUI", CAT_BAT_CODE: "8A" }),
      ligne({ NUM_LOT: "5000002", SUPERF_LOT: "30000", IND_AGRICOLE: "NON", CAT_BAT_CODE: "T" }),
    ])
    expect(t.lots_cadastraux).toEqual(["5000001"])
    expect(t.nombreLots).toBe(1)
    expect(t.superficie_totale_hectare).toBe(2)
  })

  it("ignore la transaction quand agricole ou catégorie n'est pas détectable", () => {
    expect(regrouperTransactions([ligne({ IND_AGRICOLE: "" })])).toEqual([])
    expect(regrouperTransactions([ligne({ IND_AGRICOLE: "peut-être" })])).toEqual([])
    expect(regrouperTransactions([ligne({ CAT_BAT_CODE: "" })])).toEqual([])
  })

  it("garde un terrain agricole et un non-terrain non agricole", () => {
    expect(regrouperTransactions([ligne({ IND_AGRICOLE: "OUI", CAT_BAT_CODE: "T" })])).toHaveLength(1)
    expect(regrouperTransactions([ligne({ IND_AGRICOLE: "NON", CAT_BAT_CODE: "8D" })])).toHaveLength(1)
  })

  it("ignore la transaction quand tous ses lots sont terrain non agricole", () => {
    expect(regrouperTransactions([ligne({ IND_AGRICOLE: "NON", CAT_BAT_CODE: "T" })])).toEqual([])
  })

  it("une superficie à 0 rend la superficie de la transaction vide", () => {
    const [t] = regrouperTransactions([
      ligne({ NUM_LOT: "5000001", SUPERF_LOT: "20000" }),
      ligne({ NUM_LOT: "5000002", SUPERF_LOT: "0" }),
    ])
    expect(t.superficie_totale_hectare).toBeUndefined()
    expect(t.alertes).toEqual(expect.arrayContaining(["superficie absente sur au moins un lot : non renseignée, à enrichir"]))
  })
})
