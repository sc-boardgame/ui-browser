/**
 * eventCardTargets — the projection's colocated test (iteration 12, M1; 05-testing.md §2 M1).
 *
 * A 13-case switch deserves a 13-case test, so the table below transcribes all 13 wire variants
 * from `ui-console/src/core/model/commands.ts:71-93` ONCE and every case is driven off it. The
 * arithmetic check fires if a variant is dropped or mistyped, which is the failure mode a
 * hand-written list of `it()`s has and a table does not.
 */
import { describe, expect, it } from 'vitest'
import type { EventCardResolution } from 'sc-console/core'
import {
  WIRED_TARGET_KINDS,
  eventCardTargetKey,
  projectResolutionTarget,
} from './eventCardTargets'
import type { EventCardTarget } from './eventCardTargets'

const res = (o: Record<string, unknown>): EventCardResolution => o as unknown as EventCardResolution

const areaId = (planet: string, areaIndex: number) => ({ '@kind': 'AreaResourceCardId', planet, areaIndex })
const unitId = (owner: string, index: number) => ({ owner, index })
const transportId = (owner: string, index: number) => ({ owner, index })

/** All 13 wire variants, each with the target kinds it must project to, in order. */
const WIRE_VARIANTS: { kind: string; resolution: EventCardResolution; kinds: EventCardTarget['kind'][] }[] = [
  {
    kind: 'GainUnitsChoice',
    resolution: res({ '@kind': 'GainUnitsChoice', optionIndex: 1, planet: 'char', areaIndex: 2 }),
    kinds: ['area'],
  },
  {
    kind: 'GainTransportsChoice',
    resolution: res({ '@kind': 'GainTransportsChoice', routes: [4, 9] }),
    kinds: ['route', 'route'],
  },
  {
    kind: 'DepleteAreasChoice',
    resolution: res({ '@kind': 'DepleteAreasChoice', areas: [areaId('char', 0), areaId('torus', 1)] }),
    kinds: ['area', 'area'],
  },
  {
    kind: 'UndepleteAreaChoice',
    resolution: res({ '@kind': 'UndepleteAreaChoice', area: areaId('char', 3) }),
    kinds: ['area'],
  },
  {
    kind: 'RelocateTransportsChoice',
    resolution: res({
      '@kind': 'RelocateTransportsChoice',
      moves: [{ key: transportId('p1', 0), value: 7 }],
    }),
    kinds: ['transportMoves'],
  },
  { kind: 'ChooseRouteChoice', resolution: res({ '@kind': 'ChooseRouteChoice', route: 12 }), kinds: ['route'] },
  {
    kind: 'SwapZAxisRouteEndpointsChoice',
    resolution: res({
      '@kind': 'SwapZAxisRouteEndpointsChoice',
      routeA: 3,
      routeAMajorEnd: true,
      routeB: 8,
      routeBMajorEnd: false,
    }),
    kinds: ['routeEnd', 'routeEnd'],
  },
  {
    kind: 'RelocateUnitsChoice',
    resolution: res({
      '@kind': 'RelocateUnitsChoice',
      units: [unitId('p1', 0), unitId('p1', 1)],
      planet: 'mar-sara',
      areaIndex: 1,
    }),
    kinds: ['unitsToArea'],
  },
  {
    kind: 'PurchaseBuildingOrModuleChoice',
    resolution: res({ '@kind': 'PurchaseBuildingOrModuleChoice', upgrade: {}, payment: {} }),
    kinds: ['overlay'],
  },
  {
    kind: 'PurchaseTechnologyChoice',
    resolution: res({
      '@kind': 'PurchaseTechnologyChoice',
      techName: 'x',
      payment: {},
      addOneToHand: false,
    }),
    kinds: ['overlay'],
  },
  {
    kind: 'ChooseOpponentsEventCardChoice',
    resolution: res({ '@kind': 'ChooseOpponentsEventCardChoice', card: 21 }),
    kinds: ['inPlayCard'],
  },
  { kind: 'GainConquestPointChoice', resolution: res({ '@kind': 'GainConquestPointChoice' }), kinds: ['none'] },
  {
    kind: 'ExecuteAnotherEventCardChoice',
    resolution: res({ '@kind': 'ExecuteAnotherEventCardChoice', card: 34 }),
    kinds: ['inPlayCard'],
  },
]

describe('the wire variant table itself', () => {
  it('is exactly the 13 variants `EventCardResolution` declares', () => {
    expect(WIRE_VARIANTS).toHaveLength(13)
    expect(new Set(WIRE_VARIANTS.map((v) => v.kind)).size).toBe(13)
  })
})

describe('the three BW11 wire variants (ui-console 8b26927) — deliberately no board target yet', () => {
  // Named cases in `projectResolutionTarget`, not the `default`: each degrades to `null` (→
  // `unsupported` + the console's resolution editor, which has a form for all three), never to
  // `[]` (which would read as "nothing to point at ⇒ a confirm button").
  const BW11_VARIANTS: EventCardResolution[] = [
    res({ '@kind': 'ReceiveResourceTokensAndFreeTechnologyChoice', chosenTokenType: 'GAS', takeTechnology: true }),
    res({ '@kind': 'DefendOrderChoice', planet: 'char', areaIndex: 1 }),
    res({
      '@kind': 'ExecuteLeadershipCardChoice',
      card: { stage: 'II', faction: 'RAYNOR', index: 0 },
      placements: [{ planet: 'char', areaIndex: 0, destroyedForFigure: null }],
    }),
  ]
  for (const resolution of BW11_VARIANTS) {
    it(`${resolution['@kind']} projects to null`, () => {
      expect(projectResolutionTarget(resolution)).toBeNull()
    })
  }
})

describe('projectResolutionTarget — one case per wire `@kind` (05-testing.md §2 M1)', () => {
  for (const variant of WIRE_VARIANTS) {
    it(`${variant.kind} projects to [${variant.kinds.join(', ')}]`, () => {
      const targets = projectResolutionTarget(variant.resolution)
      expect(targets, variant.kind).not.toBeNull()
      expect(targets!.map((t) => t.kind)).toEqual(variant.kinds)
    })
  }

  it('carries the wire ids through verbatim — nothing is constructed or translated here', () => {
    expect(projectResolutionTarget(res({ '@kind': 'ChooseRouteChoice', route: 12 }))).toEqual([
      { kind: 'route', route: 12 },
    ])
    expect(
      projectResolutionTarget(res({ '@kind': 'GainUnitsChoice', optionIndex: 1, planet: 'char', areaIndex: 2 })),
    ).toEqual([{ kind: 'area', planet: 'char', areaIndex: 2 }])
    // `RelocateTransportsChoice.moves` is a `MapEntry<TransportId, RouteId>[]` on the wire; the
    // target renames `key`/`value` to `transport`/`route` and changes nothing else.
    expect(
      projectResolutionTarget(
        res({ '@kind': 'RelocateTransportsChoice', moves: [{ key: transportId('p1', 0), value: 7 }] }),
      ),
    ).toEqual([{ kind: 'transportMoves', moves: [{ transport: { owner: 'p1', index: 0 }, route: 7 }] }])
  })

  it('SwapZAxisRouteEndpointsChoice keeps A before B — Navigation Error\'s pick is ORDERED', () => {
    const targets = projectResolutionTarget(
      res({
        '@kind': 'SwapZAxisRouteEndpointsChoice',
        routeA: 3,
        routeAMajorEnd: true,
        routeB: 8,
        routeBMajorEnd: false,
      }),
    )
    expect(targets).toEqual([
      { kind: 'routeEnd', route: 3, majorEnd: true },
      { kind: 'routeEnd', route: 8, majorEnd: false },
    ])
  })
})

// ── the fail-safe polarity (05-testing.md §3, load-bearing assertion 6) ───────────────────────

describe('the fail-safe: unknown ⇒ `null`, NEVER `[]`', () => {
  it('an unrecognised `@kind` returns null', () => {
    expect(projectResolutionTarget(res({ '@kind': 'SomeFutureEngineChoice', thing: 1 }))).toBeNull()
  })

  it('null and NOT [] — the same polarity inversion `needsResolution(undefined) === false` caused once', () => {
    // `[]` would read downstream as "no targets ⇒ nothing to point at ⇒ show a confirm button",
    // which for a card that genuinely needs a target is a wrong affordance rather than an honest
    // one. `null` reads as "this build does not know what this names" and degrades to
    // `{kind:'unsupported'}` + the console, exactly as an unknown DESIGN already does. The two are
    // different values on purpose and this asserts the difference, not just the falsiness.
    const unknown = projectResolutionTarget(res({ '@kind': 'SomeFutureEngineChoice' }))
    expect(unknown).toBeNull()
    expect(unknown).not.toEqual([])
  })

  it('every known `@kind` returns a NON-EMPTY array — the invariant the fail-safe rests on', () => {
    for (const variant of WIRE_VARIANTS) {
      const targets = projectResolutionTarget(variant.resolution)
      expect(targets, variant.kind).not.toBeNull()
      expect(targets!.length, variant.kind).toBeGreaterThan(0)
    }
  })
})

// ── abstentions: a real option with no board referent is a BUTTON, not a missing target ───────

describe('abstentions project to `{kind:"none"}` (05-testing.md §2 M1)', () => {
  it('UndepleteAreaChoice{area: null} — Rich Vein\'s "don\'t un-deplete anything"', () => {
    expect(projectResolutionTarget(res({ '@kind': 'UndepleteAreaChoice', area: null }))).toEqual([
      { kind: 'none' },
    ])
  })

  it('DepleteAreasChoice{areas: []} — the `optional: true` designs\' "deplete nothing"', () => {
    expect(projectResolutionTarget(res({ '@kind': 'DepleteAreasChoice', areas: [] }))).toEqual([
      { kind: 'none' },
    ])
  })

  it('GainConquestPointChoice — The End Draws Near\'s "take 1 conquest point instead"', () => {
    expect(projectResolutionTarget(res({ '@kind': 'GainConquestPointChoice' }))).toEqual([{ kind: 'none' }])
  })

  it('a list-valued variant that arrives empty degrades to an abstention, never to an empty array', () => {
    // Defensive: the engine does not currently emit these, and if it ever does, "names nothing" is
    // an abstention rather than a silently absent target.
    for (const empty of [
      res({ '@kind': 'GainTransportsChoice', routes: [] }),
      res({ '@kind': 'RelocateTransportsChoice', moves: [] }),
      res({ '@kind': 'RelocateUnitsChoice', units: [], planet: 'char', areaIndex: 0 }),
    ]) {
      expect(projectResolutionTarget(empty), empty['@kind']).toEqual([{ kind: 'none' }])
    }
  })

  it('the two End-Draws-Near wire variants project DIFFERENTLY — the 13 → 12 collapse is not here', () => {
    // `GainConquestPointChoice` and `ExecuteAnotherEventCardChoice` are ONE model kind
    // (`endDrawsNear`) but TWO wire variants, and this module switches on the WIRE. Collapsing them
    // would turn "execute another card" into a button with nothing to point at.
    expect(projectResolutionTarget(res({ '@kind': 'GainConquestPointChoice' }))).toEqual([{ kind: 'none' }])
    expect(projectResolutionTarget(res({ '@kind': 'ExecuteAnotherEventCardChoice', card: 34 }))).toEqual([
      { kind: 'inPlayCard', card: 34 },
    ])
  })
})

// ── WIRED_TARGET_KINDS — the sequencing device (04-milestones.md §1) ──────────────────────────

describe('WIRED_TARGET_KINDS', () => {
  it('is EXACTLY {area, route, inPlayCard, unitsToArea, transportMoves, routeEnd} as of M11 — each wiring milestone updates this line in its own commit', () => {
    // The acceptance criterion for this milestone, stated as an assertion. M1 shipped this empty;
    // M2 added 'area'; M3 added 'route' — the card the maintainer actually reported; M5 added
    // 'inPlayCard' — the opponents' play-area picker (Saboteur, Informant, The End Draws Near) —
    // its own display wiring (`OpponentPlayAreaPicker.tsx`, `liveReact.ts`) landing in the SAME
    // commit as this line. M7 added 'unitsToArea' (Surprise Assault) — its own map wiring
    // (`commandBridge.ts`'s `matchRelocateUnitsDrop`, its registration as the last entry of
    // `liveGestures.ts`'s `UNIT_DROP_MATCHERS`) landing in the SAME commit as this line. M10 (this
    // commit) adds 'transportMoves' (Emergency Rerouting's "move" branch) — its own map wiring
    // (`RouteMarkers.tsx`'s live-mode drag/drop for an existing transport marker,
    // `liveGestures.ts`'s own `// ── M10 ──` section) landing in the SAME commit as this line, a
    // diff that touches this line and nothing under those two files is the mistake it is meant to
    // catch. M11 (this commit) adds 'routeEnd' (Navigation Error) — its own map wiring
    // (`RouteMarkers.tsx`'s fifth highlight/accept branch, `liveGestures.ts`'s own `// ── M11 ──`
    // section, `eventCardTargeting.ts`'s route-end read layer and `eventCardPlay.ts`'s
    // `composeSwapZAxisPlanFor`) landing in the SAME commit as this line. Unlike M7's and M10's
    // entries, M11's is LOAD-BEARING rather than documentation: `composeSwapZAxisPlanFor` gates on
    // it, so deleting it puts Navigation Error straight back on its console path. The next wiring
    // milestone updates this line again, in ITS commit.
    expect([...WIRED_TARGET_KINDS]).toEqual([
      'area',
      'route',
      'inPlayCard',
      'unitsToArea',
      'transportMoves',
      'routeEnd',
    ])
  })

  it('never contains `none` or `overlay` — neither is a board gesture', () => {
    // `none` is an abstention (a button) and `overlay` composes in the shipped Build overlay. A
    // kind in this set means "the MAP accepts a click for it", which is false for both.
    expect(WIRED_TARGET_KINDS.has('none')).toBe(false)
    expect(WIRED_TARGET_KINDS.has('overlay')).toBe(false)
  })
})

// ── the identity key ──────────────────────────────────────────────────────────────────────────

describe('eventCardTargetKey', () => {
  it('is stable and total across every target kind the projection can produce', () => {
    const seen = new Set<string>()
    for (const variant of WIRE_VARIANTS) {
      for (const target of projectResolutionTarget(variant.resolution)!) {
        const key = eventCardTargetKey(target)
        expect(key.length, variant.kind).toBeGreaterThan(0)
        expect(eventCardTargetKey(target)).toBe(key) // deterministic
        seen.add(key)
      }
    }
    expect(seen.size).toBeGreaterThan(0)
  })

  it('separates targets that differ, and joins targets that do not', () => {
    const a: EventCardTarget = { kind: 'area', planet: 'char', areaIndex: 1 }
    const same: EventCardTarget = { kind: 'area', planet: 'char', areaIndex: 1 }
    const other: EventCardTarget = { kind: 'area', planet: 'char', areaIndex: 2 }
    expect(eventCardTargetKey(a)).toBe(eventCardTargetKey(same))
    expect(eventCardTargetKey(a)).not.toBe(eventCardTargetKey(other))
    // A route end's major/minor half is part of its identity — Navigation Error picks ONE end.
    expect(eventCardTargetKey({ kind: 'routeEnd', route: 3, majorEnd: true })).not.toBe(
      eventCardTargetKey({ kind: 'routeEnd', route: 3, majorEnd: false }),
    )
    // …and an area is never confusable with a route that happens to share a number.
    expect(eventCardTargetKey({ kind: 'route', route: 1 })).not.toBe(
      eventCardTargetKey({ kind: 'area', planet: '1', areaIndex: 0 }),
    )
  })
})
