"use client"

import { useState, useTransition } from "react"
import { CalendarClock, Loader2 } from "lucide-react"
import { sauvegarderImportAutomatique, type ConfigImportAutomatique } from "@/server/actions/import-automatique"
import { FREQUENCES_IMPORT, JOURS_SEMAINE } from "@/lib/planification-import"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"

const LIBELLES_FREQUENCE: Record<(typeof FREQUENCES_IMPORT)[number], string> = {
  HEBDOMADAIRE: "Hebdomadaire",
  QUOTIDIENNE: "Quotidienne",
}

function formaterDate(iso: string | null): string {
  if (!iso) return "Jamais"
  return new Date(iso).toLocaleString("fr-CA", { timeZone: "America/Montreal", dateStyle: "medium", timeStyle: "short" })
}

export function ImportAutomatiqueForm({ initial }: { initial: ConfigImportAutomatique }) {
  const [actif, setActif] = useState(initial.actif)
  const [dossier, setDossier] = useState(initial.dossier)
  const [frequence, setFrequence] = useState<(typeof FREQUENCES_IMPORT)[number]>(initial.frequence)
  const [jour, setJour] = useState<string>(String(initial.jourSemaine ?? 1))
  const [heure, setHeure] = useState(initial.heure)
  const [message, setMessage] = useState<{ type: "succes" | "erreur"; texte: string } | null>(null)
  const [enregistrement, startTransition] = useTransition()

  function enregistrer() {
    startTransition(async () => {
      setMessage(null)
      const res = await sauvegarderImportAutomatique({
        actif,
        dossier,
        frequence,
        jourSemaine: frequence === "HEBDOMADAIRE" ? Number(jour) : null,
        heure,
      })
      setMessage(res.ok ? { type: "succes", texte: "Configuration enregistrée." } : { type: "erreur", texte: res.error })
    })
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <CalendarClock className="h-4 w-4 text-primary" />
          Import automatique du fichier Excel
        </CardTitle>
        <CardDescription>
          Le fichier le plus récent du dossier est importé au passage prévu. Un fichier déjà importé n&apos;est pas
          réimporté. Le passage est vérifié toutes les 15 minutes.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex items-center gap-3">
          <Switch id="import-auto-actif" checked={actif} onCheckedChange={setActif} />
          <Label htmlFor="import-auto-actif">Import automatique actif</Label>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="import-auto-dossier">Dossier sur le serveur</Label>
          <Input
            id="import-auto-dossier"
            value={dossier}
            onChange={(e) => setDossier(e.target.value)}
            placeholder="/app/imports"
            autoComplete="off"
          />
          <p className="text-xs text-muted-foreground">Chemin absolu vu par l&apos;application. Doit exister sur le serveur.</p>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label>Fréquence</Label>
            <Select value={frequence} onValueChange={(v) => setFrequence(v as (typeof FREQUENCES_IMPORT)[number])}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {FREQUENCES_IMPORT.map((f) => (
                  <SelectItem key={f} value={f}>
                    {LIBELLES_FREQUENCE[f]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {frequence === "HEBDOMADAIRE" && (
            <div className="space-y-1.5">
              <Label>Jour</Label>
              <Select value={jour} onValueChange={setJour}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {JOURS_SEMAINE.map((j) => (
                    <SelectItem key={j.valeur} value={String(j.valeur)}>
                      {j.libelle}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="import-auto-heure">Heure (Montréal)</Label>
            <Input id="import-auto-heure" type="time" value={heure} onChange={(e) => setHeure(e.target.value)} />
          </div>
        </div>

        <div className="rounded-md border border-border bg-muted/30 p-3 text-sm space-y-1">
          <p>
            <span className="text-muted-foreground">Dernière exécution : </span>
            {formaterDate(initial.derniereExecution)}
            {initial.derniereExecutionStatut && <span className="text-muted-foreground"> ({initial.derniereExecutionStatut})</span>}
          </p>
          {initial.derniereExecutionMessage && <p className="text-muted-foreground">{initial.derniereExecutionMessage}</p>}
        </div>

        {message && (
          <p className={message.type === "erreur" ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>
            {message.texte}
          </p>
        )}

        <Button onClick={enregistrer} disabled={enregistrement}>
          {enregistrement && <Loader2 className="h-4 w-4 animate-spin" />}
          Enregistrer
        </Button>
      </CardContent>
    </Card>
  )
}
