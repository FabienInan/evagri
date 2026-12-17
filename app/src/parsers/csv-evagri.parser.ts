import { normaliserNomVille, separerIndice, trouverMrcPourVille, type StatutRapprochement } from "@/lib/referentiel/mrc-par-ville"
import type { ParsedRow } from "@/types/import"

/**
 * Export CSV des transactions (une ligne par lot) : une transaction = toutes les lignes qui partagent NUMERO_TRX.
 * Le prix, la date, le type et les vendeurs sont identiques sur les lignes d'une même transaction.
 */

/** Typologie appliquée à tout l'export : aucune catégorisation n'est fournie par la source. */
export const TYPOLOGIE_CSV_EXPORT = "NON_CATEGORISE"

/** Système source enregistré sur l'importation (distinct de EXISTANT_EVAGRI). */
export const SYSTEME_SOURCE_CSV_EVAGRI = "CSV_EVAGRI_TRANSACTIONS"

const M2_PAR_HECTARE = 10000

export type CsvRecord = Record<string, string>

/** Paires ville normalisée → MRC issues de l'Excel existant, utilisées seulement si le répertoire officiel ne tranche pas. */
export type PairesVilleMrc = ReadonlyMap<string, string>

/** Lit un CSV à guillemets (RFC 4180) : séparateur virgule, champs entre guillemets pouvant contenir virgules et retours. */
export function parseCsvText(texte: string): CsvRecord[] {
  const lignes: string[][] = []
  let ligne: string[] = []
  let champ = ""
  let entreGuillemets = false
  for (let i = 0; i < texte.length; i++) {
    const c = texte[i]
    if (entreGuillemets) {
      if (c === '"') {
        if (texte[i + 1] === '"') {
          champ += '"'
          i++
        } else {
          entreGuillemets = false
        }
      } else {
        champ += c
      }
    } else if (c === '"') {
      entreGuillemets = true
    } else if (c === ",") {
      ligne.push(champ)
      champ = ""
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && texte[i + 1] === "\n") i++
      ligne.push(champ)
      lignes.push(ligne)
      ligne = []
      champ = ""
    } else {
      champ += c
    }
  }
  if (champ !== "" || ligne.length > 0) {
    ligne.push(champ)
    lignes.push(ligne)
  }
  const [entetes, ...donnees] = lignes.filter((l) => !(l.length === 1 && l[0] === ""))
  if (!entetes) return []
  return donnees.map((valeurs) => Object.fromEntries(entetes.map((h, i) => [h.trim(), (valeurs[i] ?? "").trim()])))
}

/** Décode le fichier : UTF-8 si valide, sinon Windows-1252 (encodage de l'export). */
export function decoderCsv(octets: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(octets)
  } catch {
    return new TextDecoder("windows-1252").decode(octets)
  }
}

/** Champs « NOM | NOM » de l'export, convertis en liste lisible « NOM, NOM » sans doublons. */
function listerNoms(valeur: string): string {
  const noms = valeur
    .split("|")
    .map((n) => n.trim())
    .filter(Boolean)
  return [...new Set(noms)].join(", ")
}

function dateIso(valeur: string): string | undefined {
  return /^\d{4}-\d{2}-\d{2}$/.test(valeur) ? valeur : undefined
}

function nombre(valeur: string | undefined): number | null {
  if (valeur === undefined || valeur.trim() === "") return null
  const n = Number(valeur.replace(/\s/g, "").replace(",", "."))
  return Number.isFinite(n) ? n : null
}

export interface TransactionCsv extends ParsedRow {
  typologieCode: typeof TYPOLOGIE_CSV_EXPORT
  nombreLots: number
  /** Numéro du lot de référence : celui de plus forte valeur foncière totale (colonne BB). */
  lotReference: string | null
  /** Statut du rapprochement de la ville du lot de référence avec sa MRC. */
  statutMrc: StatutRapprochement | "excel" | "absent"
  /** MRC possibles quand la ville est un homonyme non départagé ; la MRC reste vide. */
  mrcCandidats: string[]
  /** Vrai si la MRC est absente ou douteuse : à revoir avant d'utiliser le filtre MRC. */
  mrcAVerifier: boolean
  /** Valeurs foncières : somme des lots distincts (VAL_FONC_BAT, VAL_FONC_TERR, VAL_FONC_TOTALE). */
  valeur_fonciere_batiment?: number
  valeur_fonciere_terrain?: number
  valeur_fonciere_totale?: number
  /** Période de référence de l'évaluation (PER_VAL_FONC), du lot de référence. */
  periode_evaluation?: string
  /** Superficie du bâtiment en m² (SUPERF_BAT), du lot de référence. */
  superficie_batiment_m2?: number
  /** Nombre d'étages (NB_ETAGE), du lot de référence. */
  nombre_etages?: number
  /** Nombre de logements (NB_LOG), du lot de référence. */
  nombre_logements?: number
  /** Code de catégorie du bâtiment (CAT_BAT_CODE), du lot de référence. */
  categorie_batiment_code?: string
  /** Activité : code CUBF et libellé, du lot de référence. */
  activite_code?: string
  activite_nom?: string
  /** Anomalies relevées sans bloquer l'import (date invalide, superficie partielle, etc.). */
  alertes: string[]
}

/** Valeur foncière totale d'un lot, pour choisir le lot de référence ; absente = la plus faible. */
function valeurTotaleLot(lot: CsvRecord): number {
  return nombre(lot["VAL_FONC_TOTALE"]) ?? Number.NEGATIVE_INFINITY
}

/**
 * Lots distincts d'une transaction : un numéro de lot compte une seule fois, même répété sur deux lignes avec
 * un identifiant d'unité d'évaluation différent. Les lignes sans numéro de lot restent chacune un lot.
 */
function lotsDistincts(groupe: CsvRecord[]): CsvRecord[] {
  const vus = new Set<string>()
  const lots: CsvRecord[] = []
  groupe.forEach((ligne, index) => {
    const numero = ligne["NUM_LOT"]
    const cle = numero ? `lot:${numero}` : `ligne:${index}`
    if (vus.has(cle)) return
    vus.add(cle)
    lots.push(ligne)
  })
  return lots
}

/** Qualification d'un lot : agricole (IND_AGRICOLE) et terrain (CAT_BAT_CODE « T »). null = non détectable. */
function qualifierLot(lot: CsvRecord): { agricole: boolean; terrain: boolean } | null {
  const agricole = (lot["IND_AGRICOLE"] ?? "").trim().toUpperCase()
  const categorie = (lot["CAT_BAT_CODE"] ?? "").trim().toUpperCase()
  if (agricole !== "OUI" && agricole !== "NON") return null
  if (!categorie) return null
  return { agricole: agricole === "OUI", terrain: categorie === "T" }
}

/** Somme des valeurs connues ; undefined si aucun lot n'a de valeur. */
function sommeConnue(valeurs: (number | null)[]): number | undefined {
  const connues = valeurs.filter((v): v is number => v !== null)
  return connues.length > 0 ? connues.reduce((a, b) => a + b, 0) : undefined
}

/**
 * Regroupe les lignes (une par lot) en transactions. Une transaction a un numéro, une date, un prix et des vendeurs
 * uniques. Les données propres à un lot (ville, adresse, MRC, CUBF, étages, superficie du bâtiment) sont celles du
 * lot de référence, le lot de plus forte valeur foncière. Les transactions au prix nul ou absent sont écartées.
 */
export function regrouperTransactions(lignes: CsvRecord[], pairesExcel?: PairesVilleMrc): TransactionCsv[] {
  const parNumero = new Map<string, CsvRecord[]>()
  for (const ligne of lignes) {
    const numero = ligne["NUMERO_TRX"]
    if (!numero) continue
    const groupe = parNumero.get(numero) ?? []
    groupe.push(ligne)
    parNumero.set(numero, groupe)
  }

  const transactions: TransactionCsv[] = []
  for (const [numero, groupe] of parNumero) {
    // Décision client : lot non qualifiable (agricole ou catégorie absente) = transaction ignorée.
    const qualifications = groupe.map(qualifierLot)
    if (qualifications.some((q) => q === null)) continue
    // Décision client : un lot « terrain » ET non agricole n'apparaît pas ; sans lot restant, pas de transaction.
    const retenus = groupe.filter((_, index) => {
      const q = qualifications[index]
      return !(q !== null && q.terrain && !q.agricole)
    })
    if (retenus.length === 0) continue

    const premiere = retenus[0]
    const prix = nombre(premiere["MONTANT_TRX"])
    // Décision client : prix nul ou absent = transaction exclue (acte de nature mixte, cas unique).
    if (prix === null || prix === 0) continue

    const alertes: string[] = []
    const date = dateIso(premiere["DATE_TRX"])
    if (!date) alertes.push(`date invalide : « ${premiere["DATE_TRX"]} »`)

    const lots = lotsDistincts(retenus)
    const numerosLots = [...new Set(lots.map((l) => l["NUM_LOT"]).filter(Boolean))]
    if (numerosLots.length < lots.length) alertes.push("lot sans numéro sur au moins une ligne")

    // Lot de référence : plus forte valeur foncière totale ; à égalité, la première ligne.
    const reference = lots.reduce((meilleur, lot) => (valeurTotaleLot(lot) > valeurTotaleLot(meilleur) ? lot : meilleur), lots[0])

    // Superficie : somme des lots distincts, seulement si tous ont une superficie. Une superficie nulle (0) compte
    // comme absente. Sinon non renseignée (à enrichir).
    const superficies = lots.map((l) => nombre(l["SUPERF_LOT"]))
    const superficieComplete = superficies.every((s) => s !== null && s > 0)
    const superficieHa = superficieComplete ? superficies.reduce<number>((a, b) => a + (b ?? 0), 0) / M2_PAR_HECTARE : undefined
    if (!superficieComplete) alertes.push("superficie absente sur au moins un lot : non renseignée, à enrichir")

    // MRC : celle de la ville du lot de référence.
    const ville = reference["VILLE"]
    const rapprochement = trouverMrcPourVille(ville)
    let mrc: string | null = rapprochement.mrc
    let statutMrc: TransactionCsv["statutMrc"] = rapprochement.statut
    let mrcCandidats: string[] = []
    if (rapprochement.statut === "ambigu") {
      mrcCandidats = rapprochement.candidats
      alertes.push(`MRC ambiguë, à choisir par l'évaluateur : ${mrcCandidats.join(", ")}`)
    } else if (mrc === null) {
      // Repli sur l'Excel existant, seulement si la ville y figure.
      const mrcExcel = pairesExcel?.get(normaliserNomVille(separerIndice(ville).nom))
      if (mrcExcel) {
        mrc = mrcExcel
        statutMrc = "excel"
      } else {
        alertes.push(`MRC non trouvée pour « ${ville} »`)
      }
    }

    const adresse = reference["ADR_PROP"]
    transactions.push({
      numero_inscription: numero,
      date_vente: date,
      prix_vente: prix,
      vendeur: listerNoms(premiere["VENDEURS_LIST"]),
      acheteur: listerNoms([...new Set(retenus.map((l) => l["LISTE_PROPRIO"]))].join(" | ")),
      lots_cadastraux: numerosLots,
      superficie_totale_hectare: superficieHa,
      mrc: mrc ?? undefined,
      municipalite: ville || undefined,
      adresse: adresse && adresse !== "0" ? adresse : undefined,
      valeur_fonciere_batiment: sommeConnue(lots.map((l) => nombre(l["VAL_FONC_BAT"]))),
      valeur_fonciere_terrain: sommeConnue(lots.map((l) => nombre(l["VAL_FONC_TERR"]))),
      valeur_fonciere_totale: sommeConnue(lots.map((l) => nombre(l["VAL_FONC_TOTALE"]))),
      periode_evaluation: reference["PER_VAL_FONC"] || undefined,
      superficie_batiment_m2: nombre(reference["SUPERF_BAT"]) ?? undefined,
      nombre_etages: nombre(reference["NB_ETAGE"]) ?? undefined,
      nombre_logements: nombre(reference["NB_LOG"]) ?? undefined,
      categorie_batiment_code: reference["CAT_BAT_CODE"] || undefined,
      activite_code: reference["CUBF"] || undefined,
      activite_nom: reference["CUBF_NOM"] || undefined,
      typologieCode: TYPOLOGIE_CSV_EXPORT,
      nombreLots: lots.length,
      lotReference: reference["NUM_LOT"] || null,
      statutMrc,
      mrcCandidats,
      mrcAVerifier: mrc === null || statutMrc !== "unique",
      alertes,
    })
  }
  return transactions
}

/** Point d'entrée : décode, lit et regroupe un export CSV des transactions. */
export function parseCsvEvagri(octets: Uint8Array, pairesExcel?: PairesVilleMrc): TransactionCsv[] {
  return regrouperTransactions(parseCsvText(decoderCsv(octets)), pairesExcel)
}
