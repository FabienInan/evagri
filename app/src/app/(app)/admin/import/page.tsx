export const dynamic = "force-dynamic"

import { exigerZonePage } from "@/lib/session"
import { ImportExcelForm } from "@/components/import-excel-form"
import { ImportHistory } from "@/components/import-history"
import { ImportPdfForm } from "@/components/import-pdf-form"
import { ImportAutomatiqueForm } from "@/components/import-automatique-form"
import { listImports } from "@/server/actions/import"
import { getConfigImportAutomatique } from "@/server/actions/import-automatique"

export default async function ImportPage() {
  await exigerZonePage("configuration")
  const imports = await listImports()
  const configAutomatique = await getConfigImportAutomatique()

  return (
    <div className="space-y-4 lg:space-y-6">
      <ImportAutomatiqueForm initial={configAutomatique} />
      <ImportExcelForm />
      <ImportPdfForm />
      <ImportHistory initialImports={imports} />
    </div>
  )
}
