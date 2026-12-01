import { timingSafeEqual } from "node:crypto"
import { NextResponse } from "next/server"
import { executerImportsAutomatiques } from "@/services/import-automatique.service"

// Déclenché toutes les 15 minutes par le cron de l'hôte (deploy/README.md). Jamais mis en cache.
export const dynamic = "force-dynamic"
export const runtime = "nodejs"

function autorisee(entete: string | null, secret: string): boolean {
  if (!entete) return false
  const recu = Buffer.from(entete)
  const attendu = Buffer.from(`Bearer ${secret}`)
  return recu.length === attendu.length && timingSafeEqual(recu, attendu)
}

export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret) {
    return NextResponse.json({ ok: false, error: "CRON_SECRET non configuré" }, { status: 503 })
  }
  if (!autorisee(request.headers.get("authorization"), secret)) {
    return NextResponse.json({ ok: false, error: "Non autorisé" }, { status: 401 })
  }

  const resultats = await executerImportsAutomatiques(new Date())
  return NextResponse.json({ ok: true, resultats })
}
