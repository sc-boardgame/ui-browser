/**
 * **Every card in a real catalog resolves to art that exists.** The one check that
 * covers the whole surface at once, and the one that was missing while 54 cards silently
 * rendered a placeholder face.
 *
 * That catches a rename upstream, but it cannot catch the failure that actually happened — the
 * CATALOG gaining cards no table had ever heard of.
 */
import { existsSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { CatalogIndex } from 'sc-console/core'
import type { CatalogJson } from 'sc-console/core'
import { cardId } from '../../engine/types'
import type { Faction, Stage } from '../../engine/types'
import { projectCatalog, uiEventCardId, uiLeadershipCardId } from './projectCatalog'
import realCatalog from './__fixtures__/realCatalogCards.json'

const PUBLIC_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'public')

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

describe('card art coverage against a real catalog', () => {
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
      .map(
        ({ faction, card }) =>
          `${faction} ${card.kind} "${card.printedName}" (${card.availability}, id ${card.id})`,
      )

    expect(
      missing,
      `${missing.length} card(s) resolve to no art. Either the manifests do not know these ` +
        "designs (add them to cardArtManifest.ts / technologyArtManifest.ts), or an entry's " +
        'printedName no longer matches the catalog.',
    ).toEqual([])
  })

  it('every Event card has art, Brood War included', () => {
    expect(realCatalog.eventCards.length).toBe(77)
    const missing = realCatalog.eventCards
      .filter((card) => !projected.cards[cardId(uiEventCardId(card.id))]?.art)
      .map((card) => `"${card.printedName}" (stage ${card.stage}, ${card.availability})`)
    expect(missing, 'add these to eventCardArtManifest.ts').toEqual([])
  })

  it('every Leadership card has art', () => {
    expect(realCatalog.leadershipCards.length).toBe(42)
    const missing = realCatalog.leadershipCards
      .filter((card) => {
        const id = uiLeadershipCardId(card.faction as Faction, card.stage as Stage, card.id.index)
        return !projected.cards[cardId(id)]?.art
      })
      .map((card) => `${card.faction} "${card.printedName}" (stage ${card.stage})`)
    expect(missing, 'add these to leadershipCardArtManifest.ts').toEqual([])
  })

  it('every picture a card points at exists', () => {
    const missing = Object.values(projected.cards)
      .filter((card) => card.art && !existsSync(resolve(PUBLIC_DIR, `.${card.art}`)))
      .map((card) => `${card.name} -> ${card.art}`)
    expect(missing).toEqual([])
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
