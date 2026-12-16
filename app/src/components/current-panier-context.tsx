"use client"

import { createContext, useCallback, useContext, useMemo, useSyncExternalStore, type ReactNode } from "react"
import {
  CURRENT_PANIER_STORAGE_KEY,
  parseCurrentPanier,
  readCurrentPanierRaw,
  saveCurrentPanier,
  type CurrentPanier,
} from "@/lib/current-panier"

/** Événement local : les changements faits dans cet onglet sont notifiés aux abonnés (le stockage ne le fait pas). */
const CHANGE_EVENT = "evagri:current-panier-change"

/** Événement : la liste des paniers a changé (création ou suppression) ; la barre horizontale la recharge. */
export const PANIERS_CHANGED_EVENT = "evagri:paniers-changed"

export function notifyPaniersChanged() {
  window.dispatchEvent(new Event(PANIERS_CHANGED_EVENT))
}

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange)
  window.addEventListener(CHANGE_EVENT, onChange)
  return () => {
    window.removeEventListener("storage", onChange)
    window.removeEventListener(CHANGE_EVENT, onChange)
  }
}

type CurrentPanierContextValue = {
  current: CurrentPanier | null
  chooseDossier: (dossier: { id: string; numeroDossier: string }) => void
  choosePanier: (panier: { id: string; nom: string }) => void
  /** Vide le panier courant s'il s'agit de celui qui vient d'être supprimé. */
  forgetPanier: (panierId: string) => void
  /** Vide dossier et panier courants s'ils appartiennent au dossier qui vient d'être supprimé. */
  forgetDossier: (dossierId: string) => void
  /** Fixe dossier et panier courants d'un coup (ouverture d'une page dossier ou panier). */
  selectContext: (context: CurrentPanier) => void
}

const CurrentPanierContext = createContext<CurrentPanierContextValue | undefined>(undefined)

/**
 * Dossier et panier courants, partagés par la barre latérale (sélecteurs) et la boîte « Ajouter au panier ».
 * Lus depuis le stockage du navigateur via useSyncExternalStore : rendu serveur sans contexte, puis mise à jour
 * après hydratation, sans désynchronisation.
 */
export function CurrentPanierProvider({ children }: { children: ReactNode }) {
  const raw = useSyncExternalStore(subscribe, readCurrentPanierRaw, () => null)
  const current = useMemo(() => parseCurrentPanier(raw), [raw])

  const write = useCallback((next: CurrentPanier | null) => {
    saveCurrentPanier(next)
    window.dispatchEvent(new Event(CHANGE_EVENT))
  }, [])

  const chooseDossier = useCallback(
    (dossier: { id: string; numeroDossier: string }) => {
      // Changer de dossier vide le panier : il appartenait à l'ancien dossier.
      write({ dossierId: dossier.id, dossierNumero: dossier.numeroDossier, panierId: "" })
    },
    [write]
  )

  const choosePanier = useCallback(
    (panier: { id: string; nom: string }) => {
      if (!current) return
      write({ ...current, panierId: panier.id, panierNom: panier.nom })
    },
    [current, write]
  )

  const forgetPanier = useCallback(
    (panierId: string) => {
      if (!current || current.panierId !== panierId) return
      write({ dossierId: current.dossierId, dossierNumero: current.dossierNumero, panierId: "" })
    },
    [current, write]
  )

  const forgetDossier = useCallback(
    (dossierId: string) => {
      if (!current || current.dossierId !== dossierId) return
      write(null)
    },
    [current, write]
  )

  const selectContext = useCallback((next: CurrentPanier) => write(next), [write])

  const value = useMemo(
    () => ({ current, chooseDossier, choosePanier, forgetPanier, forgetDossier, selectContext }),
    [current, chooseDossier, choosePanier, forgetPanier, forgetDossier, selectContext]
  )

  return <CurrentPanierContext.Provider value={value}>{children}</CurrentPanierContext.Provider>
}

export function useCurrentPanier(): CurrentPanierContextValue {
  const value = useContext(CurrentPanierContext)
  if (!value) throw new Error("useCurrentPanier doit être utilisé dans CurrentPanierProvider")
  return value
}

export { CURRENT_PANIER_STORAGE_KEY }
