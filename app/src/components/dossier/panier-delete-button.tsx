"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Modal } from "@/components/modal"
import { deletePanier } from "@/server/actions/dossier"
import { notifyPaniersChanged, useCurrentPanier } from "@/components/current-panier-context"

/** Supprime le panier (restaurable) après confirmation, puis renvoie vers le dossier. Les transactions sont conservées. */
export function PanierDeleteButton({ panierId, nom }: { panierId: string; nom: string }) {
  const router = useRouter()
  const { forgetPanier } = useCurrentPanier()
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleDelete() {
    setDeleting(true)
    setError(null)
    const res = await deletePanier(panierId)
    if (!res.ok) {
      setDeleting(false)
      setError(res.error)
      return
    }
    forgetPanier(panierId)
    notifyPaniersChanged()
    router.push(`/dossiers/${res.dossierId}`)
  }

  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        className="h-8 gap-2 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive"
        onClick={() => {
          setError(null)
          setConfirmOpen(true)
        }}
      >
        <Trash2 className="h-4 w-4" />
        Supprimer le panier
      </Button>

      {confirmOpen && (
        <Modal title="Supprimer le panier ?" onClose={() => !deleting && setConfirmOpen(false)}>
          <p className="text-sm text-muted-foreground">
            Le panier « {nom} » sera retiré de la liste. Ses transactions ne sont pas supprimées. Vous pourrez le
            restaurer depuis « Éléments supprimés ».
          </p>
          {error && <p className="text-sm text-destructive">{error}</p>}
          <div className="flex justify-end gap-2 pt-1">
            <Button variant="secondary" size="sm" onClick={() => setConfirmOpen(false)} disabled={deleting}>
              Annuler
            </Button>
            <Button variant="destructive" size="sm" onClick={() => void handleDelete()} disabled={deleting}>
              {deleting ? "Suppression…" : "Supprimer"}
            </Button>
          </div>
        </Modal>
      )}
    </>
  )
}
