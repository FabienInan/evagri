"use client"

import { HistoriqueBouton } from "@/components/historique/historique-bouton"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { useCurrentPanier } from "@/components/current-panier-context"
import { getPanierTransactionIds, removeTransactionFromPanier } from "@/server/actions/dossier"
import Link from "next/link"
import { ChevronLeft, ChevronRight, ShoppingBasket } from "lucide-react"
import { FicheActions, FicheHeader } from "@/components/fiche/fiche-header"
import { SectionCard } from "@/components/fiche/section-card"
import { FieldControl } from "@/components/fiche/field-control"
import { FieldValue } from "@/components/fiche/field-value"
import { IndicateursPanel } from "@/components/fiche/indicateurs-panel"
import { DocumentsPanel } from "@/components/fiche/documents-panel"
import { AddToPanierDialog } from "@/components/dossier/add-to-panier-dialog"
import { Modal } from "@/components/modal"
import { Button, buttonVariants } from "@/components/ui/button"
import { saveFiche, setFicheStatut, type FicheFieldError } from "@/server/actions/fiche"
import {
  TYPE_TRANSACTION_CODE,
  buildFicheViewModel,
  champsPerdusAuChangementDeType,
  resolveTypeTransaction,
  withInitialValues,
  withRecomputedIndicateurs,
  type FicheValeur,
} from "@/lib/fiche"
import type { SerializedFiche } from "@/serializers/fiche.serializer"
import type { TransactionNavigation } from "@/types/transaction"
import type { ChampEnrichissableConfig } from "@/types/champ"

export function FicheTransactionClient({
  fiche,
  navigation,
  detailQuery,
  retourPanierHref = null,
}: {
  fiche: SerializedFiche
  /** Voisins dans la liste affichée ; null quand la fiche est ouverte hors de cette liste. */
  navigation: TransactionNavigation | null
  /** Query string à conserver pour rester dans la même liste et le même tri. */
  detailQuery: string
  /** Liste du panier d'où la fiche a été ouverte : lien de retour vers cette liste. Null hors panier. */
  retourPanierHref?: string | null
}) {
  const router = useRouter()
  const mode = fiche.mode
  const isEdition = mode === "edition"

  // Pre-filling only in edition: a consultation shows exactly what is stored.
  const [valeurs, setValeurs] = useState<Record<string, FicheValeur>>(() =>
    isEdition ? withInitialValues(fiche.champs, fiche.fields) : withRecomputedIndicateurs(fiche.champs, fiche.fields)
  )
  const [typeCode, setTypeCode] = useState<string | null>(() => {
    const current = resolveTypeTransaction(fiche.fields[TYPE_TRANSACTION_CODE] ?? null, fiche.typologies)
    return current?.code ?? null
  })
  const [saving, setSaving] = useState(false)
  // actionError: échec sans détail par champ (panne, données invalides) ; fieldErrors: violations des
  // règles bloquantes, chacune rattachée à un champ (ou à la fiche quand champ est null).
  const [actionError, setActionError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<FicheFieldError[]>([])
  const [addToPanierOpen, setAddToPanierOpen] = useState(false)
  // Panier courant et ses transactions : le bouton propose d'ajouter ou de retirer la fiche selon son appartenance.
  const { current } = useCurrentPanier()
  const panierId = current?.panierId ?? ""
  const [panierCharge, setPanierCharge] = useState<{ panierId: string; ids: Set<string> } | null>(null)
  const [retraitEnCours, setRetraitEnCours] = useState(false)
  const [panierError, setPanierError] = useState<string | null>(null)

  useEffect(() => {
    if (!panierId) return
    let cancelled = false
    getPanierTransactionIds(panierId).then((ids) => {
      if (!cancelled) setPanierCharge({ panierId, ids: new Set(ids) })
    })
    return () => {
      cancelled = true
    }
  }, [panierId])

  const dansPanier = panierId !== "" && panierCharge?.panierId === panierId && panierCharge.ids.has(fiche.id)

  function majAppartenance(ajoute: boolean) {
    setPanierCharge((prev) => {
      if (!panierId || prev?.panierId !== panierId) return prev
      const ids = new Set(prev.ids)
      if (ajoute) ids.add(fiche.id)
      else ids.delete(fiche.id)
      return { panierId, ids }
    })
  }

  async function handleRemoveFromPanier() {
    if (!panierId) return
    setRetraitEnCours(true)
    setPanierError(null)
    const res = await removeTransactionFromPanier(panierId, fiche.id)
    setRetraitEnCours(false)
    if (!res.ok) {
      setPanierError(res.error)
      return
    }
    majAppartenance(false)
  }

  const [analyseConfirmOpen, setAnalyseConfirmOpen] = useState(false)
  const [reopenConfirmOpen, setReopenConfirmOpen] = useState(false)
  // Avertissements non bloquants (W-001) : l'évaluateur confirme ou corrige avant l'action en attente.
  const [warning, setWarning] = useState<{ items: FicheFieldError[] } | null>(null)
  // Changement de type en attente de confirmation : les champs renseignés qui ne s'appliquent plus perdraient leur valeur.
  const [typeAConfirmer, setTypeAConfirmer] = useState<{ code: string; perdus: ChampEnrichissableConfig[] } | null>(null)

  function confirmWarning() {
    setWarning(null)
    void handleAnalyse(true)
  }

  function goToTransaction(id: string | null) {
    if (id) router.push(`/transactions/${id}${detailQuery}`)
  }

  const viewModel = buildFicheViewModel({
    sections: fiche.sections,
    champs: fiche.champs,
    valeurs,
    typeCode,
  })

  function recompute(nextValeurs: Record<string, FicheValeur>) {
    return withRecomputedIndicateurs(fiche.champs, nextValeurs)
  }

  function handleFieldChange(codeMachine: string, valeur: FicheValeur) {
    setValeurs((prev) => ({ ...prev, [codeMachine]: valeur }))
    // The field is being corrected: drop its error instead of leaving a stale message under it.
    setFieldErrors((prev) => prev.filter((e) => e.champ !== codeMachine))
  }

  function appliquerTypeChange(code: string | null, codesPerdus: string[]) {
    setTypeCode(code)
    if (codesPerdus.length > 0) {
      setValeurs((prev) => {
        const next = { ...prev }
        for (const codeMachine of codesPerdus) delete next[codeMachine]
        return next
      })
    }
    setFieldErrors((prev) => prev.filter((e) => e.champ !== TYPE_TRANSACTION_CODE))
  }

  function handleTypeChange(code: string | null) {
    if (code === typeCode) return
    const perdus = champsPerdusAuChangementDeType(fiche.champs, valeurs, code)
    if (perdus.length > 0 && code) {
      setTypeAConfirmer({ code, perdus })
      return
    }
    appliquerTypeChange(code, [])
  }

  function handleFieldBlur() {
    setValeurs((prev) => recompute(prev))
  }

  function applyActionError(res: { error: string; errors?: FicheFieldError[] }) {
    if (res.errors && res.errors.length > 0) setFieldErrors(res.errors)
    else setActionError(res.error)
  }

  /** Enregistre les valeurs de la fiche, sans validation (celle-ci a lieu à la finalisation). */
  async function persist(): Promise<boolean> {
    setSaving(true)
    setActionError(null)
    setFieldErrors([])
    try {
      const res = await saveFiche({ id: fiche.id, typeTransactionCode: typeCode, valeurs })
      if (!res.ok) {
        applyActionError(res)
        return false
      }
      return true
    } catch {
      setActionError("Échec de l'enregistrement. Réessayez.")
      return false
    } finally {
      setSaving(false)
    }
  }

  async function handleSave() {
    await persist()
  }

  /** Finaliser : enregistre puis passe la transaction à « analysée » (règles bloquantes, puis avertissements). */
  async function handleAnalyse(forcer = false) {
    const saved = await persist()
    if (!saved) return
    setSaving(true)
    try {
      const res = await setFicheStatut(fiche.id, "ANALYSEE", { forcerAvertissements: forcer })
      if (!res.ok && res.avertissements) {
        setWarning({ items: res.avertissements })
        return
      }
      if (!res.ok) applyActionError(res)
    } catch {
      setActionError("Échec du changement de statut. Réessayez.")
    } finally {
      setSaving(false)
    }
  }

  async function handleReopen() {
    setSaving(true)
    setActionError(null)
    setFieldErrors([])
    try {
      const res = await setFicheStatut(fiche.id, "NON_ANALYSEE")
      if (!res.ok) applyActionError(res)
    } catch {
      setActionError("Échec de la réouverture. Réessayez.")
    } finally {
      setSaving(false)
    }
  }

  // First error per champ (the action can return several for one field); the rest go to the banner.
  const errorsByChamp = new Map<string, string>()
  // Messages de fiche (sans champ) : affichés en bas de l'en-tête. Les autres restent sous leur champ.
  const bannerErrors: string[] = []
  for (const e of fieldErrors) {
    if (e.champ) {
      if (!errorsByChamp.has(e.champ)) errorsByChamp.set(e.champ, e.message)
    } else {
      bannerErrors.push(e.message)
    }
  }
  const hasValidationErrors = fieldErrors.length > 0 || actionError !== null

  return (
    <div className="space-y-4">
      {/* Indicateur court : des erreurs de validation existent ; chaque message reste sous son champ. */}
      {hasValidationErrors && (
        <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm font-medium text-destructive">
          Erreurs de validation : corrigez les champs signalés en rouge.
        </p>
      )}

      {/* Barre flottante : Précédent à gauche, les actions au centre, Suivant à droite. Collée en haut de la zone de défilement, à pleine largeur (même motif que la barre d'outils de la liste) :
          elle reste sous les yeux pendant qu'on parcourt la fiche. */}
      <div className="sticky -top-4 lg:-top-6 z-30 -mx-4 -mt-4 lg:-mx-6 lg:-mt-6 border-b border-border bg-card px-4 py-3 shadow-lg lg:px-6">
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
        <div className="justify-self-start">
          {navigation && (
            <Button
              variant="default"
              size="sm"
              className="gap-1"
              aria-label="Transaction précédente"
              title="Transaction précédente"
              disabled={!navigation.prevId}
              onClick={() => goToTransaction(navigation.prevId)}
            >
              <ChevronLeft className="h-4 w-4" />
              Précédent
            </Button>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2">
          {retourPanierHref && (
            <Link
              href={retourPanierHref}
              className={buttonVariants({ variant: "secondary", size: "sm" }) + " gap-2"}
              title="Retour à la liste des transactions du panier"
            >
              <ShoppingBasket className="h-4 w-4" />
              Retour au panier
            </Link>
          )}
          <FicheActions
            mode={mode}
            saving={saving}
            onSave={() => void handleSave()}
            onAnalyse={() => setAnalyseConfirmOpen(true)}
            onReopen={() => setReopenConfirmOpen(true)}
            onAddToPanier={() => setAddToPanierOpen(true)}
            onRemoveFromPanier={() => void handleRemoveFromPanier()}
            dansPanier={dansPanier}
            panierChoisi={panierId !== ""}
            retraitEnCours={retraitEnCours}
          />
          {panierError && <p className="text-sm text-destructive">{panierError}</p>}
          <HistoriqueBouton
            cible={{ type: "transaction", id: fiche.id }}
            titre={`Transaction ${String(fiche.fields.numero_inscription ?? "")}`.trim()}
          />
        </div>

        <div className="justify-self-end">
          {navigation && (
            <Button
              variant="default"
              size="sm"
              className="gap-1"
              aria-label="Transaction suivante"
              title="Transaction suivante"
              disabled={!navigation.nextId}
              onClick={() => goToTransaction(navigation.nextId)}
            >
              Suivant
              <ChevronRight className="h-4 w-4" />
            </Button>
          )}
        </div>
      </div>
      </div>

      <FicheHeader
        fields={fiche.fields}
        mode={mode}
        typologies={fiche.typologies}
        typeCode={typeCode}
        statut={fiche.statut}
        errors={actionError ? [actionError, ...bannerErrors] : bannerErrors}
        typeError={errorsByChamp.get(TYPE_TRANSACTION_CODE) ?? null}
        onTypeChange={handleTypeChange}
      />

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[1fr_320px]">
        <div className="space-y-4">
          {viewModel.mainSections.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Aucune section configurée. Configurez la disposition dans Admin → Champs enrichissables.
            </p>
          ) : (
            viewModel.mainSections.map(({ section, champs }) => (
              <SectionCard key={section.id} title={section.nom}>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {champs.map(({ config, valeur }) =>
                    isEdition ? (
                      <FieldControl
                        key={config.id}
                        champ={config}
                        valeur={valeur}
                        onChange={(v) => handleFieldChange(config.codeMachine, v)}
                        onBlur={handleFieldBlur}
                        disabled={saving}
                        error={errorsByChamp.get(config.codeMachine) ?? null}
                      />
                    ) : (
                      <div key={config.id} className="grid grid-rows-subgrid row-span-3 gap-1.5">
                        <p className="text-xs font-medium text-muted-foreground">
                          {config.nomAffichage}
                          {config.unite !== "N/A" ? ` (${config.unite})` : ""}
                        </p>
                        <FieldValue typeDonnees={config.typeDonnees} valeur={valeur} />
                      </div>
                    )
                  )}
                </div>
              </SectionCard>
            ))
          )}
        </div>

        <div className="lg:sticky lg:top-14">
          <IndicateursPanel indicateurs={viewModel.indicateurs} />
        </div>
      </div>

      <DocumentsPanel
        transactionId={fiche.id}
        documents={fiche.documents}
        readOnly={!isEdition}
      />

      <AddToPanierDialog
        transactionIds={[fiche.id]}
        open={addToPanierOpen}
        onOpenChange={setAddToPanierOpen}
        onAdded={() => {
          majAppartenance(true)
          goToTransaction(navigation?.nextId ?? null)
        }}
      />

      {typeAConfirmer && (
        <Modal
          title="Changer le type de transaction ?"
          onClose={() => setTypeAConfirmer(null)}
        >
          <p className="text-sm text-muted-foreground">
            Les champs suivants ne s&apos;appliquent pas à « {fiche.typologies.find((t) => t.code === typeAConfirmer.code)?.nom ?? typeAConfirmer.code} » :
            leur valeur sera effacée à l&apos;enregistrement.
          </p>
          <ul className="list-disc space-y-1 pl-5 text-sm text-foreground">
            {typeAConfirmer.perdus.map((c) => (
              <li key={c.id}>{c.nomAffichage}</li>
            ))}
          </ul>
          <div className="flex justify-end gap-2 pt-1">
            <Button variant="secondary" size="sm" onClick={() => setTypeAConfirmer(null)}>
              Annuler
            </Button>
            <Button
              variant="destructive"
              size="sm"
              onClick={() => {
                const { code, perdus } = typeAConfirmer
                setTypeAConfirmer(null)
                appliquerTypeChange(code, perdus.map((c) => c.codeMachine))
              }}
            >
              Changer le type
            </Button>
          </div>
        </Modal>
      )}

      {analyseConfirmOpen && (
        <Modal
          title="Passer la transaction à « Analysée » ?"
          onClose={() => setAnalyseConfirmOpen(false)}
        >
          <p className="text-sm text-muted-foreground">
            L&apos;enregistrement et les contrôles bloquants seront exécutés. La transaction passera à
            « Analysée » uniquement si toutes les règles sont respectées.
          </p>
          <div className="flex justify-end gap-2 pt-1">
            <Button variant="secondary" size="sm" onClick={() => setAnalyseConfirmOpen(false)}>
              Annuler
            </Button>
            <Button
              size="sm"
              onClick={() => {
                setAnalyseConfirmOpen(false)
                void handleAnalyse()
              }}
            >
              Confirmer l&apos;analyse
            </Button>
          </div>
        </Modal>
      )}

      {reopenConfirmOpen && (
        <Modal
          title="Rouvrir la transaction ?"
          onClose={() => setReopenConfirmOpen(false)}
        >
          <p className="text-sm text-muted-foreground">
            La transaction repassera à « Non analysée » pour permettre sa correction. Le contributeur
            historique et la date d&apos;analyse sont conservés.
          </p>
          <div className="flex justify-end gap-2 pt-1">
            <Button variant="secondary" size="sm" onClick={() => setReopenConfirmOpen(false)}>
              Annuler
            </Button>
            <Button
              size="sm"
              onClick={() => {
                setReopenConfirmOpen(false)
                void handleReopen()
              }}
            >
              Confirmer la réouverture
            </Button>
          </div>
        </Modal>
      )}

      {warning && (
        <Modal title="Avertissement avant enregistrement" onClose={() => setWarning(null)}>
          <ul className="list-disc space-y-1 pl-5 text-sm text-foreground">
            {warning.items.map((w) => (
              <li key={w.code}>{w.message}</li>
            ))}
          </ul>
          <p className="text-sm text-muted-foreground">
            Vous pouvez corriger les valeurs, ou forcer la sauvegarde telle quelle.
          </p>
          <div className="flex justify-end gap-2 pt-1">
            <Button variant="secondary" size="sm" onClick={() => setWarning(null)}>
              Corriger
            </Button>
            <Button size="sm" onClick={() => confirmWarning()}>
              Forcer et finaliser
            </Button>
          </div>
        </Modal>
      )}
    </div>
  )
}
