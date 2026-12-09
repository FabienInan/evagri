"use client"

import { useMemo, useRef, useState, type DragEvent } from "react"
import { createFilter, deleteFilter, publishFilters } from "@/server/actions/filters"
import { Button } from "@/components/ui/button"
import { Plus } from "lucide-react"
import { recommendFilterType, recommendedTypeForField, DEFAULT_OPERATEURS, moveItemToIndex } from "@/lib/filters"
import type { FilterType } from "@/types/filter"
import type { CreateFilterInput } from "@/server/actions/filters"
import { FilterCreateCard } from "@/components/admin/filters/filter-create-card"
import { Modal } from "@/components/modal"
import { FilterList } from "@/components/admin/filters/filter-list"
import { FilterDetailsCard } from "@/components/admin/filters/filter-details-card"
import { VIRTUAL_FILTERS, type Champ, type Filter } from "@/components/admin/filters/filter-constants"

export function FiltersAdminForm({
  filters,
  champs,
}: {
  filters: Filter[]
  champs: Champ[]
}) {
  const [items, setItems] = useState<Filter[]>(filters)
  const [search, setSearch] = useState("")
  const [selectedId, setSelectedId] = useState<string | null>(filters[0]?.id ?? null)
  // Chaque action (ajout, suppression, type, activation, ordre) est envoyée au serveur tout de suite.
  const [saving, setSaving] = useState(false)
  const [createError, setCreateError] = useState<string | null>(null)
  const [showCreate, setShowCreate] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [draggedId, setDraggedId] = useState<string | null>(null)
  const [dropIndex, setDropIndex] = useState<number | null>(null)
  const listRef = useRef<HTMLDivElement>(null)
  // Dérivé de `items` (et non de la prop initiale) : la cible proposée reste juste après une création,
  // sans rechargement de page.
  const firstAvailableChamp = champs.find((c) => !items.some((f) => f.champ?.id === c.id))
  const firstAvailableVirtual = VIRTUAL_FILTERS.find(
    (v) => !items.some((f) => f.codeMachine === v.codeMachine)
  )
  const [newChampId, setNewChampId] = useState<string>(
    firstAvailableChamp?.id ?? (firstAvailableVirtual ? `__VIRTUAL_${firstAvailableVirtual.codeMachine}` : "")
  )
  const isVirtualSelection = newChampId.startsWith("__VIRTUAL_")
  const selectedVirtualCode = isVirtualSelection ? newChampId.replace("__VIRTUAL_", "") : null
  const isNewChampUsed = isVirtualSelection
    ? items.some((f) => f.codeMachine === selectedVirtualCode)
    : items.some((f) => f.champ?.id === newChampId)
  const recommendedTypeForNew = useMemo<FilterType | null>(() => {
    if (isVirtualSelection) {
      return VIRTUAL_FILTERS.find((v) => v.codeMachine === selectedVirtualCode)?.typeFiltre ?? null
    }
    const champ = champs.find((c) => c.id === newChampId)
    if (!champ) return null
    return recommendFilterType({
      codeMachine: champ.codeMachine,
      nomAffichage: champ.nomAffichage,
      typeDonnees: champ.typeDonnees,
    })
  }, [newChampId, isVirtualSelection, selectedVirtualCode, champs])
  const selected = useMemo(
    () => (items.find((f) => f.id === selectedId) as Filter | undefined) ?? null,
    [items, selectedId]
  )

  // Recomputed from the target rather than the stored `type_filtre_recommande` column, so the badge and the
  // "Type recommandé" panel stay in sync with the create form and also cover source filters.
  const selectedRecommended = useMemo(
    () => (selected ? recommendedTypeForField(selected) : null),
    [selected]
  )

  // Par défaut la liste est classée A→Z ; l'ordre manuel (glisser-déposer) se retrouve avec le bouton de bascule.
  const [tri, setTri] = useState<"alpha" | "manuel">("alpha")

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    const correspondants = items.filter((f) => f.nomFiltre.toLowerCase().includes(q))
    if (tri === "manuel") return correspondants.sort((a, b) => a.ordreAffichage - b.ordreAffichage)
    return correspondants.sort((a, b) => a.nomFiltre.localeCompare(b.nomFiltre, "fr", { sensitivity: "base" }))
  }, [items, search, tri])

  /** Envoie l'état complet de la liste (ordre, activation, type, opérateurs) au serveur. */
  async function persist(next: Filter[]): Promise<boolean> {
    setSaving(true)
    setActionError(null)
    try {
      const result = await publishFilters(
        next.map((f) => ({
          id: f.id,
          ordreAffichage: f.ordreAffichage,
          estActif: f.estActif,
          typeFiltre: f.typeFiltre as FilterType,
          operateursDisponibles: f.operateursDisponibles,
        }))
      )
      if (!result.ok) {
        setActionError(result.error)
        return false
      }
      return true
    } catch {
      setActionError("Échec de l'enregistrement de la configuration.")
      return false
    } finally {
      setSaving(false)
    }
  }

  /** Modifie un filtre puis enregistre la liste ; la liste locale ne change qu'après réussite du serveur. */
  async function updateAndPersist(id: string, patch: Partial<Filter>) {
    const next = items.map((f) => (f.id === id ? ({ ...f, ...patch } as Filter) : f))
    if (await persist(next)) setItems(next)
  }

  function handleTypeChange(value: FilterType) {
    if (!selected) return
    void updateAndPersist(selected.id, {
      typeFiltre: value,
      operateursDisponibles: DEFAULT_OPERATEURS[value],
    })
  }

  function handleToggleActive(checked: boolean) {
    if (!selected) return
    void updateAndPersist(selected.id, { estActif: checked })
  }

  // Le glisser-déposer n'existe qu'en ordre manuel, et pas pendant une recherche (sous-ensemble filtré).
  const canReorder = tri === "manuel" && search.trim() === ""

  // Position d'insertion = slot (0..length) sous le curseur : moitié haute d'une ligne → avant la
  // ligne, moitié basse → après. Le slot `length` (sous la dernière ligne) permet d'atteindre la fin.
  function computeDropIndex(clientY: number): number {
    const container = listRef.current
    if (!container) return filtered.length
    const rows = Array.from(container.querySelectorAll<HTMLElement>("[data-row-id]"))
    for (let i = 0; i < rows.length; i++) {
      const rect = rows[i].getBoundingClientRect()
      if (clientY < rect.top + rect.height / 2) return i
    }
    return rows.length
  }

  function handleDragOver(e: DragEvent<HTMLDivElement>) {
    if (!canReorder || !draggedId) return
    e.preventDefault()
    e.dataTransfer.dropEffect = "move"
    const next = computeDropIndex(e.clientY)
    if (next !== dropIndex) setDropIndex(next)
  }

  async function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault()
    if (!canReorder || !draggedId || dropIndex === null) return
    const next = moveItemToIndex(filtered, draggedId, dropIndex)
    setDraggedId(null)
    setDropIndex(null)
    if (await persist(next)) setItems(next)
  }

  async function handleCreate(formData: FormData) {
    setCreateError(null)
    const rawChampId = formData.get("champId") as string
    const type = formData.get("typeFiltre") as FilterType
    // Nouveau filtre ajouté en fin de liste : l'ordre se règle ensuite par glisser-déposer.
    const ordre = items.reduce((max, f) => Math.max(max, f.ordreAffichage), -1) + 1

    const baseInput: Omit<CreateFilterInput, "nomFiltre" | "champId" | "codeMachine"> = {
      typeFiltre: type,
      operateurs: DEFAULT_OPERATEURS[type],
      ordreAffichage: ordre,
    }

    let input: CreateFilterInput

    if (rawChampId.startsWith("__VIRTUAL_")) {
      const virtualCode = rawChampId.replace("__VIRTUAL_", "")
      const virtual = VIRTUAL_FILTERS.find((v) => v.codeMachine === virtualCode)
      if (!virtual) return
      if (items.some((f) => f.codeMachine === virtual.codeMachine)) {
        setCreateError("Un filtre existe déjà pour ce filtre virtuel.")
        return
      }
      input = {
        ...baseInput,
        nomFiltre: virtual.nomFiltre,
        codeMachine: virtual.codeMachine,
        champId: null,
      }
    } else {
      const champ = champs.find((c) => c.id === rawChampId)
      if (!champ) return
      if (items.some((f) => f.champ?.id === champ.id)) {
        setCreateError("Un filtre existe déjà pour ce champ.")
        return
      }
      input = {
        ...baseInput,
        nomFiltre: champ.nomAffichage,
        champId: champ.id,
        codeMachine: null,
      }
    }

    setSaving(true)
    const result = await createFilter(input)
    setSaving(false)
    if (!result.ok) {
      setCreateError(result.error)
      return
    }
    const champ = input.champId ? (champs.find((c) => c.id === input.champId) ?? null) : null
    const filter: Filter = {
      id: result.filter.id,
      nomFiltre: input.nomFiltre,
      typeFiltre: input.typeFiltre,
      estActif: true,
      codeMachine: input.codeMachine,
      champ: champ
        ? {
            id: champ.id,
            codeMachine: champ.codeMachine,
            nomAffichage: champ.nomAffichage,
            typeDonnees: champ.typeDonnees,
            unite: champ.unite,
            typeFiltreRecommande: champ.typeFiltreRecommande,
          }
        : null,
      operateursDisponibles: input.operateurs,
      ordreAffichage: input.ordreAffichage,
    }
    setItems((prev) => [...prev, filter])
    setSelectedId(filter.id)
    setShowCreate(false)
  }

  async function handleDelete(id: string) {
    setActionError(null)
    const result = await deleteFilter(id)
    if (!result.ok) {
      setActionError(result.error)
      return
    }
    const remaining = items.filter((f) => f.id !== id)
    setItems(remaining)
    setSelectedId((current) => (current === id ? (remaining[0]?.id ?? null) : current))
  }

  return (
    <div className="flex h-full flex-col gap-4 overflow-hidden">
      <div className="flex shrink-0 items-center justify-between gap-3">
        <p className="flex items-center gap-3 text-sm text-muted-foreground">
          {items.length} filtre{items.length > 1 ? "s" : ""}
          {saving && <span className="text-foreground">Enregistrement...</span>}
        </p>
        <div className="flex shrink-0 items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => setTri((t) => (t === "alpha" ? "manuel" : "alpha"))}
            title={tri === "alpha" ? "Passer à l'ordre d'affichage (glisser-déposer)" : "Revenir au tri alphabétique"}
          >
            {tri === "alpha" ? "Trier : A→Z" : "Trier : ordre manuel"}
          </Button>
          <Button size="sm" variant="secondary" className="gap-2" onClick={() => setShowCreate(true)}>
            <Plus className="h-4 w-4" />
            Ajouter un filtre
          </Button>
        </div>
      </div>

      {showCreate && (
        <Modal title="Ajouter un filtre" onClose={() => setShowCreate(false)} className="max-w-3xl">
          <FilterCreateCard
            champs={champs}
            newChampId={newChampId}
            onNewChampIdChange={setNewChampId}
            recommendedType={recommendedTypeForNew}
            isNewChampUsed={isNewChampUsed}
            createError={createError}
            onCreate={handleCreate}
          />
        </Modal>
      )}

      {actionError && <p className="shrink-0 text-sm text-destructive">{actionError}</p>}

      <FilterList
        filtered={filtered}
        selectedId={selectedId}
        onSelect={setSelectedId}
        search={search}
        onSearchChange={setSearch}
        canReorder={canReorder}
        draggedId={draggedId}
        dropIndex={dropIndex}
        listRef={listRef}
        onDragOver={handleDragOver}
        onDrop={handleDrop}
        onDragStart={setDraggedId}
        onDragEnd={() => {
          setDraggedId(null)
          setDropIndex(null)
        }}
      >
        <FilterDetailsCard
          selected={selected}
          selectedRecommended={selectedRecommended}
          onTypeChange={handleTypeChange}
          onToggleActive={handleToggleActive}
          onDelete={handleDelete}
        />
      </FilterList>
    </div>
  )
}
