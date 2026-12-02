// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest"
import { render, fireEvent, screen, waitFor } from "@testing-library/react"

const listHistorique = vi.hoisted(() => vi.fn())
vi.mock("@/server/actions/historique", () => ({ listHistorique }))

import { HistoriqueBouton } from "@/components/historique/historique-bouton"

const cible = { type: "transaction" as const, id: "tx-1" }

beforeEach(() => {
  listHistorique.mockReset()
  listHistorique.mockResolvedValue({ ok: true, entrees: [] })
})

describe("HistoriqueBouton", () => {
  it("un premier clic ouvre le panneau et charge l'historique", async () => {
    render(<HistoriqueBouton cible={cible} titre="30420525" />)
    fireEvent.click(screen.getByRole("button", { name: /historique/i }))
    expect(screen.getByRole("dialog")).toBeTruthy()
    await waitFor(() => expect(screen.queryByText(/Chargement/)).toBeNull())
    expect(screen.getByText("Aucune modification enregistrée.")).toBeTruthy()
  })

  it("un second clic ferme le panneau, sans « Chargement... » bloqué", async () => {
    render(<HistoriqueBouton cible={cible} titre="30420525" />)
    const bouton = screen.getByRole("button", { name: /historique/i })
    fireEvent.click(bouton)
    await waitFor(() => expect(screen.queryByText(/Chargement/)).toBeNull())
    fireEvent.click(bouton)
    expect(screen.queryByRole("dialog")).toBeNull()
    expect(screen.queryByText(/Chargement/)).toBeNull()
  })

  it("rouvrir après fermeture recharge l'historique", async () => {
    render(<HistoriqueBouton cible={cible} titre="30420525" />)
    const bouton = screen.getByRole("button", { name: /historique/i })
    fireEvent.click(bouton)
    await waitFor(() => expect(listHistorique).toHaveBeenCalledTimes(1))
    fireEvent.click(bouton)
    fireEvent.click(bouton)
    await waitFor(() => expect(listHistorique).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(screen.queryByText(/Chargement/)).toBeNull())
    expect(screen.getByRole("dialog")).toBeTruthy()
  })
})
