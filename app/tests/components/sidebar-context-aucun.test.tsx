// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from "vitest"
import { render, screen, fireEvent, act, waitFor } from "@testing-library/react"

vi.mock("@/server/actions/dossier", () => ({
  listDossiers: vi.fn(async () => [{ id: "dos-1", numeroDossier: "26-001" }]),
  listPaniersForDossier: vi.fn(async () => [{ id: "pan-1", nom: "P1", dossierId: "dos-1" }]),
}))

import { CurrentPanierProvider, useCurrentPanier } from "@/components/current-panier-context"
import { SidebarContext } from "@/components/sidebar-context"
import { saveCurrentPanier, readCurrentPanierRaw } from "@/lib/current-panier"

function Probe() {
  const { current } = useCurrentPanier()
  return <span data-testid="courant">{current ? `${current.dossierId}/${current.panierId}` : "aucun"}</span>
}

function rendre() {
  return render(
    <CurrentPanierProvider>
      <SidebarContext />
      <Probe />
    </CurrentPanierProvider>
  )
}

describe("sélecteurs de la barre du haut : option « Aucun »", () => {
  beforeEach(() => {
    window.localStorage.clear()
    saveCurrentPanier({ dossierId: "dos-1", dossierNumero: "26-001", panierId: "pan-1", panierNom: "P1" })
  })

  it("« Aucun panier » vide le panier et garde le dossier", async () => {
    rendre()
    await waitFor(() => expect(screen.getByRole("option", { name: "P1" })).toBeTruthy())
    act(() => fireEvent.change(screen.getByLabelText("Panier courant"), { target: { value: "" } }))
    expect(screen.getByTestId("courant").textContent).toBe("dos-1/")
  })

  it("« Aucun dossier » vide dossier et panier", async () => {
    rendre()
    await waitFor(() => expect(screen.getByRole("option", { name: "26-001" })).toBeTruthy())
    act(() => fireEvent.change(screen.getByLabelText("Dossier courant"), { target: { value: "" } }))
    expect(screen.getByTestId("courant").textContent).toBe("aucun")
    expect(readCurrentPanierRaw()).toBeNull()
  })

  it("un dossier courant absent de la liste reste affiché avec son numéro, sans être vidé", async () => {
    window.localStorage.clear()
    saveCurrentPanier({ dossierId: "dos-9", dossierNumero: "26-009", panierId: "", panierNom: "" })
    rendre()
    await waitFor(() => expect(screen.getByRole("option", { name: "26-001" })).toBeTruthy())
    const select = screen.getByLabelText("Dossier courant") as HTMLSelectElement
    expect(select.value).toBe("dos-9")
    expect(screen.getByRole("option", { name: "26-009" })).toBeTruthy()
    expect(screen.getByTestId("courant").textContent).toBe("dos-9/")
  })
})
