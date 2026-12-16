"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { ChevronRight, RotateCcw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { restaurerDossier, restaurerPanier } from "@/server/actions/dossier"

export type DossierSupprime = {
  id: string
  numeroDossier: string
  nom: string | null
  dateSuppression: string | null
  nbPaniers: number
}

export type PanierSupprime = {
  id: string
  nom: string
  dossierNumero: string
  dateSuppression: string | null
  nbTransactions: number
}

function formatDate(iso: string | null): string {
  if (!iso) return "—"
  return new Date(iso).toLocaleDateString("fr-CA", { day: "numeric", month: "long", year: "numeric" })
}

/** Liste des dossiers et paniers supprimés, avec restauration. Restaurer un dossier restaure aussi ses paniers supprimés avec lui. */
export function ElementsSupprimesClient({
  dossiers,
  paniers,
}: {
  dossiers: DossierSupprime[]
  paniers: PanierSupprime[]
}) {
  const router = useRouter()
  const [erreur, setErreur] = useState<string | null>(null)
  const [enCours, setEnCours] = useState<string | null>(null)

  async function restaurer(cle: string, action: () => Promise<{ ok: true } | { ok: false; error: string }>) {
    setEnCours(cle)
    setErreur(null)
    const res = await action()
    setEnCours(null)
    if (!res.ok) {
      setErreur(res.error)
      return
    }
    router.refresh()
  }

  const vide = dossiers.length === 0 && paniers.length === 0

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Link href="/dossiers" className="hover:text-foreground">
          Dossiers
        </Link>
        <ChevronRight className="h-4 w-4" />
        <span className="text-foreground">Éléments supprimés</span>
      </div>

      {erreur && <p className="text-sm text-destructive">{erreur}</p>}

      {vide && <p className="text-sm text-muted-foreground">Aucun dossier ni panier supprimé.</p>}

      {dossiers.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-sm font-semibold text-foreground">Dossiers supprimés</h2>
          <Card className="gap-0 overflow-hidden p-0 pb-0">
            <ul className="divide-y divide-border">
              {dossiers.map((d) => (
                <li key={d.id} className="flex items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-foreground">
                      {d.numeroDossier}
                      {d.nom ? ` · ${d.nom}` : ""}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Supprimé le {formatDate(d.dateSuppression)} · {d.nbPaniers} panier{d.nbPaniers > 1 ? "s" : ""}
                    </p>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    className="gap-2"
                    disabled={enCours !== null}
                    onClick={() => void restaurer(`dossier:${d.id}`, () => restaurerDossier(d.id))}
                  >
                    <RotateCcw className="h-4 w-4" />
                    {enCours === `dossier:${d.id}` ? "Restauration…" : "Restaurer"}
                  </Button>
                </li>
              ))}
            </ul>
          </Card>
        </section>
      )}

      {paniers.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-sm font-semibold text-foreground">Paniers supprimés</h2>
          <Card className="gap-0 overflow-hidden p-0 pb-0">
            <ul className="divide-y divide-border">
              {paniers.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-foreground">{p.nom}</p>
                    <p className="text-xs text-muted-foreground">
                      Dossier {p.dossierNumero} · Supprimé le {formatDate(p.dateSuppression)} · {p.nbTransactions}{" "}
                      transaction{p.nbTransactions > 1 ? "s" : ""}
                    </p>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    className="gap-2"
                    disabled={enCours !== null}
                    onClick={() => void restaurer(`panier:${p.id}`, () => restaurerPanier(p.id))}
                  >
                    <RotateCcw className="h-4 w-4" />
                    {enCours === `panier:${p.id}` ? "Restauration…" : "Restaurer"}
                  </Button>
                </li>
              ))}
            </ul>
          </Card>
        </section>
      )}
    </div>
  )
}
