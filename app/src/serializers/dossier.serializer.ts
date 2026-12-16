import type { Prisma } from "@prisma/client"

export type SerializedDossier = {
  id: string
  numeroDossier: string
  nom: string | null
  /** Date d'évaluation au format AAAA-MM-JJ, fixée à la création du dossier. */
  dateEvaluation: string | null
  lotsCadastraux: string[]
  /** Coordonnées du dossier (géocodées ou saisies), en degrés décimaux. */
  latitude: number | null
  longitude: number | null
  createdAt: string
  panierCount: number
}

export type SerializedPanier = {
  id: string
  nom: string
  dossierId: string
  numeroDossier: string
  typeTransactionId: string | null
  typeTransactionNom: string | null
  /** Code du type (`Typologie.code`, ex. TERRES_CULTIVEES), qui choisit les colonnes affichées. */
  typeTransactionCode: string | null
  /** Taux de croissance annuel en pourcentage (3.25 pour 3,25 %), fixé à la création du panier. */
  tauxCroissancePct: number | null
  createdAt: string
  transactionCount: number
}

type DossierWithCount = Prisma.DossierGetPayload<{
  include: { _count: { select: { paniers: { where: { actif: true } } } } }
}>

export function serializeDossier(dossier: DossierWithCount): SerializedDossier {
  return {
    id: dossier.id,
    numeroDossier: dossier.numeroDossier,
    nom: dossier.nom,
    dateEvaluation: dossier.dateEvaluation ? dossier.dateEvaluation.toISOString().slice(0, 10) : null,
    lotsCadastraux: dossier.lotsCadastraux,
    latitude: dossier.latitude === null ? null : Number(dossier.latitude),
    longitude: dossier.longitude === null ? null : Number(dossier.longitude),
    createdAt: dossier.createdAt.toISOString(),
    panierCount: dossier._count.paniers,
  }
}

type PanierWithRelations = Prisma.PanierGetPayload<{
  include: {
    _count: { select: { transactions: true } }
    dossier: true
    typeTransaction: true
  }
}>

export function serializePanier(panier: PanierWithRelations): SerializedPanier {
  return {
    id: panier.id,
    nom: panier.nom,
    dossierId: panier.dossierId,
    numeroDossier: panier.dossier.numeroDossier,
    typeTransactionId: panier.typeTransactionId,
    typeTransactionNom: panier.typeTransaction?.nom ?? null,
    typeTransactionCode: panier.typeTransaction?.code ?? null,
    // Arrondi : 0,58 × 100 donnerait 57,99999… en virgule flottante.
    tauxCroissancePct: panier.tauxCroissance === null ? null : Math.round(panier.tauxCroissance.toNumber() * 1e6) / 1e4,
    createdAt: panier.createdAt.toISOString(),
    transactionCount: panier._count.transactions,
  }
}
