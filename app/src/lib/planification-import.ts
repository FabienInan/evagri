/**
 * Calcul des passages planifiés de l'import automatique. Les heures saisies sont celles de Montréal :
 * le serveur tourne en UTC, donc on convertit explicitement, en tenant compte de l'heure d'été.
 */

export const FUSEAU_PLANIFICATION = "America/Montreal"

export const FREQUENCES_IMPORT = ["HEBDOMADAIRE", "QUOTIDIENNE"] as const
export type FrequenceImport = (typeof FREQUENCES_IMPORT)[number]

export const JOURS_SEMAINE = [
  { valeur: 1, libelle: "Lundi" },
  { valeur: 2, libelle: "Mardi" },
  { valeur: 3, libelle: "Mercredi" },
  { valeur: 4, libelle: "Jeudi" },
  { valeur: 5, libelle: "Vendredi" },
  { valeur: 6, libelle: "Samedi" },
  { valeur: 7, libelle: "Dimanche" },
] as const

export interface PlanificationImport {
  frequence: string
  /** 1 = lundi ... 7 = dimanche */
  jourSemaine: number | null
  /** HH:mm, heure de Montréal */
  heure: string
}

/** Minutes depuis minuit pour un HH:mm valide, sinon null. */
export function minutesDeHeure(heure: string): number | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(heure)
  if (!match) return null
  return Number(match[1]) * 60 + Number(match[2])
}

interface PartiesLocales {
  /** AAAA-MM-JJ */
  dateKey: string
  /** 1 = lundi ... 7 = dimanche */
  jour: number
  /** minutes depuis minuit, heure de Montréal */
  minutes: number
}

const formatteurFuseau = new Intl.DateTimeFormat("en-CA", {
  timeZone: FUSEAU_PLANIFICATION,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
})

function partiesLocales(instant: Date): PartiesLocales {
  const valeurs: Record<string, string> = {}
  for (const part of formatteurFuseau.formatToParts(instant)) valeurs[part.type] = part.value
  const dateKey = `${valeurs.year}-${valeurs.month}-${valeurs.day}`
  const [annee, mois, jourDuMois] = dateKey.split("-").map(Number)
  const jourSemaineJS = new Date(Date.UTC(annee, mois - 1, jourDuMois)).getUTCDay()
  return {
    dateKey,
    jour: jourSemaineJS === 0 ? 7 : jourSemaineJS,
    minutes: Number(valeurs.hour) * 60 + Number(valeurs.minute),
  }
}

/** Décalage de Montréal par rapport à UTC, en minutes, à l'instant donné (négatif l'hiver). */
function decalageMinutes(instantMs: number): number {
  const p = partiesLocales(new Date(instantMs))
  const [annee, mois, jour] = p.dateKey.split("-").map(Number)
  const localEnUtc = Date.UTC(annee, mois - 1, jour, Math.floor(p.minutes / 60), p.minutes % 60)
  return Math.round((localEnUtc - instantMs) / 60000)
}

/** Instant réel correspondant à une date et une heure de Montréal. */
export function instantDeHeureLocale(dateKey: string, minutes: number): Date {
  const [annee, mois, jour] = dateKey.split("-").map(Number)
  const commeUtc = Date.UTC(annee, mois - 1, jour, Math.floor(minutes / 60), minutes % 60)
  // Deux passes : le décalage peut changer entre l'estimation et l'instant trouvé (bascule d'heure).
  const passeUn = commeUtc - decalageMinutes(commeUtc) * 60000
  return new Date(commeUtc - decalageMinutes(passeUn) * 60000)
}

function ajouterJours(dateKey: string, jours: number): string {
  const [annee, mois, jour] = dateKey.split("-").map(Number)
  const date = new Date(Date.UTC(annee, mois - 1, jour + jours))
  return date.toISOString().slice(0, 10)
}

/**
 * Dernier passage planifié qui est au plus tard à `now`. Null si la planification est invalide.
 * Hebdomadaire : le jour choisi à l'heure choisie. Quotidienne : chaque jour à l'heure choisie.
 */
export function dernierPassagePrevu(planification: PlanificationImport, now: Date): Date | null {
  const minutesCible = minutesDeHeure(planification.heure)
  if (minutesCible === null) return null
  const maintenant = partiesLocales(now)

  if (planification.frequence === "QUOTIDIENNE") {
    const reculJours = maintenant.minutes >= minutesCible ? 0 : 1
    return instantDeHeureLocale(ajouterJours(maintenant.dateKey, -reculJours), minutesCible)
  }

  if (planification.frequence === "HEBDOMADAIRE") {
    if (planification.jourSemaine === null || planification.jourSemaine < 1 || planification.jourSemaine > 7) {
      return null
    }
    let reculJours = (maintenant.jour - planification.jourSemaine + 7) % 7
    if (reculJours === 0 && maintenant.minutes < minutesCible) reculJours = 7
    return instantDeHeureLocale(ajouterJours(maintenant.dateKey, -reculJours), minutesCible)
  }

  return null
}

/**
 * Vrai si un passage planifié est dû et n'a pas encore été exécuté : le dernier passage prévu est postérieur
 * à la dernière exécution (ou il n'y en a jamais eu). Un passage manqué, par exemple si le serveur était éteint,
 * est rattrapé au cycle suivant.
 */
export function passageDu(planification: PlanificationImport, derniereExecution: Date | null, now: Date): boolean {
  const passage = dernierPassagePrevu(planification, now)
  if (!passage) return false
  if (!derniereExecution) return true
  return derniereExecution.getTime() < passage.getTime()
}

/** Signature d'un fichier : une même signature veut dire un fichier déjà importé. */
export function signatureFichier(fichier: { nom: string; taille: number; modifieLe: Date }): string {
  return `${fichier.nom}|${fichier.taille}|${fichier.modifieLe.getTime()}`
}
