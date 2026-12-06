import { describe, it, expect } from "vitest"
import { cheminDeRedirection } from "@/lib/redirection"

const ORIGINE = "https://whc.ca"

describe("cheminDeRedirection", () => {
  it("garde un chemin interne avec sa requête et son ancre", () => {
    expect(cheminDeRedirection("/transactions?page=2#haut", ORIGINE)).toBe("/transactions?page=2#haut")
  })

  it("revient à la racine sans paramètre", () => {
    expect(cheminDeRedirection(null, ORIGINE)).toBe("/")
    expect(cheminDeRedirection("", ORIGINE)).toBe("/")
  })

  it("refuse une adresse absolue vers un autre site", () => {
    expect(cheminDeRedirection("https://evil.com", ORIGINE)).toBe("/")
  })

  it("refuse les formes à deux barres, y compris avec une barre inversée", () => {
    expect(cheminDeRedirection("//evil.com", ORIGINE)).toBe("/")
    expect(cheminDeRedirection("/\\evil.com", ORIGINE)).toBe("/")
    expect(cheminDeRedirection("/\t/evil.com", ORIGINE)).toBe("/")
  })
})
