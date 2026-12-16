import type { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { ecrireAvecJournal, type JournalBase } from "@/repositories/audit.repository"

// Each write below records its journal entry in the same transaction: the change and its trace commit together.

// Suppression logique : `actif = false` retire un dossier (et ses paniers) des listes sans rien effacer.
// Seuls les paniers actifs sont comptés et listés ; les éléments supprimés passent par listElementsSupprimes.

export async function listDossiers(organisationId: string) {
  return prisma.dossier.findMany({
    where: { organisationId, actif: true },
    orderBy: { createdAt: "desc" },
    include: { _count: { select: { paniers: { where: { actif: true } } } } },
  })
}

export async function findDossierById(organisationId: string, id: string) {
  return prisma.dossier.findFirst({
    where: { id, organisationId, actif: true },
    include: { _count: { select: { paniers: { where: { actif: true } } } } },
  })
}

export async function findDossierByNumero(organisationId: string, numeroDossier: string) {
  return prisma.dossier.findFirst({ where: { organisationId, numeroDossier } })
}

export async function createDossier(
  organisationId: string,
  data: {
    numeroDossier: string
    nom?: string
    dateEvaluation: string
    lotsCadastraux: string[]
    latitude: number
    longitude: number
  },
  journal: JournalBase
) {
  return ecrireAvecJournal(organisationId, async (tx) => {
    const dossier = await tx.dossier.create({
      data: {
        organisationId,
        numeroDossier: data.numeroDossier,
        nom: data.nom ?? null,
        dateEvaluation: new Date(data.dateEvaluation),
        lotsCadastraux: data.lotsCadastraux,
        latitude: data.latitude,
        longitude: data.longitude,
        createurId: null,
      },
    })
    return { resultat: dossier, journal: { ...journal, enregistrementId: dossier.id } }
  })
}

export async function listPaniersByDossier(organisationId: string, dossierId: string) {
  return prisma.panier.findMany({
    where: { organisationId, dossierId, actif: true },
    orderBy: { createdAt: "asc" },
    include: {
      _count: { select: { transactions: true } },
      dossier: true,
      typeTransaction: true,
    },
  })
}

/** Modifie le taux de croissance d'un panier (fraction stockée, comme à la création). Renvoie false si absent : rien n'est journalisé. */
export async function updatePanierTauxCroissance(
  organisationId: string,
  panierId: string,
  tauxCroissancePct: number,
  journal: JournalBase
): Promise<boolean> {
  return ecrireAvecJournal(organisationId, async (tx) => {
    // The previous rate is read first, so the journal shows what changed.
    const avant = await tx.panier.findFirst({ where: { id: panierId, organisationId }, select: { tauxCroissance: true } })
    if (!avant) return { resultat: false }
    await tx.panier.updateMany({
      where: { id: panierId, organisationId },
      data: { tauxCroissance: tauxCroissancePct / 100 },
    })
    return {
      resultat: true,
      journal: {
        ...journal,
        enregistrementId: panierId,
        diff: {
          tauxCroissancePct,
          ancienTauxCroissancePct: Math.round(Number(avant.tauxCroissance) * 10000) / 100,
        },
      },
    }
  })
}

export async function createPanier(
  organisationId: string,
  data: { dossierId: string; nom: string; typeTransactionId?: string | null; tauxCroissancePct: number },
  journal: JournalBase
) {
  return ecrireAvecJournal(organisationId, async (tx) => {
    const panier = await tx.panier.create({
      data: {
        organisationId,
        dossierId: data.dossierId,
        nom: data.nom,
        typeTransactionId: data.typeTransactionId ?? null,
        // Stocké en fraction (3.25 % → 0.0325), comme l'ancienne analyse.
        tauxCroissance: data.tauxCroissancePct / 100,
        createurId: null,
      },
    })
    return { resultat: panier, journal: { ...journal, enregistrementId: panier.id } }
  })
}

export async function findPanierById(organisationId: string, id: string) {
  return prisma.panier.findFirst({
    where: { id, organisationId, actif: true },
    include: {
      _count: { select: { transactions: true } },
      dossier: true,
      typeTransaction: true,
    },
  })
}

/**
 * Renvoie le nombre de lignes réellement insérées : `skipDuplicates` rend l'ajout idempotent.
 * Le panier et les transactions doivent appartenir à l'organisation : une mutation inter-organisation
 * n'insère rien, même si l'appelant a oublié son pré-contrôle. Rien n'est journalisé quand le panier est absent.
 */
/** Numéro d'inscription of each given transaction (the value of its champ numero_inscription), read in the same transaction. */
async function numerosInscription(client: Prisma.TransactionClient, transactionIds: string[]): Promise<Map<string, string>> {
  if (transactionIds.length === 0) return new Map()
  const valeurs = await client.valeurChamp.findMany({
    where: { transactionId: { in: transactionIds }, champ: { codeMachine: "numero_inscription" } },
    select: { transactionId: true, valeurTexte: true },
  })
  return new Map(valeurs.flatMap((v) => (v.valeurTexte ? [[v.transactionId, v.valeurTexte] as const] : [])))
}

export async function addTransactionsToPanier(
  organisationId: string,
  panierId: string,
  transactionIds: string[],
  journal: JournalBase
): Promise<number> {
  const ids = Array.from(new Set(transactionIds))
  return ecrireAvecJournal(organisationId, async (tx) => {
    const panier = await tx.panier.findFirst({
      where: { id: panierId, organisationId },
      select: { id: true },
    })
    if (!panier) return { resultat: 0 }

    const owned = await tx.transaction.findMany({
      where: { id: { in: ids }, organisationId },
      select: { id: true },
    })
    const added =
      owned.length === 0
        ? 0
        : (
            await tx.panierTransaction.createMany({
              data: owned.map(({ id }) => ({ panierId, transactionId: id })),
              skipDuplicates: true,
            })
          ).count

    // The journal names each transaction by its numéro d'inscription, not by its internal identifier.
    const numeros = await numerosInscription(tx, owned.map((t) => t.id))
    const modifications = owned.map((t) => `Transaction ${numeros.get(t.id) ?? "sans numéro"} ajoutée`)

    return {
      resultat: added,
      journal: { ...journal, enregistrementId: panierId, diff: { ajoutees: added, modifications } },
    }
  })
}

/** `deleteMany` plutôt que `delete` : un retrait d'une transaction déjà absente reste un no-op silencieux. */
export async function removeTransactionFromPanier(
  organisationId: string,
  panierId: string,
  transactionId: string,
  journal: JournalBase
): Promise<void> {
  await ecrireAvecJournal(organisationId, async (tx) => {
    const numero = (await numerosInscription(tx, [transactionId])).get(transactionId)
    await tx.panierTransaction.deleteMany({
      where: {
        panierId,
        transactionId,
        panier: { organisationId },
        transaction: { organisationId },
      },
    })
    return {
      resultat: undefined,
      journal: { ...journal, enregistrementId: panierId, diff: { transactionId, numeroInscription: numero ?? "sans numéro" } },
    }
  })
}

/** Identifiants des transactions déjà présentes dans un panier, sans charger leurs valeurs. */
export async function listTransactionIdsOfPanier(organisationId: string, panierId: string): Promise<string[]> {
  const rows = await prisma.panierTransaction.findMany({
    where: { panierId, panier: { organisationId } },
    select: { transactionId: true },
  })
  return rows.map((row) => row.transactionId)
}

export async function listTransactionsOfPanier(organisationId: string, panierId: string) {
  return prisma.transaction.findMany({
    where: {
      organisationId,
      paniers: { some: { panierId, panier: { organisationId } } },
    },
    include: { valeurs: { include: { champ: true } } },
  })
}

export async function countEligibleTransactions(
  organisationId: string,
  transactionIds: string[]
): Promise<number> {
  return prisma.transaction.count({
    where: { id: { in: transactionIds }, organisationId, statut: "ANALYSEE" },
  })
}

/**
 * Supprime logiquement le panier : il disparaît des listes, mais ses liens vers les transactions sont conservés
 * pour la restauration. Les transactions ne sont pas touchées. Retourne false si le panier n'est pas actif
 * dans l'organisation (rien n'est journalisé).
 */
export async function deletePanier(
  organisationId: string,
  panierId: string,
  journal: JournalBase
): Promise<boolean> {
  return ecrireAvecJournal(organisationId, async (tx) => {
    const panier = await tx.panier.findFirst({
      where: { id: panierId, organisationId, actif: true },
      select: { id: true },
    })
    if (!panier) return { resultat: false }
    await tx.panier.updateMany({
      where: { id: panierId, organisationId },
      data: { actif: false, dateSuppression: new Date() },
    })
    return { resultat: true, journal: { ...journal, enregistrementId: panierId } }
  })
}

/**
 * Supprime logiquement le dossier et ses paniers actifs, avec une même date de suppression. Les paniers déjà
 * supprimés gardent leur propre date : ils ne reviendront pas à la restauration du dossier.
 */
export async function supprimerDossier(
  organisationId: string,
  dossierId: string,
  journal: JournalBase
): Promise<boolean> {
  return ecrireAvecJournal(organisationId, async (tx) => {
    const dossier = await tx.dossier.findFirst({
      where: { id: dossierId, organisationId, actif: true },
      select: { id: true },
    })
    if (!dossier) return { resultat: false }
    const dateSuppression = new Date()
    const paniers = await tx.panier.updateMany({
      where: { dossierId, organisationId, actif: true },
      data: { actif: false, dateSuppression },
    })
    await tx.dossier.updateMany({
      where: { id: dossierId, organisationId },
      data: { actif: false, dateSuppression },
    })
    return {
      resultat: true,
      journal: { ...journal, enregistrementId: dossierId, diff: { paniersSupprimes: paniers.count } },
    }
  })
}

/**
 * Restaure un dossier supprimé et les paniers supprimés avec lui (même date de suppression). Un panier supprimé
 * séparément reste supprimé. Retourne false si le dossier n'est pas supprimé dans l'organisation.
 */
export async function restaurerDossier(
  organisationId: string,
  dossierId: string,
  journal: JournalBase
): Promise<boolean> {
  return ecrireAvecJournal(organisationId, async (tx) => {
    const dossier = await tx.dossier.findFirst({
      where: { id: dossierId, organisationId, actif: false },
      select: { dateSuppression: true },
    })
    if (!dossier) return { resultat: false }
    await tx.dossier.updateMany({
      where: { id: dossierId, organisationId },
      data: { actif: true, dateSuppression: null },
    })
    let paniersRestaures = 0
    if (dossier.dateSuppression) {
      const paniers = await tx.panier.updateMany({
        where: { dossierId, organisationId, actif: false, dateSuppression: dossier.dateSuppression },
        data: { actif: true, dateSuppression: null },
      })
      paniersRestaures = paniers.count
    }
    return {
      resultat: true,
      journal: { ...journal, enregistrementId: dossierId, diff: { paniersRestaures } },
    }
  })
}

export type RestaurationPanier = "ok" | "introuvable" | "dossier-supprime"

/** Restaure un panier supprimé séparément. Refusé tant que son dossier est supprimé : il faut restaurer le dossier. */
export async function restaurerPanier(
  organisationId: string,
  panierId: string,
  journal: JournalBase
): Promise<RestaurationPanier> {
  return ecrireAvecJournal(organisationId, async (tx) => {
    const panier = await tx.panier.findFirst({
      where: { id: panierId, organisationId, actif: false },
      select: { dossier: { select: { actif: true } } },
    })
    if (!panier) return { resultat: "introuvable" as RestaurationPanier }
    if (!panier.dossier.actif) return { resultat: "dossier-supprime" as RestaurationPanier }
    await tx.panier.updateMany({
      where: { id: panierId, organisationId },
      data: { actif: true, dateSuppression: null },
    })
    return { resultat: "ok" as RestaurationPanier, journal: { ...journal, enregistrementId: panierId } }
  })
}

/** Dossiers et paniers supprimés, pour la vue de restauration. Un panier dont le dossier est supprimé n'apparaît
 *  pas à part : il revient avec son dossier. */
export async function listElementsSupprimes(organisationId: string) {
  const [dossiers, paniers] = await Promise.all([
    prisma.dossier.findMany({
      where: { organisationId, actif: false },
      orderBy: { dateSuppression: "desc" },
      include: { _count: { select: { paniers: { where: { actif: false } } } } },
    }),
    prisma.panier.findMany({
      where: { organisationId, actif: false, dossier: { actif: true } },
      orderBy: { dateSuppression: "desc" },
      include: { dossier: true, _count: { select: { transactions: true } } },
    }),
  ])
  return { dossiers, paniers }
}
