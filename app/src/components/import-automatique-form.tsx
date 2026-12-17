"use client"

import { useState, useTransition } from "react"
import { CalendarClock, Loader2 } from "lucide-react"
import { sauvegarderImportAutomatique, type ConfigImportAutomatique } from "@/server/actions/import-automatique"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"

function formaterDate(iso: string | null): string {
  if (!iso) return "Jamais"
  return new Date(iso).toLocaleString("fr-CA", { timeZone: "America/Montreal", dateStyle: "medium", timeStyle: "short" })
}

export function ImportAutomatiqueForm({ initial }: { initial: ConfigImportAutomatique }) {
  const [actif, setActif] = useState(initial.actif)
  const [dossier, setDossier] = useState(initial.dossier)
  const [message, setMessage] = useState<{ type: "succes" | "erreur"; texte: string } | null>(null)
  const [enregistrement, startTransition] = useTransition()

  function enregistrer() {
    startTransition(async () => {
      setMessage(null)
      const res = await sauvegarderImportAutomatique({
        actif,
        dossier,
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
          Le fichier le plus récent du dossier est importé dès qu&apos;il est nouveau. Un fichier déjà importé n&apos;est
          pas réimporté. Le dossier est contrôlé automatiquement.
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
