"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Modal } from "@/components/modal"
import { supprimerDossier } from "@/server/actions/dossier"
import { notifyPaniersChanged, useCurrentPanier } from "@/components/current-panier-context"

/** Supprime le dossier et ses paniers après confirmation (suppression logique : restaurable depuis « Éléments supprimés »). */
export function DossierDeleteButton({ dossierId, numero }: { dossierId: string; numero: string }) {
  const router = useRouter()
  const { forgetDossier } = useCurrentPanier()
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleDelete() {
    setDeleting(true)
    setError(null)
    const res = await supprimerDossier(dossierId)
    if (!res.ok) {
      setDeleting(false)
      setError(res.error)
      return
    }
    forgetDossier(dossierId)
    notifyPaniersChanged()
    router.push("/dossiers")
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
        Supprimer le dossier
      </Button>

      {confirmOpen && (
        <Modal title="Supprimer le dossier ?" onClose={() => !deleting && setConfirmOpen(false)}>
          <p className="text-sm text-muted-foreground">
            Le dossier « {numero} » et tous ses paniers seront retirés des listes. Les transactions ne sont pas
            supprimées. Vous pourrez restaurer le dossier et ses paniers depuis « Éléments supprimés ».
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
