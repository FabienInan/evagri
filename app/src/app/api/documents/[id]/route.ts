import { readFile } from "node:fs/promises"
import path from "node:path"
import { NextResponse } from "next/server"
import { gardeApi } from "@/lib/api-guard"
import { getCurrentUser } from "@/lib/session"
import { findDocumentPourLecture } from "@/repositories/fiche.repository"

// Lecture d'un PDF d'acte : jamais mise en cache, toujours soumise à la session et à l'organisation.
export const dynamic = "force-dynamic"
export const runtime = "nodejs"

/** Le chemin stocké doit rester sous uploads/ du dossier de l'application (aucune sortie par « .. »). */
export function cheminDansUploads(cheminStockage: string, racine: string = process.cwd()): string | null {
  const dossierUploads = path.resolve(racine, "uploads")
  const chemin = path.resolve(racine, cheminStockage)
  return chemin.startsWith(dossierUploads + path.sep) ? chemin : null
}

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const refus = await gardeApi("evaluation")
  if (refus) return refus
  const utilisateur = await getCurrentUser()
  if (!utilisateur) return NextResponse.json({ error: "Authentification requise" }, { status: 401 })

  const { id } = await params
  const document = await findDocumentPourLecture(utilisateur.organisationId, id)
  if (!document) return NextResponse.json({ error: "Document introuvable" }, { status: 404 })

  const chemin = cheminDansUploads(document.cheminStockage)
  if (!chemin) return NextResponse.json({ error: "Document introuvable" }, { status: 404 })

  let contenu: Buffer
  try {
    contenu = await readFile(chemin)
  } catch {
    return NextResponse.json({ error: "Fichier absent du serveur" }, { status: 404 })
  }

  return new Response(new Uint8Array(contenu), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(document.nomFichier)}`,
      "Cache-Control": "private, no-store",
    },
  })
}
