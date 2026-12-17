import fs from "node:fs/promises"
import path from "node:path"
import { prisma } from "@/lib/prisma"
import { passageDu, signatureFichier, type PlanificationImport } from "@/lib/planification-import"
import { parseWorkbook } from "@/parsers/excel.parser"
import { importerFeuillesExcel } from "@/services/import-excel.service"
import { importerCsvEvagri } from "@/services/import-csv.service"

export type StatutPassage =
  | "HORS_PLANNING"
  | "DEJA_EN_COURS"
  | "AUCUN_FICHIER"
  | "DEJA_IMPORTE"
  | "IMPORTE"
  | "ERREUR"

export interface ResultatPassage {
  organisationId: string
  statut: StatutPassage
  message: string
}

export interface FichierCandidat {
  nom: string
  taille: number
  modifieLe: Date
}

/** Le fichier à importer : le plus récemment modifié des classeurs Excel (.xlsx) ou exports JLR (.csv) du dossier. */
export function choisirFichierImport(fichiers: FichierCandidat[]): FichierCandidat | null {
  const candidats = fichiers.filter((f) => /\.(xlsx|csv)$/i.test(f.nom) && !f.nom.startsWith("~$"))
  if (candidats.length === 0) return null
  return candidats.reduce((plusRecent, f) => (f.modifieLe > plusRecent.modifieLe ? f : plusRecent))
}

/** Sous-dossier où sont rangés les fichiers déjà importés. */
export const DOSSIER_ARCHIVES = "olds"

async function existe(chemin: string): Promise<boolean> {
  try {
    await fs.access(chemin)
    return true
  } catch {
    return false
  }
}

/** Déplace un fichier importé dans le sous-dossier `olds`. Un nom déjà présent reçoit un horodatage. */
export async function archiverFichier(dossier: string, nom: string): Promise<string> {
  const destination = path.join(dossier, DOSSIER_ARCHIVES)
  await fs.mkdir(destination, { recursive: true })
  let cible = path.join(destination, nom)
  if (await existe(cible)) {
    const ext = path.extname(nom)
    cible = path.join(destination, `${path.basename(nom, ext)}-${Date.now()}${ext}`)
  }
  await fs.rename(path.join(dossier, nom), cible)
  return cible
}

/** Archive après un import réussi. Un échec d'archivage ne remet pas en cause l'import : il est signalé dans le message. */
async function archiverApresImport(dossier: string, nom: string): Promise<string> {
  try {
    const cible = await archiverFichier(dossier, nom)
    return ` Fichier rangé dans ${path.join(dossier, DOSSIER_ARCHIVES)} (${path.basename(cible)}).`
  } catch (e) {
    return ` Archivage impossible : ${(e as Error).message}`
  }
}

async function lireDossier(dossier: string): Promise<FichierCandidat[]> {
  const noms = await fs.readdir(dossier)
  const fichiers: FichierCandidat[] = []
  for (const nom of noms) {
    const stat = await fs.stat(path.join(dossier, nom))
    if (stat.isFile()) fichiers.push({ nom, taille: stat.size, modifieLe: stat.mtime })
  }
  return fichiers
}

type ConfigPlanifiee = {
  id: string
  organisationId: string
  dossier: string | null
  frequence: string
  jourSemaine: number | null
  heure: string
  derniereExecution: Date | null
  signatureDernierFichier: string | null
}

/**
 * Déclenché par le cron de l'hôte. Pour chaque organisation dont l'import automatique est actif, importe le fichier
 * le plus récent du dossier si un passage planifié est dû. Un même fichier n'est jamais réimporté.
 */
export async function executerImportsAutomatiques(now: Date = new Date()): Promise<ResultatPassage[]> {
  const configs = await prisma.importAutomatique.findMany({ where: { actif: true } })
  const resultats: ResultatPassage[] = []
  for (const config of configs) {
    resultats.push(await executerPourOrganisation(config, now))
  }
  return resultats
}

async function executerPourOrganisation(config: ConfigPlanifiee, now: Date): Promise<ResultatPassage> {
  const { organisationId } = config
  if (!config.dossier) {
    return { organisationId, statut: "HORS_PLANNING", message: "Aucun dossier défini." }
  }
  const planification: PlanificationImport = {
    frequence: config.frequence,
    jourSemaine: config.jourSemaine,
    heure: config.heure,
  }
  if (!passageDu(planification, config.derniereExecution, now)) {
    return { organisationId, statut: "HORS_PLANNING", message: "Aucun passage dû." }
  }

  // Verrou : deux déclenchements qui se chevauchent ne lancent pas deux imports du même fichier.
  const verrou = await prisma.importAutomatique.updateMany({
    where: { id: config.id, enCours: false },
    data: { enCours: true },
  })
  if (verrou.count === 0) {
    return { organisationId, statut: "DEJA_EN_COURS", message: "Un import automatique est déjà en cours." }
  }

  try {
    return await executerPassage(config, config.dossier, now)
  } finally {
    await prisma.importAutomatique.update({ where: { id: config.id }, data: { enCours: false } })
  }
}

async function executerPassage(config: ConfigPlanifiee, dossier: string, now: Date): Promise<ResultatPassage> {
  const { organisationId } = config

  let fichiers: FichierCandidat[]
  try {
    fichiers = await lireDossier(dossier)
  } catch (e) {
    return enregistrer(config, now, "ERREUR", `Dossier illisible (${dossier}) : ${(e as Error).message}`)
  }

  const fichier = choisirFichierImport(fichiers)
  if (!fichier) {
    // Pas de fichier : rien n'est enregistré, le passage sera retenté au cycle suivant.
    return { organisationId, statut: "AUCUN_FICHIER", message: `Aucun fichier .xlsx ou .csv dans ${dossier}.` }
  }

  const signature = signatureFichier(fichier)
  if (signature === config.signatureDernierFichier) {
    return enregistrer(config, now, "DEJA_IMPORTE", `${fichier.nom} a déjà été importé.`)
  }

  try {
    const contenu = await fs.readFile(path.join(dossier, fichier.nom))
    if (/\.csv$/i.test(fichier.nom)) {
      const resultat = await importerCsvEvagri({ organisationId, octets: new Uint8Array(contenu), origine: "AUTOMATIQUE" })
      const rangement = await archiverApresImport(dossier, fichier.nom)
      return enregistrer(
        config,
        now,
        "IMPORTE",
        `${fichier.nom} : ${resultat.creees} créée(s), ${resultat.ignorees} ignorée(s) (numéro déjà en base), ${resultat.errors.length} erreur(s).${rangement}`,
        signature,
        resultat.importationId
      )
    }
    const parsed = parseWorkbook(new Uint8Array(contenu))
    if (parsed.length === 0) {
      return enregistrer(config, now, "ERREUR", `Aucune feuille reconnue dans ${fichier.nom}.`, signature)
    }

    const resultat = await importerFeuillesExcel({ organisationId, parsed, origine: "AUTOMATIQUE" })
    const rangement = await archiverApresImport(dossier, fichier.nom)
    return enregistrer(
      config,
      now,
      "IMPORTE",
      `${fichier.nom} : ${resultat.inserted} transaction(s) insérée(s), ${resultat.ignored} ignorée(s), ${resultat.errors.length} erreur(s).${rangement}`,
      signature,
      resultat.importationId
    )
  } catch (e) {
    // La signature est gardée même en erreur : un fichier cassé n'est pas réessayé toutes les 15 minutes.
    // Le remplacer par un fichier corrigé relance l'import.
    return enregistrer(config, now, "ERREUR", `${fichier.nom} : ${(e as Error).message}`, signature)
  }
}

async function enregistrer(
  config: ConfigPlanifiee,
  now: Date,
  statut: Exclude<StatutPassage, "HORS_PLANNING" | "DEJA_EN_COURS" | "AUCUN_FICHIER">,
  message: string,
  signature?: string,
  importationId?: string
): Promise<ResultatPassage> {
  await prisma.importAutomatique.update({
    where: { id: config.id },
    data: {
      derniereExecution: now,
      derniereExecutionStatut: statut,
      derniereExecutionMessage: message,
      ...(signature ? { signatureDernierFichier: signature } : {}),
      ...(importationId ? { derniereImportationId: importationId } : {}),
    },
  })
  return { organisationId: config.organisationId, statut, message }
}
