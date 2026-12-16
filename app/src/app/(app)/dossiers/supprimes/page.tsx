import { exigerZonePage } from "@/lib/session"
import { listElementsSupprimes } from "@/repositories/dossier.repository"
import { ElementsSupprimesClient } from "@/components/dossier/elements-supprimes-client"

export const dynamic = "force-dynamic"

export default async function ElementsSupprimesPage() {
  const utilisateur = await exigerZonePage("evaluation")
  const { dossiers, paniers } = await listElementsSupprimes(utilisateur.organisationId)
  return (
    <ElementsSupprimesClient
      dossiers={dossiers.map((d) => ({
        id: d.id,
        numeroDossier: d.numeroDossier,
        nom: d.nom,
        dateSuppression: d.dateSuppression?.toISOString() ?? null,
        nbPaniers: d._count.paniers,
      }))}
      paniers={paniers.map((p) => ({
        id: p.id,
        nom: p.nom,
        dossierNumero: p.dossier.numeroDossier,
        dateSuppression: p.dateSuppression?.toISOString() ?? null,
        nbTransactions: p._count.transactions,
      }))}
    />
  )
}
