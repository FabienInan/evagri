"use client"

import { useEffect, useState } from "react"
import { listDossiers, listPaniersForDossier } from "@/server/actions/dossier"
import { PANIERS_CHANGED_EVENT, useCurrentPanier } from "@/components/current-panier-context"
import type { SerializedDossier, SerializedPanier } from "@/serializers/dossier.serializer"
import { selectStyle } from "@/lib/select-style"
import { FolderOpen, ListChecks } from "lucide-react"

const SELECT_CLASS =
  "h-8 w-40 min-w-0 truncate rounded-md border-0 bg-transparent text-sm font-medium text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"

/**
 * Dossier et panier courants, dans la barre horizontale du haut : c'est là qu'on choisit le panier où « Ajouter au
 * panier » ajoute les transactions. Deux sélecteurs : le panier ne propose que les paniers du dossier choisi.
 */
export function SidebarContext() {
  const { current, chooseDossier, choosePanier, forgetDossier, forgetPanier } = useCurrentPanier()
  const [dossiers, setDossiers] = useState<SerializedDossier[]>([])
  const [paniers, setPaniers] = useState<SerializedPanier[]>([])
  // Incrémenté à chaque création ou suppression de panier : relance le chargement des paniers.
  const [paniersVersion, setPaniersVersion] = useState(0)
  const dossierId = current?.dossierId ?? ""
  const panierId = current?.panierId ?? ""

  useEffect(() => {
    let cancelled = false
    listDossiers().then((data) => {
      if (!cancelled) setDossiers(data)
    })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    const onChanged = () => setPaniersVersion((v) => v + 1)
    window.addEventListener(PANIERS_CHANGED_EVENT, onChanged)
    return () => window.removeEventListener(PANIERS_CHANGED_EVENT, onChanged)
  }, [])

  useEffect(() => {
    if (!dossierId) return
    let cancelled = false
    listPaniersForDossier(dossierId).then((data) => {
      if (!cancelled) setPaniers(data)
    })
    return () => {
      cancelled = true
    }
  }, [dossierId, paniersVersion])

  // Les paniers affichés appartiennent au dossier courant (évite de montrer ceux de l'ancien dossier).
  const paniersDuDossier = paniers.filter((p) => p.dossierId === dossierId)

  // Le dossier ou le panier courant peut être absent des listes chargées (supprimé ailleurs, ou créé après le
  // chargement) : on l'affiche tout de même, sinon le menu montrerait une valeur fausse. Il n'est jamais vidé ici.
  const dossierAbsent = !!current && !dossiers.some((d) => d.id === dossierId)
  const panierAbsent = !!current && !!panierId && !paniersDuDossier.some((p) => p.id === panierId)

  return (
    <div className="flex min-w-0 items-stretch divide-x divide-border overflow-hidden rounded-lg border border-border bg-card shadow-sm">
      <label className="flex min-w-0 items-center gap-2 px-3 py-1">
        <FolderOpen className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span className="shrink-0 text-xs font-medium text-muted-foreground">Dossier</span>
        <select
          style={selectStyle("0.25rem", "1.75rem")}
          aria-label="Dossier courant"
          className={SELECT_CLASS}
          value={dossierId}
          onChange={(e) => {
            // « Aucun dossier » : vide le dossier courant (et donc le panier).
            if (!e.target.value) {
              if (current) forgetDossier(current.dossierId)
              return
            }
            const dossier = dossiers.find((d) => d.id === e.target.value)
            if (dossier) chooseDossier({ id: dossier.id, numeroDossier: dossier.numeroDossier })
          }}
        >
          <option value="">Aucun dossier</option>
          {dossierAbsent && current && (
            <option key={current.dossierId} value={current.dossierId}>
              {current.dossierNumero ?? current.dossierId}
            </option>
          )}
          {dossiers.map((d) => (
            <option key={d.id} value={d.id}>
              {d.numeroDossier}
            </option>
          ))}
        </select>
      </label>

      <label className="flex min-w-0 items-center gap-2 px-3 py-1">
        <ListChecks className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span className="shrink-0 text-xs font-medium text-muted-foreground">Panier</span>
        <select
          style={selectStyle("0.25rem", "1.75rem")}
          aria-label="Panier courant"
          className={SELECT_CLASS}
          value={panierId}
          disabled={!dossierId}
          onChange={(e) => {
            // « Aucun panier » : vide le panier courant, le dossier reste choisi.
            if (!e.target.value) {
              if (current) forgetPanier(current.panierId)
              return
            }
            const panier = paniersDuDossier.find((p) => p.id === e.target.value)
            if (panier) choosePanier({ id: panier.id, nom: panier.nom })
          }}
        >
          <option value="">Aucun panier</option>
          {panierAbsent && current && (
            <option key={current.panierId} value={current.panierId}>
              {current.panierNom ?? current.panierId}
            </option>
          )}
          {paniersDuDossier.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nom}
            </option>
          ))}
        </select>
      </label>
    </div>
  )
}
