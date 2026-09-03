/**
 * **Every combat and technology card in a real catalog resolves to art.** The one check that
 * covers the whole surface at once, and the one that was missing while 54 cards silently rendered
 * a placeholder face.
 *
 * The other art tests are per-manifest and pairwise: they cross-check a hand-authored table
 * against the files on disk, in both directions. That catches a rename upstream, but it cannot
 * catch the failure that actually happened — the CATALOG gaining cards no table had ever heard of.
 * When Brood War landed (schemaVersion 65) it added combat ordinals 19/20 per race and a pile of
 * new technologies, and every one of them projected to `art: undefined`. Nothing failed, because
 * nothing was asking this question.
 *
 * So this asks it against a real export rather than a hand-built sample:
 * `__fixtures__/realCatalogCards.json` is a genuine schema-65 catalog trimmed to the three fields
 * art resolution reads (`kind`, `printedName`, `availability`, and the `outcome` values a
 * technology copy prints) plus `factionCardPool`. Regenerate it from a running server with
 * `curl -H "Authorization: Bearer <token>" localhost:7070/api/catalog` when the catalog changes.
 *
 * A failure here means one of two things, and the message says which: a card the manifests do not
 * know (add it), or a manifest entry whose printed name no longer matches the catalog's.
 */
import { describe, expect, it } from 'vitest'
import { CatalogIndex } from 'sc-console/core'
import type { CatalogJson } from 'sc-console/core'
import { cardId } from '../../engine/types'
import { projectCatalog } from './projectCatalog'
import realCatalog from './__fixtures__/realCatalogCards.json'

const catalogJson = realCatalog as unknown as CatalogJson

interface CardRow {
  id: number
  kind: string
  printedName: string
  availability: string
}

/** Every combat/technology card, paired with the faction whose pool carries it. */
function cardsInPools(): { faction: string; card: CardRow }[] {
  const byId = new Map<number, CardRow>()
  for (const card of realCatalog.cards as CardRow[]) byId.set(card.id, card)

  const rows: { faction: string; card: CardRow }[] = []
  for (const entry of realCatalog.factionCardPool as { id: string; value: number[] }[]) {
    for (const id of entry.value) {
      const card = byId.get(id)
      if (card) rows.push({ faction: entry.id, card })
    }
  }
  return rows
}

describe('card art coverage against a real schema-65 catalog', () => {
  const projected = projectCatalog(new CatalogIndex(catalogJson), false)
  const rows = cardsInPools()

  it('the fixture really is the full both-rulesets catalog, not a base-game one', () => {
    // Guards the guard: a fixture that lost its Brood War half would make everything below pass
    // for the wrong reason.
    const availabilities = new Set(rows.map((r) => r.card.availability))
    expect([...availabilities].sort()).toEqual(['BASE_ONLY', 'BOTH', 'BROOD_WAR_ONLY'])
    expect(rows.length).toBe(338)
  })

  it('every combat and technology card has art', () => {
    const missing = rows
      .filter(({ card }) => !projected.cards[cardId(card.id)]?.art)
      .map(({ faction, card }) => `${faction} ${card.kind} "${card.printedName}" (${card.availability}, id ${card.id})`)

    expect(
      missing,
      `${missing.length} card(s) resolve to no art. Either the manifests do not know these `
        + 'designs (add them to cardArtManifest.ts / technologyArtManifest.ts), or an entry\'s '
        + 'printedName no longer matches the catalog.',
    ).toEqual([])
  })

  it('never serves one file to two different printings of the same name', () => {
    // The base-vs-Brood-War split, asserted over the whole catalog rather than one example: any
    // printed name the catalog carries twice must resolve to two different faces.
    const byName = new Map<string, Map<string, Set<string>>>()
    for (const { faction, card } of rows) {
      const art = projected.cards[cardId(card.id)]?.art
      if (!art) continue
      const key = `${faction}|${card.printedName}`
      const perAvailability = byName.get(key) ?? new Map<string, Set<string>>()
      const paths = perAvailability.get(card.availability) ?? new Set<string>()
      paths.add(art)
      perAvailability.set(card.availability, paths)
      byName.set(key, perAvailability)
    }

    const collisions: string[] = []
    for (const [key, perAvailability] of byName) {
      if (perAvailability.size < 2) continue
      const [a, b] = [...perAvailability.values()]
      for (const path of a) if (b.has(path)) collisions.push(`${key} -> ${path}`)
    }
    expect(collisions, 'a base-game card and its Brood War reprint share a face').toEqual([])
  })
})
