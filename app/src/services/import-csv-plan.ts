import type { TransactionCsv } from "@/parsers/csv-evagri.parser"

/**
 * Décision d'import d'une transaction du CSV. La clé d'ignorance est le numéro d'inscription seul : un numéro déjà
 * en base (importé avant ce passage) est ignoré entièrement, lots compris. Le parseur regroupe déjà les lignes d'un
 * même numéro dans le fichier et en somme les valeurs : une transaction du fichier est donc créée une seule fois.
 */
export type ActionImportCsv = { type: "creer"; transaction: TransactionCsv } | { type: "ignorer"; numero: string }

/** `numerosConnus` : numéros d'inscription déjà présents en base avant ce passage d'import. */
export function planifierImportCsv(
  transactions: TransactionCsv[],
  numerosConnus: ReadonlySet<string>
): ActionImportCsv[] {
  return transactions.map((transaction): ActionImportCsv => {
    const numero = transaction.numero_inscription ?? ""
    if (numerosConnus.has(numero)) return { type: "ignorer", numero }
    return { type: "creer", transaction }
  })
}
