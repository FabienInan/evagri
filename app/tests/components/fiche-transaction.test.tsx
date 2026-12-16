// Business-logic tests: authorization is covered by tests/server/zones-guards.test.ts, so every zone is granted here.
vi.mock("@/lib/session", () => ({
  // The test organisation is the one the test sets in DEFAULT_ORGANISATION_ID.
  verifierZone: async () => ({ ok: true, utilisateur: { id: "test-user", organisationId: process.env.DEFAULT_ORGANISATION_ID } }),
  utilisateurPourZone: async () => ({ id: "test-user", organisationId: process.env.DEFAULT_ORGANISATION_ID }),
  exigerZonePage: async () => ({ organisationId: process.env.DEFAULT_ORGANISATION_ID }),
  zonesDeLUtilisateur: async () => ["evaluation", "configuration", "administration"],
}))

// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest"
import { render, fireEvent, screen, waitFor } from "@testing-library/react"
import type { ReactElement } from "react"

const saveFiche = vi.fn().mockResolvedValue({ ok: true })
const setFicheStatut = vi.fn().mockResolvedValue({ ok: true })
vi.mock("@/server/actions/fiche", () => ({
  saveFiche: (...args: unknown[]) => saveFiche(...args),
  setFicheStatut: (...args: unknown[]) => setFicheStatut(...args),
}))
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }))
// Panier courant : aucun panier choisi par défaut, donc « Ajouter au panier » est grisé.
vi.mock("@/server/actions/dossier", () => ({
  getPanierTransactionIds: vi.fn().mockResolvedValue([]),
  removeTransactionFromPanier: vi.fn().mockResolvedValue({ ok: true }),
  addTransactionsToPanier: vi.fn().mockResolvedValue({ ok: true, added: 1 }),
}))

import { FicheTransactionClient } from "@/components/fiche/fiche-transaction"
import { CurrentPanierProvider } from "@/components/current-panier-context"
import type { SerializedFiche } from "@/serializers/fiche.serializer"
import type { ChampEnrichissableConfig } from "@/types/champ"

function renderFiche(ui: ReactElement) {
  return render(<CurrentPanierProvider>{ui}</CurrentPanierProvider>)
}

function champ(overrides: Partial<ChampEnrichissableConfig>): ChampEnrichissableConfig {
  return {
    id: "c1",
    codeMachine: "observations",
    nomAffichage: "Observations",
    typeDonnees: "TEXTE",
    nature: "SAISISSABLE",
    unite: "N/A",
    plageMin: null,
    plageMax: null,
    optionsListe: null,
    regleCalcul: null,
    applicableATypes: [],
    ordreAffichage: 0,
    estAffiche: true,
    estObligatoire: false,
    typeFiltreRecommande: null,
    estLectureSeule: false,
    actif: true,
    ...overrides,
  }
}

function fiche(overrides: Partial<SerializedFiche> = {}): SerializedFiche {
  const c = champ({})
  return {
    id: "t1",
    statut: "NON_ANALYSEE",
    fields: { numero_inscription: "28780582" },
    latitude: null,
    longitude: null,
    importationId: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    champs: [c],
    sections: [{ id: "s1", nom: "Section 1", ordre: 0, champs: [c.id] }],
    typologies: [],
    documents: [],
    mode: "edition",
    ...overrides,
  }
}

describe("FicheTransactionClient — enregistrement", () => {
  beforeEach(() => {
    saveFiche.mockClear()
    setFicheStatut.mockClear()
  })

  it("sends the typed value to saveFiche when Enregistrer is clicked", async () => {
    renderFiche(<FicheTransactionClient fiche={fiche()} navigation={null} detailQuery="" />)

    const input = screen.getByRole("textbox")
    fireEvent.change(input, { target: { value: "hello" } })
    fireEvent.click(screen.getByRole("button", { name: /Enregistrer/i }))

    await waitFor(() => expect(saveFiche).toHaveBeenCalledTimes(1))
    const arg = saveFiche.mock.calls[0][0] as { valeurs: Record<string, unknown> }
    expect(arg.valeurs.observations).toBe("hello")
  })

  it("still sends the value when the field never fired a blur", async () => {
    renderFiche(<FicheTransactionClient fiche={fiche()} navigation={null} detailQuery="" />)
    const input = screen.getByRole("textbox")
    fireEvent.change(input, { target: { value: "without-blur" } })
    // no blur
    fireEvent.click(screen.getByRole("button", { name: /Enregistrer/i }))
    await waitFor(() => expect(saveFiche).toHaveBeenCalledTimes(1))
    const arg = saveFiche.mock.calls[0][0] as { valeurs: Record<string, unknown> }
    expect(arg.valeurs.observations).toBe("without-blur")
  })

  it("surfaces a blocking validation error under the offending field", async () => {
    saveFiche.mockResolvedValueOnce({
      ok: false,
      error: "bloqué",
      errors: [{ code: "V-OBLIG", champ: "observations", message: "Le champ « Observations » est obligatoire." }],
    })
    renderFiche(<FicheTransactionClient fiche={fiche()} navigation={null} detailQuery="" />)
    fireEvent.click(screen.getByRole("button", { name: /Enregistrer/i }))
    expect(await screen.findByText("Le champ « Observations » est obligatoire.")).toBeTruthy()
  })
})

describe("FicheTransactionClient — réouverture", () => {
  beforeEach(() => {
    saveFiche.mockClear()
    setFicheStatut.mockClear()
  })

  it("repasses an analysed fiche to Non analysée after confirmation", async () => {
    renderFiche(
      <FicheTransactionClient
        fiche={fiche({ statut: "ANALYSEE", mode: "consultation" })}
        navigation={null}
        detailQuery=""
      />
    )

    fireEvent.click(screen.getByRole("button", { name: "Rouvrir" }))
    expect(screen.getByRole("heading", { name: "Rouvrir la transaction ?" })).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: "Confirmer la réouverture" }))

    await waitFor(() => expect(setFicheStatut).toHaveBeenCalledWith("t1", "NON_ANALYSEE"))
  })

  it("does not change the status when the confirmation is cancelled", async () => {
    renderFiche(
      <FicheTransactionClient
        fiche={fiche({ statut: "ANALYSEE", mode: "consultation" })}
        navigation={null}
        detailQuery=""
      />
    )

    fireEvent.click(screen.getByRole("button", { name: "Rouvrir" }))
    fireEvent.click(screen.getByRole("button", { name: "Annuler" }))

    expect(screen.queryByRole("heading", { name: "Rouvrir la transaction ?" })).toBeNull()
    expect(setFicheStatut).not.toHaveBeenCalled()
  })
})
