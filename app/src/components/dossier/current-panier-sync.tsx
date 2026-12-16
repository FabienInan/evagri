"use client"

import { useEffect } from "react"
import { useCurrentPanier } from "@/components/current-panier-context"

/**
 * Met à jour le dossier (et le panier) courants de la barre horizontale d'après la page affichée : ouvrir un dossier
 * ou un panier, par un lien quelconque, le rend courant. Sans panier (page dossier), le panier courant est gardé
 * s'il appartient déjà à ce dossier, sinon il est vidé.
 */
export function CurrentPanierSync({
  dossier,
  panier,
}: {
  dossier: { id: string; numeroDossier: string }
  panier?: { id: string; nom: string }
}) {
  const { current, selectContext } = useCurrentPanier()
  const memeDossier = current?.dossierId === dossier.id
  const panierId = panier ? panier.id : memeDossier ? (current?.panierId ?? "") : ""
  const panierNom = panier ? panier.nom : memeDossier && current?.panierId === panierId ? current?.panierNom : undefined

  useEffect(() => {
    const dejaCourant =
      current?.dossierId === dossier.id &&
      current.dossierNumero === dossier.numeroDossier &&
      current.panierId === panierId &&
      current.panierNom === panierNom
    if (dejaCourant) return
    selectContext({ dossierId: dossier.id, dossierNumero: dossier.numeroDossier, panierId, panierNom })
  }, [current, dossier.id, dossier.numeroDossier, panierId, panierNom, selectContext])

  return null
}
