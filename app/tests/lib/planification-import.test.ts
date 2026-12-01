import { describe, expect, it } from "vitest"
import {
  dernierPassagePrevu,
  instantDeHeureLocale,
  minutesDeHeure,
  passageDu,
  signatureFichier,
} from "@/lib/planification-import"

const hebdoLundi6h = { frequence: "HEBDOMADAIRE", jourSemaine: 1, heure: "06:00" }
const quotidien6h = { frequence: "QUOTIDIENNE", jourSemaine: null, heure: "06:00" }

describe("minutesDeHeure", () => {
  it("accepte HH:mm et refuse le reste", () => {
    expect(minutesDeHeure("06:30")).toBe(390)
    expect(minutesDeHeure("23:59")).toBe(1439)
    expect(minutesDeHeure("24:00")).toBeNull()
    expect(minutesDeHeure("6:00")).toBeNull()
    expect(minutesDeHeure("")).toBeNull()
  })
})

describe("instantDeHeureLocale (Montréal)", () => {
  it("06:00 en hiver (UTC-5) donne 11:00 UTC", () => {
    expect(instantDeHeureLocale("2026-12-07", 360).toISOString()).toBe("2026-12-07T11:00:00.000Z")
  })
  it("06:00 en été (UTC-4) donne 10:00 UTC", () => {
    expect(instantDeHeureLocale("2026-07-06", 360).toISOString()).toBe("2026-07-06T10:00:00.000Z")
  })
})

describe("dernierPassagePrevu hebdomadaire", () => {
  it("avant le passage du lundi, le dernier passage est le lundi précédent", () => {
    // Lundi 7 déc. 2026 à 05:59 heure de Montréal = 10:59 UTC
    const passage = dernierPassagePrevu(hebdoLundi6h, new Date("2026-12-07T10:59:00Z"))
    expect(passage?.toISOString()).toBe("2026-11-30T11:00:00.000Z")
  })
  it("après le passage du lundi, le dernier passage est le lundi même", () => {
    // Lundi 7 déc. 2026 à 07:00 heure de Montréal = 12:00 UTC
    const passage = dernierPassagePrevu(hebdoLundi6h, new Date("2026-12-07T12:00:00Z"))
    expect(passage?.toISOString()).toBe("2026-12-07T11:00:00.000Z")
  })
  it("un mercredi, le dernier passage du lundi est le lundi de la même semaine", () => {
    // Mercredi 9 déc. 2026 à 12:00 heure de Montréal = 17:00 UTC
    const passage = dernierPassagePrevu(hebdoLundi6h, new Date("2026-12-09T17:00:00Z"))
    expect(passage?.toISOString()).toBe("2026-12-07T11:00:00.000Z")
  })
  it("refuse un jour de semaine absent ou une heure invalide", () => {
    expect(dernierPassagePrevu({ frequence: "HEBDOMADAIRE", jourSemaine: null, heure: "06:00" }, new Date())).toBeNull()
    expect(dernierPassagePrevu({ frequence: "HEBDOMADAIRE", jourSemaine: 1, heure: "25:00" }, new Date())).toBeNull()
  })
})

describe("dernierPassagePrevu quotidien", () => {
  it("avant 06:00, le dernier passage est celui de la veille", () => {
    // 5 déc. 2026 à 05:00 heure de Montréal = 10:00 UTC
    const passage = dernierPassagePrevu(quotidien6h, new Date("2026-12-05T10:00:00Z"))
    expect(passage?.toISOString()).toBe("2026-12-04T11:00:00.000Z")
  })
  it("après 06:00, le dernier passage est celui du jour", () => {
    // 5 déc. 2026 à 07:00 heure de Montréal = 12:00 UTC
    const passage = dernierPassagePrevu(quotidien6h, new Date("2026-12-05T12:00:00Z"))
    expect(passage?.toISOString()).toBe("2026-12-05T11:00:00.000Z")
  })
})

describe("passageDu", () => {
  const lundiApres = new Date("2026-12-07T12:00:00Z")

  it("est dû quand il n'y a jamais eu d'exécution", () => {
    expect(passageDu(hebdoLundi6h, null, lundiApres)).toBe(true)
  })
  it("est dû quand la dernière exécution précède le passage du lundi", () => {
    expect(passageDu(hebdoLundi6h, new Date("2026-11-30T11:05:00Z"), lundiApres)).toBe(true)
  })
  it("n'est pas dû une fois exécuté pour ce passage", () => {
    expect(passageDu(hebdoLundi6h, new Date("2026-12-07T11:02:00Z"), lundiApres)).toBe(false)
  })
  it("rattrape un passage manqué au cycle suivant", () => {
    // Serveur éteint lundi à 06:00 ; mercredi, le passage de lundi n'a pas été fait : il est dû.
    expect(passageDu(hebdoLundi6h, new Date("2026-11-30T11:05:00Z"), new Date("2026-12-09T17:00:00Z"))).toBe(true)
  })
  it("une planification invalide n'est jamais due", () => {
    expect(passageDu({ frequence: "MENSUELLE", jourSemaine: 1, heure: "06:00" }, null, lundiApres)).toBe(false)
  })
})

describe("signatureFichier", () => {
  it("change quand le fichier est remplacé, même sous le même nom", () => {
    const a = signatureFichier({ nom: "base.xlsx", taille: 100, modifieLe: new Date(1000) })
    const b = signatureFichier({ nom: "base.xlsx", taille: 100, modifieLe: new Date(2000) })
    expect(a).not.toBe(b)
    expect(a).toBe(signatureFichier({ nom: "base.xlsx", taille: 100, modifieLe: new Date(1000) }))
  })
})
