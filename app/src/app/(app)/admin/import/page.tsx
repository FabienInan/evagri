export const dynamic = "force-dynamic"

import { exigerZonePage } from "@/lib/session"
import { peutAcceder } from "@/lib/roles"
import { ImportExcelForm } from "@/components/import-excel-form"
import { ImportHistory } from "@/components/import-history"
import { ImportPdfForm } from "@/components/import-pdf-form"
import { ImportAutomatiqueForm } from "@/components/import-automatique-form"
import { listImports } from "@/server/actions/import"
import { getConfigImportAutomatique } from "@/server/actions/import-automatique"

export default async function ImportPage() {
  const utilisateur = await exigerZonePage("import")
  const imports = await listImports()
  // L'import automatique reste réservé à la configuration : masqué pour les évaluateurs.
  const automatiqueVisible = peutAcceder(utilisateur.role, "configuration")
  const configAutomatique = automatiqueVisible ? await getConfigImportAutomatique() : null

  return (
    <div className="space-y-4 lg:space-y-6">
      {configAutomatique && <ImportAutomatiqueForm initial={configAutomatique} />}
      <ImportExcelForm />
      <ImportPdfForm />
      <ImportHistory initialImports={imports} />
    </div>
  )
}
