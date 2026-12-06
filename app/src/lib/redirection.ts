/**
 * Chemin interne vers lequel rediriger après connexion, ou « / ». L'adresse est résolue comme le fait le
 * navigateur : `/\evil.com` et `//evil.com` pointent vers un autre site et sont donc refusés.
 */
export function cheminDeRedirection(from: string | null, origine: string): string {
  if (!from) return "/"
  try {
    const cible = new URL(from, origine)
    if (cible.origin !== origine) return "/"
    return `${cible.pathname}${cible.search}${cible.hash}`
  } catch {
    return "/"
  }
}
