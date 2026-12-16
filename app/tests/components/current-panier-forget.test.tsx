// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from "vitest"
import { render, screen, fireEvent, act } from "@testing-library/react"
import { CurrentPanierProvider, useCurrentPanier } from "@/components/current-panier-context"
import { saveCurrentPanier, readCurrentPanierRaw } from "@/lib/current-panier"

function Probe() {
  const { current, forgetDossier, forgetPanier } = useCurrentPanier()
  return (
    <div>
      <span data-testid="courant">{current ? `${current.dossierId}/${current.panierId}` : "aucun"}</span>
      <button onClick={() => forgetDossier("dos-1")}>oublier-dossier-1</button>
      <button onClick={() => forgetDossier("dos-2")}>oublier-dossier-2</button>
      <button onClick={() => forgetPanier("pan-1")}>oublier-panier-1</button>
    </div>
  )
}

function rendre() {
  return render(
    <CurrentPanierProvider>
      <Probe />
    </CurrentPanierProvider>
  )
}

describe("oubli du dossier ou du panier supprimé", () => {
  beforeEach(() => {
    window.localStorage.clear()
    saveCurrentPanier({ dossierId: "dos-1", dossierNumero: "26-001", panierId: "pan-1", panierNom: "P1" })
  })

  it("forgetDossier vide le contexte quand le dossier courant est supprimé", () => {
    rendre()
    act(() => fireEvent.click(screen.getByText("oublier-dossier-1")))
    expect(screen.getByTestId("courant").textContent).toBe("aucun")
    expect(readCurrentPanierRaw()).toBeNull()
  })

  it("forgetDossier ne touche pas au contexte pour un autre dossier", () => {
    rendre()
    act(() => fireEvent.click(screen.getByText("oublier-dossier-2")))
    expect(screen.getByTestId("courant").textContent).toBe("dos-1/pan-1")
  })

  it("forgetPanier vide le panier courant mais garde le dossier", () => {
    rendre()
    act(() => fireEvent.click(screen.getByText("oublier-panier-1")))
    expect(screen.getByTestId("courant").textContent).toBe("dos-1/")
  })
})
