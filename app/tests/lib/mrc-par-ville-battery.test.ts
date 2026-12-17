import { describe, it, expect } from "vitest"
import { trouverMrcPourVille, separerIndice, normaliserNomVille } from "@/lib/referentiel/mrc-par-ville"

describe("normaliserNomVille : variantes d'écriture", () => {
  it.each([
    ["ST-ANDRE", "SAINT ANDRE"],
    ["STE-HELENE", "SAINTE HELENE"],
    ["Saint-Séverin", "SAINT SEVERIN"],
    ["L'ANGE-GARDIEN", "L ANGE GARDIEN"],
    ["ST-ONESIME-D'IXWORTH", "SAINT ONESIME D IXWORTH"],
    ["  Québec  ", "QUEBEC"],
    ["Lac-Simon", "LAC SIMON"],
  ])("%s -> %s", (entree, attendu) => {
    expect(normaliserNomVille(entree)).toBe(attendu)
  })

  it("ne transforme pas ST à l'intérieur d'un mot", () => {
    expect(normaliserNomVille("STANSTEAD")).toBe("STANSTEAD")
    expect(normaliserNomVille("STRATFORD")).toBe("STRATFORD")
  })

  it("vide pour une chaîne vide", () => {
    expect(normaliserNomVille("")).toBe("")
  })
})

describe("separerIndice : codes de statut et indices", () => {
  it.each([
    ["ST-SEBASTIEN (P)", "ST-SEBASTIEN", null],
    ["ST-SEBASTIEN (M)", "ST-SEBASTIEN", null],
    ["ST-ELZEAR (BEAUCE)", "ST-ELZEAR", "BEAUCE"],
    ["STE-PERPETUE (M) (L'ISLET)", "STE-PERPETUE", "L'ISLET"],
    ["ST-ISIDORE (P) (LA PRAIRIE)", "ST-ISIDORE", "LA PRAIRIE"],
    ["ST-SIMEON (CHARLEVOIX 1)", "ST-SIMEON", "CHARLEVOIX 1"],
    ["ST-LEON-LE-GRAND (MATAPEDIA )", "ST-LEON-LE-GRAND", "MATAPEDIA"],
    ["Québec", "Québec", null],
  ])("%s", (entree, nom, indice) => {
    const r = separerIndice(entree)
    expect(r.nom).toBe(nom)
    expect(r.indice).toBe(indice)
  })
})

describe("trouverMrcPourVille : cas nominaux", () => {
  it("ville unique", () => {
    expect(trouverMrcPourVille("ACTON VALE")).toMatchObject({ statut: "unique", mrc: "Acton" })
  })

  it("ville unique écrite avec abréviation", () => {
    expect(trouverMrcPourVille("ST-PROSPER (M)")).toMatchObject({ statut: "unique" })
  })

  it("ville-territoire rattachée à elle-même", () => {
    expect(trouverMrcPourVille("Lévis").mrc).toBe("Lévis")
    expect(trouverMrcPourVille("Montréal").mrc).toBe("Montréal")
  })

  it("entrée vide : absent", () => {
    expect(trouverMrcPourVille("")).toMatchObject({ statut: "absent", mrc: null })
    expect(trouverMrcPourVille("   ")).toMatchObject({ statut: "absent", mrc: null })
  })
})

describe("trouverMrcPourVille : homonymes", () => {
  it("homonyme sans indice : ambigu, aucune MRC imposée, candidats listés", () => {
    expect(trouverMrcPourVille("ST-SEBASTIEN")).toMatchObject({ statut: "ambigu", mrc: null, candidats: ["Le Granit", "Le Haut-Richelieu"] })
    expect(trouverMrcPourVille("ST-SEBASTIEN (M)")).toMatchObject({ statut: "ambigu", mrc: null })
  })

  it("homonyme départagé par un indice qui nomme la MRC", () => {
    expect(trouverMrcPourVille("ST-SEBASTIEN (LE GRANIT)")).toMatchObject({ statut: "par-indice", mrc: "Le Granit" })
  })

  it("homonyme départagé par un indice qui nomme la MRC, sans code de statut", () => {
    expect(trouverMrcPourVille("ST-SEBASTIEN (LE HAUT-RICHELIEU)")).toMatchObject({ statut: "par-indice", mrc: "Le Haut-Richelieu" })
  })

  it("indice qui ne correspond à aucune MRC : reste ambigu", () => {
    expect(trouverMrcPourVille("ST-SEBASTIEN (QUELQUE CHOSE)").statut).toBe("ambigu")
  })

  it("indice qui nomme une ancienne MRC fusionnée : reste ambigu (cas réel)", () => {
    // « (DORCHESTER) » est l'ancien nom de La Nouvelle-Beauce : l'indice ne départage pas.
    expect(trouverMrcPourVille("ST-ISIDORE (M) (DORCHESTER)").statut).toBe("ambigu")
  })

  it.fails("indice abrégé « LAC ST-JEAN » devrait départager Saint-Stanislas (cas réel, non résolu)", () => {
    expect(trouverMrcPourVille("ST-STANISLAS (LAC ST-JEAN)")).toMatchObject({ statut: "par-indice" })
  })

  it.fails("homonyme dont un candidat n'a pas de MRC devrait choisir le candidat rattaché (cas réel, non résolu)", () => {
    // Lac-Simon : un candidat sans MRC (TNO ou équivalent) et un candidat dans la MRC de Papineau.
    expect(trouverMrcPourVille("LAC-SIMON")).toMatchObject({ statut: "unique", mrc: "Papineau" })
  })
})

describe("trouverMrcPourVille : noms tronqués par l'export", () => {
  it("nom tronqué à 30 caractères, reconnu par préfixe", () => {
    const r = trouverMrcPourVille("STE-CATHERINE-DE-LA-JACQUES-CA")
    expect(r).toMatchObject({ statut: "par-prefixe", mrc: "La Jacques-Cartier" })
  })

  it("nom court non tronqué : pas de rapprochement par préfixe", () => {
    expect(trouverMrcPourVille("STE-HELENE").statut).not.toBe("par-prefixe")
  })
})

describe("trouverMrcPourVille : absences", () => {
  it.each(["ST-ANGES", "ST-ANDRE", "COURCELLES", "LA MORANDIERE", "VILLE INEXISTANTE XYZ"])("%s introuvable ou ambigu, jamais une MRC inventée", (ville) => {
    const r = trouverMrcPourVille(ville)
    if (r.statut === "absent" || r.statut === "ambigu") expect(r.mrc).toBeNull()
  })
})
