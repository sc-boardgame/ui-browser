/**
 * `live/grantedUnits.ts` — the DISPLAY half of an Event card's unit gift (Iteration 11, M7, doc
 * `.../iteration11/03-resolution-kinds/01-gainUnits.md`).
 *
 * What these tests are actually pinning is `06-open-questions.md` **Q2**: the label and the unit
 * ids both come from data the engine published, and neither is ever reconstructed from the other or
 * guessed from the opaque `optionIndex`.
 *
 * Local fixtures on purpose, mirroring `src/console/resolutionSteps.test.ts`'s own convention (a
 * minimal-but-structurally-complete catalog built the same way `sc-console`'s `resolutionEditor
 * .test.ts` builds its own — never imported, which would cross `importBoundary.test.ts`'s
 * "never import a core test file" rule). The `GainUnits` effect shape below is copied from the
 * engine's own exported catalog (`rulesEngine/src/test/java/engine/catalog/catalog.golden.json`,
 * Scouting Party, id 20), not invented.
 */
import { describe, expect, it } from 'vitest'
import { CatalogIndex } from 'sc-console/core'
import type { CatalogJson, EventCardDefJson, EventCardEffectJson } from 'sc-console/core'
import { EVENT_CARD_ID_OFFSET, uiEventCardId } from './projection/projectCatalog'
import { grantedUnitOffers, wireEventCardIdOf } from './grantedUnits'

function eventCardDef(id: number, effects: EventCardEffectJson[], printedName = 'Test Card'): EventCardDefJson {
  return {
    id,
    printedName,
    kind: 'NORMAL' as EventCardDefJson['kind'],
    stage: 'ONE' as EventCardDefJson['stage'],
    keepInPlayArea: false,
    cardText: '',
    abilities: [],
    strategy: false,
    effects,
  }
}

/** The three units Scouting Party's own branches name, plus the two Reinforcements needs. Printed
 *  names differ from ids on purpose — that gap is exactly what `catalog.unitName()` closes and what
 *  a label built by string-munging an id would get wrong. */
const UNITS = [
  { id: 'terran_marine', printedName: 'Marine' },
  { id: 'zerg_zergling', printedName: 'Zergling' },
  { id: 'protoss_zealot', printedName: 'Zealot' },
  { id: 'terran_siege_tank', printedName: 'Siege Tank' },
]

function makeCatalog(eventCards: EventCardDefJson[]): CatalogIndex {
  return new CatalogIndex({
    schemaVersion: 36,
    cards: [],
    units: UNITS,
    planets: [{ id: 'tarsonis', printedName: 'Tarsonis' }],
    buildings: [],
    modules: [],
    resourceCards: [],
    permanentResources: [],
    eventCards,
  } as unknown as CatalogJson)
}

/** Scouting Party (golden catalog id 20): 2 Marines / 2 Zerglings / 1 Zealot. */
const SCOUTING_PARTY: EventCardEffectJson = {
  kind: 'GainUnits' as EventCardEffectJson['kind'],
  options: [
    { units: [{ unit: 'terran_marine', count: 2 }] },
    { units: [{ unit: 'zerg_zergling', count: 2 }] },
    { units: [{ unit: 'protoss_zealot', count: 1 }] },
  ],
}

/** A two-unit branch — Reinforcements' own shape, and the reason `units` is a LIST. */
const REINFORCEMENTS: EventCardEffectJson = {
  kind: 'GainUnits' as EventCardEffectJson['kind'],
  options: [{ units: [{ unit: 'terran_marine', count: 1 }, { unit: 'terran_siege_tank', count: 1 }] }],
}

/** Invasion Preparation's shape: the unit branch hangs off `unitOptions`, not `options`, and the
 *  engine feeds it through the SAME `gainUnitsChoices` generator — so the same `optionIndex`. */
const INVASION_PREPARATION: EventCardEffectJson = {
  kind: 'GainUnitsOrTransports' as EventCardEffectJson['kind'],
  unitOptions: [{ units: [{ unit: 'terran_marine', count: 1 }] }],
  transportRouteCount: 2,
}

describe('wireEventCardIdOf', () => {
  it('inverts uiEventCardId', () => {
    expect(wireEventCardIdOf(uiEventCardId(20))).toBe(20)
  })

  it('is undefined for an id outside the event-card namespace (a combat/technology CardId)', () => {
    expect(wireEventCardIdOf(7)).toBeUndefined()
    expect(wireEventCardIdOf(EVENT_CARD_ID_OFFSET - 1)).toBeUndefined()
  })
})

describe('grantedUnitOffers (iteration 11 M7 — Q2: a real label and real unit ids, never a guess)', () => {
  const catalog = makeCatalog([eventCardDef(20, [SCOUTING_PARTY], 'Scouting Party')])
  const cardId = uiEventCardId(20)

  it("carries core's own printed label, with the catalog's printed unit NAMES", () => {
    const offers = grantedUnitOffers(cardId, [0, 1, 2], catalog, undefined)
    expect(offers.map((o) => o.label)).toEqual(['2× Marine', '2× Zergling', '1× Zealot'])
  })

  it('carries the branch’s REAL wire unit ids, read from the definition — not parsed out of the label', () => {
    const offers = grantedUnitOffers(cardId, [0, 1, 2], catalog, undefined)
    expect(offers.map((o) => o.units)).toEqual([
      [{ unitDefId: 'terran_marine', count: 2 }],
      [{ unitDefId: 'zerg_zergling', count: 2 }],
      [{ unitDefId: 'protoss_zealot', count: 1 }],
    ])
  })

  it('returns ONE offer per option `legal` is offering, in the caller’s order — never per printed option', () => {
    // The definition prints three branches; `legal` here offers only the third and the first.
    // A branch the server is not offering must not get a tile.
    const offers = grantedUnitOffers(cardId, [2, 0], catalog, undefined)
    expect(offers.map((o) => o.optionIndex)).toEqual([2, 0])
    expect(offers.map((o) => o.label)).toEqual(['1× Zealot', '2× Marine'])
  })

  it('is empty when the caller offers no option indexes (no tile, nothing to stage)', () => {
    expect(grantedUnitOffers(cardId, [], catalog, undefined)).toEqual([])
  })

  it('keeps a two-unit branch whole — one tile, both unit types, one label', () => {
    const two = makeCatalog([eventCardDef(31, [REINFORCEMENTS], 'Reinforcements')])
    const offers = grantedUnitOffers(uiEventCardId(31), [0], two, undefined)
    expect(offers[0]!.label).toBe('1× Marine + 1× Siege Tank')
    expect(offers[0]!.units).toEqual([
      { unitDefId: 'terran_marine', count: 1 },
      { unitDefId: 'terran_siege_tank', count: 1 },
    ])
  })

  it("reads GainUnitsOrTransports' unitOptions too — Invasion Preparation's unit branch", () => {
    const ip = makeCatalog([eventCardDef(40, [INVASION_PREPARATION], 'Invasion Preparation')])
    const offers = grantedUnitOffers(uiEventCardId(40), [0], ip, undefined)
    expect(offers[0]!.label).toBe('1× Marine')
    expect(offers[0]!.units).toEqual([{ unitDefId: 'terran_marine', count: 1 }])
  })

  // ── Honest degradation — the tile still EXISTS, it just says less ─────────────────────────────

  it('with no catalog at all: names the branch by its printed POSITION, and grants no units', () => {
    const offers = grantedUnitOffers(cardId, [0, 1], undefined, undefined)
    expect(offers.map((o) => o.label)).toEqual(['Option 1', 'Option 2'])
    expect(offers.map((o) => o.units)).toEqual([[], []])
  })

  it('with a card the catalog does not know: the same honest positional fallback', () => {
    const offers = grantedUnitOffers(uiEventCardId(999), [0], catalog, undefined)
    expect(offers).toEqual([{ cardId: uiEventCardId(999), optionIndex: 0, label: 'Option 1', units: [] }])
  })

  it('for a ui CardId outside the event-card namespace: still an offer, still no invented content', () => {
    // Unreachable in practice (the tray only ever selects event cards) — asserted so the degrade is
    // a stated behaviour rather than an accident of `undefined` propagation.
    const offers = grantedUnitOffers(7, [0], catalog, undefined)
    expect(offers).toEqual([{ cardId: 7, optionIndex: 0, label: 'Option 1', units: [] }])
  })

  it('an option index past the printed list grants no units rather than an invented one', () => {
    const offers = grantedUnitOffers(cardId, [9], catalog, undefined)
    expect(offers[0]!.units).toEqual([])
  })

  it('skips a malformed unit line instead of inventing an id, and defaults a missing count to 1', () => {
    const odd = makeCatalog([
      eventCardDef(50, [
        {
          kind: 'GainUnits' as EventCardEffectJson['kind'],
          options: [{ units: [{ count: 3 }, { unit: 'terran_marine' }] }],
        },
      ]),
    ])
    expect(grantedUnitOffers(uiEventCardId(50), [0], odd, undefined)[0]!.units).toEqual([
      { unitDefId: 'terran_marine', count: 1 },
    ])
  })
})
