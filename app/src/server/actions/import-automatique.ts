"use server"

import { stat } from "node:fs/promises"
import path from "node:path"
import { z } from "zod"
import { prisma } from "@/lib/prisma"
import { utilisateurPourZone, verifierZone } from "@/lib/session"
import { FREQUENCES_IMPORT, minutesDeHeure } from "@/lib/planification-import"
import { journaliser } from "@/server/journal"

export interface ConfigImportAutomatique {
  actif: boolean
  dossier: string
  frequence: (typeof FREQUENCES_IMPORT)[number]
  jourSemaine: number | null
  heure: string
  derniereExecution: string | null
  derniereExecutionStatut: string | null
  derniereExecutionMessage: string | null
}

const CONFIG_PAR_DEFAUT: ConfigImportAutomatique = {
  actif: false,
  dossier: "",
  frequence: "HEBDOMADAIRE",
  jourSemaine: 1,
  heure: "06:00",
  derniereExecution: null,
  derniereExecutionStatut: null,
  derniereExecutionMessage: null,
}

export async function getConfigImportAutomatique(): Promise<ConfigImportAutomatique> {
  const utilisateur = await utilisateurPourZone("configuration")
  if (!utilisateur) return CONFIG_PAR_DEFAUT
  const config = await prisma.importAutomatique.findUnique({
    where: { organisationId: utilisateur.organisationId },
  })
  if (!config) return CONFIG_PAR_DEFAUT
  return {
    actif: config.actif,
    dossier: config.dossier ?? "",
    frequence: config.frequence as ConfigImportAutomatique["frequence"],
    jourSemaine: config.jourSemaine,
    heure: config.heure,
    derniereExecution: config.derniereExecution?.toISOString() ?? null,
    derniereExecutionStatut: config.derniereExecutionStatut,
    derniereExecutionMessage: config.derniereExecutionMessage,
  }
}

const schemaConfig = z.object({
  actif: z.boolean(),
  dossier: z.string().trim(),
  frequence: z.enum(FREQUENCES_IMPORT),
  jourSemaine: z.number().int().min(1).max(7).nullable(),
  heure: z.string(),
})

export type SauvegardeImportAutomatiqueResult = { ok: true } | { ok: false; error: string }

export async function sauvegarderImportAutomatique(entree: unknown): Promise<SauvegardeImportAutomatiqueResult> {
  const acces = await verifierZone("configuration")
  if (!acces.ok) return acces
  const utilisateur = acces.utilisateur

  const parsed = schemaConfig.safeParse(entree)
  if (!parsed.success) return { ok: false, error: "Paramètres invalides." }
  const donnees = parsed.data

  if (minutesDeHeure(donnees.heure) === null) {
    return { ok: false, error: "Heure invalide (format HH:mm)." }
  }
  if (donnees.frequence === "HEBDOMADAIRE" && donnees.jourSemaine === null) {
    return { ok: false, error: "Choisissez le jour de la semaine pour une fréquence hebdomadaire." }
  }

  if (donnees.actif) {
    if (!path.isAbsolute(donnees.dossier)) {
      return { ok: false, error: "Le dossier doit être un chemin absolu, par exemple /app/imports." }
    }
    try {
      const info = await stat(donnees.dossier)
      if (!info.isDirectory()) return { ok: false, error: "Ce chemin n'est pas un dossier." }
    } catch {
      return { ok: false, error: `Dossier introuvable sur le serveur : ${donnees.dossier}` }
    }
  }

  const champs = {
    actif: donnees.actif,
    dossier: donnees.dossier || null,
    frequence: donnees.frequence,
    jourSemaine: donnees.frequence === "HEBDOMADAIRE" ? donnees.jourSemaine : null,
    heure: donnees.heure,
  }
  const config = await prisma.importAutomatique.upsert({
    where: { organisationId: utilisateur.organisationId },
    create: { organisationId: utilisateur.organisationId, ...champs },
    update: champs,
  })

  await journaliser(utilisateur, {
    tableCible: "import_automatique",
    enregistrementId: config.id,
    action: "UPDATE",
    diff: {
      actif: champs.actif,
      dossier: champs.dossier ?? "",
      frequence: champs.frequence,
      jourSemaine: champs.jourSemaine ?? "",
      heure: champs.heure,
    },
  })

  return { ok: true }
}
