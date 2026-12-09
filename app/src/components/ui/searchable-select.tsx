"use client"

import * as React from "react"
import { CheckIcon, ChevronDownIcon } from "lucide-react"
import { Popover as PopoverPrimitive } from "radix-ui"

import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"

/** Minuscules sans accents : « montreal » trouve « Montréal ». */
function normaliserRecherche(texte: string): string {
  return texte.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
}

/**
 * Liste déroulante à choix unique avec champ de recherche dans le panneau. Une entrée « Tous » (valeur vide)
 * permet de revenir à l'absence de filtre. Remplace le <select> natif là où la liste peut être longue.
 */
export function SearchableSelect({
  value,
  options,
  onChange,
  placeholder = "Tous",
  disabled,
  className,
}: {
  /** Valeur choisie (libellé), ou chaîne vide pour « Tous ». */
  value: string
  options: string[]
  onChange: (next: string) => void
  placeholder?: string
  disabled?: boolean
  className?: string
}) {
  const [open, setOpen] = React.useState(false)
  const [recherche, setRecherche] = React.useState("")
  const optionsAffichees = React.useMemo(() => {
    const needle = normaliserRecherche(recherche.trim())
    if (needle === "") return options
    return options.filter((option) => normaliserRecherche(option).includes(needle))
  }, [options, recherche])

  function handleOpenChange(next: boolean) {
    setOpen(next)
    if (!next) setRecherche("")
  }

  function choisir(next: string) {
    onChange(next)
    setOpen(false)
    setRecherche("")
  }

  return (
    <PopoverPrimitive.Root open={open} onOpenChange={handleOpenChange}>
      <PopoverPrimitive.Trigger
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        data-choix="unique"
        className={cn(
          "flex h-10 w-full items-center justify-between gap-2 rounded-lg border border-input bg-transparent px-3 py-2 text-left text-sm shadow-xs outline-none transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50",
          className
        )}
      >
        <span className={cn("line-clamp-1 min-w-0", value === "" && "text-muted-foreground")}>
          {value === "" ? placeholder : value}
        </span>
        <ChevronDownIcon className="size-4 shrink-0 opacity-50" />
      </PopoverPrimitive.Trigger>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          align="start"
          sideOffset={4}
          className="z-50 max-h-64 overflow-y-auto rounded-md border bg-popover p-1 text-popover-foreground shadow-md outline-none"
          style={{ width: "var(--radix-popover-trigger-width)" }}
        >
          <Input
            type="search"
            value={recherche}
            onChange={(e) => setRecherche(e.target.value)}
            placeholder="Rechercher…"
            aria-label="Rechercher une option"
            className="mb-1 h-8 text-sm"
          />
          <div role="listbox">
            <button
              type="button"
              role="option"
              aria-selected={value === ""}
              onClick={() => choisir("")}
              className="flex w-full cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-left text-sm text-muted-foreground outline-none hover:bg-accent hover:text-accent-foreground"
            >
              <span className="flex size-4 shrink-0 items-center justify-center">
                {value === "" && <CheckIcon className="size-3" />}
              </span>
              {placeholder}
            </button>
            {optionsAffichees.length === 0 ? (
              <p className="px-2 py-1.5 text-sm text-muted-foreground">Aucune option</p>
            ) : (
              optionsAffichees.map((option) => {
                const selected = option === value
                return (
                  <button
                    key={option}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    onClick={() => choisir(option)}
                    className="flex w-full cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-left text-sm outline-none hover:bg-accent hover:text-accent-foreground"
                  >
                    <span className="flex size-4 shrink-0 items-center justify-center">
                      {selected && <CheckIcon className="size-3" />}
                    </span>
                    <span className="min-w-0 truncate">{option}</span>
                  </button>
                )
              })
            )}
          </div>
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  )
}
