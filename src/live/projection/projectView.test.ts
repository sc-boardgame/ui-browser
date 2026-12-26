import { BASE_RULESET_BATTLE, BASE_RULESET_BUILD, BASE_RULESET_EXECUTION, BASE_RULESET_MOBILIZE, BASE_RULESET_PLANNING, BASE_RULESET_REGROUPING } from '../../engine/__fixtures__/baseRuleset.js'
import { describe, it, expect } from 'vitest'
import type { PlayerView } from 'sc-console/core'
import { projectView } from './projectView'
import { EVENT_CARD_ID_OFFSET, uiEventCardId } from './projectCatalog'
import { sampleWireView, sampleCatalog } from './__fixtures__/sampleWireView'

const catalog = sampleCatalog()
const run = (view = sampleWireView()) => projectView(view, catalog)

describe('projectView — top-level view fields', () => {
  it('reads phase from the bottom-most frame and round from flow', () => {
    const { view } = run()
    expect(view.phase).toBe('EXECUTION')
    expect(view.round).toBe(2)
    expect(view.localPlayerId).toBe('raynor')
  })

  it('projects a clean galaxy with no layout diagnostics', () => {
    const { index } = run()
    expect(index.layout.diagnostics).toEqual([])
  })

  it('excludes held-in-hand planets, keeps the three placed ones', () => {
    const { view } = run()
    expect(view.planets.map((p) => p.id).sort()).toEqual(['bhekarro', 'tarsonis', 'vyctorv'])
  })
})

describe('projectView — players', () => {
  it('orders by turn order with colorIndex = position, race lowercased, hero art, active from top frame', () => {
    const { view } = run()
    expect(view.players.map((p) => p.id)).toEqual(['raynor', 'kerrigan'])
    const [raynor, kerrigan] = view.players
    expect(raynor).toMatchObject({
      colorIndex: 0,
      race: 'terran',
      conquestPoints: 5,
      isActive: true, // ExecutionFrame.current = raynor
      heroArt: '/assets/heroes/jimraynor.png',
      name: 'raynor',
      leader: 'Jim Raynor',
    })
    expect(kerrigan).toMatchObject({
      colorIndex: 1,
      race: 'zerg',
      conquestPoints: 3,
      isActive: false,
      heroArt: '/assets/heroes/queenofblades.png',
    })
  })
})

describe('projectView — planets / orders / units / base', () => {
  const tarsonis = () => run().view.planets.find((p) => p.id === 'tarsonis')!

  it('fills areas from the manifest with capacity from the wire catalog unitLimitPerArea', () => {
    const p = tarsonis()
    expect(p.areaCount).toBe(3)
    expect(p.areas.map((a) => a.capacity)).toEqual([3, 2, 4])
    expect(p.areas.every((a) => a.unitCategory === 'all')).toBe(true)
    expect(p.areas.map((a) => a.id)).toEqual(['tarsonis-area-0', 'tarsonis-area-1', 'tarsonis-area-2'])
  })

  it('projects order slots bottom→top, kind "unknown" while still face-down (never inferred)', () => {
    const p = tarsonis()
    expect(p.orderSlots).toEqual([
      { id: 'order-tarsonis-0', ownerId: 'raynor', kind: 'unknown' },
      { id: 'order-tarsonis-1', ownerId: 'kerrigan', kind: 'unknown' },
    ])
  })

  it('surfaces a revealed ExecutionFrame order when its owner has a unique top token, leaving other slots unknown', () => {
    const view = sampleWireView()
    // raynor owns the TOP token on tarsonis (its only top token anywhere), so the revealed order
    // is unambiguously there — the only planet resolution the redacted view legitimately allows
    // (owner + top-of-stack, PLAN-BG-060). kerrigan's bottom token stays face-down.
    view.orderStacks = [{ key: 'tarsonis', value: [{ owner: 'kerrigan' }, { owner: 'raynor' }] }]
    view.state.flow.stack = [
      { '@kind': 'ExecutionFrame', current: 'raynor', revealed: { owner: 'raynor', type: 'BUILD', special: false, index: 0 }, ...BASE_RULESET_EXECUTION },
    ]
    const p = run(view).view.planets.find((pl) => pl.id === 'tarsonis')!
    expect(p.orderSlots).toEqual([
      { id: 'order-tarsonis-0', ownerId: 'kerrigan', kind: 'unknown' },
      { id: 'order-tarsonis-1', ownerId: 'raynor', kind: 'build' },
    ])
  })

  // [Audit follow-up] A revealed STAR order projects as `'unknown'`, and that is the honest answer
  // rather than a gap. Mengsk's Brood War Star order (`SPO-BW-035`) has NO fixed effect until its
  // owner picks one at execution time: `ExecuteOrder.starEffectiveType` is MANDATORY for a Star
  // order (`rulesEngine` Decision D13 — omitting it is `Rejection.StarOrderTypeChoiceRequired`).
  // So a revealed Star token genuinely is not yet a build, a mobilize or a research order, and
  // `'unknown'` — the value a face-down token already projects as, which every consumer downstream
  // renders — is the only value that does not invent an effect the engine has not chosen.
  //
  // Pinned because it was the ONE place two independent absorptions of the same catalog catch-up
  // disagreed (the other mapped STAR to `'build'`, "the slot it will resolve as most often"), and
  // neither side had a test. A wrong value here is a wrong marker on the board.
  it('projects a revealed STAR order as unknown — it has no effect until execution (D13)', () => {
    const view = sampleWireView()
    view.orderStacks = [{ key: 'tarsonis', value: [{ owner: 'kerrigan' }, { owner: 'raynor' }] }]
    view.state.flow.stack = [
      { '@kind': 'ExecutionFrame', current: 'raynor', revealed: { owner: 'raynor', type: 'STAR', special: true, index: 0 }, ...BASE_RULESET_EXECUTION },
    ]
    const p = run(view).view.planets.find((pl) => pl.id === 'tarsonis')!
    expect(p.orderSlots[1]).toEqual({ id: 'order-tarsonis-1', ownerId: 'raynor', kind: 'unknown' })
  })

  it('surfaces a revealed order type from a MobilizeFrame sub-frame (kerrigan, mobilize)', () => {
    const view = sampleWireView()
    // kerrigan's order is at owner-filtered index 0 → tarsonis slot 1.
    view.state.flow.stack = [
      { '@kind': 'ExecutionFrame', current: 'kerrigan', revealed: { owner: 'kerrigan', type: 'MOBILIZE', special: false, index: 0 }, ...BASE_RULESET_EXECUTION },
      {
        '@kind': 'MobilizeFrame',
        order: { owner: 'kerrigan', type: 'MOBILIZE', special: false, index: 0 },
        planet: 'tarsonis',
        recallUsed: false,
        ...BASE_RULESET_MOBILIZE,
        ...BASE_RULESET_MOBILIZE,
      },
    ]
    const p = run(view).view.planets.find((pl) => pl.id === 'tarsonis')!
    expect(p.orderSlots).toEqual([
      { id: 'order-tarsonis-0', ownerId: 'raynor', kind: 'unknown' },
      { id: 'order-tarsonis-1', ownerId: 'kerrigan', kind: 'mobilize' },
    ])
  })

  it('surfaces a revealed order type from a BuildFrame sub-frame via the frame planet (raynor, build on tarsonis)', () => {
    const view = sampleWireView()
    // The executing order is always the TOP of its own planet's stack (EXEC-BG-020); the sub-frame
    // carries that planet directly, so no OrderId→planet guess is needed at all.
    view.orderStacks = [{ key: 'tarsonis', value: [{ owner: 'raynor' }] }]
    view.state.flow.stack = [
      { '@kind': 'ExecutionFrame', current: 'raynor', revealed: { owner: 'raynor', type: 'BUILD', special: false, index: 0 }, ...BASE_RULESET_EXECUTION },
      {
        '@kind': 'BuildFrame',
        step: 'UNITS',
        order: { owner: 'raynor', type: 'BUILD', special: false, index: 0 },
        planet: 'tarsonis',
        unitsBuilt: 0,
        baseBuilt: false,
        buildingPurchased: false,
        modulePurchased: false,
        specialDiscountUsed: false,
        ...BASE_RULESET_BUILD,
      },
    ]
    const p = run(view).view.planets.find((pl) => pl.id === 'tarsonis')!
    expect(p.orderSlots[0]).toEqual({ id: 'order-tarsonis-0', ownerId: 'raynor', kind: 'build' })
  })

  it('surfaces a revealed order type from a ResearchFrame sub-frame via the frame planet (raynor, research)', () => {
    // REGRESSION: `ResearchFrame` was missing from `revealedSlotKinds`, so an executing Research
    // order fell through to the ambiguous `ExecutionFrame.revealed` guess and stayed face-down all
    // the way to `OrderReturned` — the one order type the view could never resolve on its own,
    // even though the engine pushes an equally unambiguous frame for it
    // (`engine/reduce/applier/ResearchApplier.java`).
    const view = sampleWireView()
    // raynor tops TWO planets, so the ExecutionFrame guess below is deliberately ambiguous: only
    // the ResearchFrame's own `planet` can resolve this.
    view.orderStacks = [
      { key: 'tarsonis', value: [{ owner: 'raynor' }] },
      { key: 'bhekar_ro', value: [{ owner: 'raynor' }] },
    ]
    view.state.flow.stack = [
      { '@kind': 'ExecutionFrame', current: 'raynor', revealed: { owner: 'raynor', type: 'RESEARCH', special: false, index: 0 }, ...BASE_RULESET_EXECUTION },
      {
        '@kind': 'ResearchFrame',
        order: { owner: 'raynor', type: 'RESEARCH', special: false, index: 0 },
        planet: 'tarsonis',
        step: 'COMBAT_CARDS',
        purchasedCombatDeckCards: [],
      },
    ]
    const planets = run(view).view.planets
    expect(planets.find((pl) => pl.id === 'tarsonis')!.orderSlots[0]).toEqual({
      id: 'order-tarsonis-0',
      ownerId: 'raynor',
      kind: 'research',
    })
    // …and only that planet: the sub-frame's planet supersedes the guess entirely.
    expect(planets.find((pl) => pl.id === 'bhekarro')!.orderSlots[0]!.kind).toBe('unknown')
  })

  it('leaves every slot unknown when no order is currently revealed', () => {
    const p = tarsonis()
    expect(p.orderSlots.every((s) => s.kind === 'unknown')).toBe(true)
  })

  it('leaves a revealed ExecutionFrame order face-down when its owner has NO unique top token (ambiguous — never guessed)', () => {
    const view = sampleWireView()
    // raynor owns the top token on TWO planets. Which one holds the just-revealed order is exactly
    // the memory element the engine withholds (PLAN-BG-060) — there is no orderLocations to ask —
    // so we degrade to face-down rather than fabricate a type↔planet binding.
    view.orderStacks = [
      { key: 'tarsonis', value: [{ owner: 'raynor' }] },
      { key: 'bhekar_ro', value: [{ owner: 'raynor' }] },
    ]
    view.state.flow.stack = [
      { '@kind': 'ExecutionFrame', current: 'raynor', revealed: { owner: 'raynor', type: 'BUILD', special: false, index: 0 }, ...BASE_RULESET_EXECUTION },
    ]
    const { view: projected } = run(view)
    const tarsonis = projected.planets.find((pl) => pl.id === 'tarsonis')!
    const bhekarRo = projected.planets.find((pl) => pl.id === 'bhekarro')!
    expect(tarsonis.orderSlots.every((s) => s.kind === 'unknown')).toBe(true)
    expect(bhekarRo.orderSlots.every((s) => s.kind === 'unknown')).toBe(true)
  })

  // The bug the rejected `orderLocations` field tried to fix: OrderId.index is minted per
  // (owner, type, special), so raynor's BUILD#0 and MOBILIZE#0 collide on index. During EXECUTION
  // the sub-frame carries the planet directly, so the collision simply doesn't arise — a MOBILIZE
  // executing on bhekar_ro renders there, never (as the old flatten did) on tarsonis.
  it('resolves an executing order to its own planet via the sub-frame, immune to the index-0 collision', () => {
    const view = sampleWireView()
    view.orderStacks = [
      { key: 'tarsonis', value: [{ owner: 'raynor' }] },
      { key: 'bhekar_ro', value: [{ owner: 'raynor' }] },
    ]
    view.state.flow.stack = [
      { '@kind': 'ExecutionFrame', current: 'raynor', revealed: { owner: 'raynor', type: 'MOBILIZE', special: false, index: 0 }, ...BASE_RULESET_EXECUTION },
      {
        '@kind': 'MobilizeFrame',
        order: { owner: 'raynor', type: 'MOBILIZE', special: false, index: 0 },
        planet: 'bhekar_ro',
        recallUsed: false,
        ...BASE_RULESET_MOBILIZE,
      },
    ]
    const { view: projected } = run(view)
    const tarsonis = projected.planets.find((pl) => pl.id === 'tarsonis')!
    const bhekarRo = projected.planets.find((pl) => pl.id === 'bhekarro')!
    expect(bhekarRo.orderSlots).toEqual([{ id: 'order-bhekarro-0', ownerId: 'raynor', kind: 'mobilize' }])
    expect(tarsonis.orderSlots).toEqual([{ id: 'order-tarsonis-0', ownerId: 'raynor', kind: 'unknown' }])
  })

  it('groups units by (areaIndex, controller, TYPE) with stable ids, counts, and unitDefId', () => {
    const p = tarsonis()
    // raynor's area-0 marines and firebat share (areaIndex, controller) but split into distinct
    // groups by type, each carrying its own unitDefId (no more race-default fallback).
    expect(p.unitGroups).toEqual([
      { id: 'ug-tarsonis-a0-raynor-firebat', ownerId: 'raynor', count: 1, areaIndex: 0, unitDefId: 'firebat' },
      { id: 'ug-tarsonis-a0-raynor-marine', ownerId: 'raynor', count: 2, areaIndex: 0, unitDefId: 'marine' },
      { id: 'ug-tarsonis-a1-kerrigan-zergling', ownerId: 'kerrigan', count: 1, areaIndex: 1, unitDefId: 'zergling' },
    ])
  })

  it('[ui-browser#101] splits a hero (heroFrom set) into its own `-hero` group flagged `hero`, never merged with plain units of its type', () => {
    const view = sampleWireView()
    const marine = view.state.units.find(
      (u) => u.value.id.owner === 'raynor' && u.value.id.type === 'terran_marine' && u.value.id.index === 5,
    )!
    marine.value = { ...marine.value, heroFrom: 'some_hero_card' as never }
    const { view: projected, index } = run(view)
    const p = projected.planets.find((pl) => pl.id === 'tarsonis')!
    expect(p.unitGroups).toEqual([
      { id: 'ug-tarsonis-a0-raynor-firebat', ownerId: 'raynor', count: 1, areaIndex: 0, unitDefId: 'firebat' },
      { id: 'ug-tarsonis-a0-raynor-marine', ownerId: 'raynor', count: 1, areaIndex: 0, unitDefId: 'marine' },
      {
        id: 'ug-tarsonis-a0-raynor-marine-hero',
        ownerId: 'raynor',
        count: 1,
        areaIndex: 0,
        unitDefId: 'marine',
        hero: true,
      },
      { id: 'ug-tarsonis-a1-kerrigan-zergling', ownerId: 'kerrigan', count: 1, areaIndex: 1, unitDefId: 'zergling' },
    ])
    expect(index.unitsByGroup.get('ug-tarsonis-a0-raynor-marine-hero')).toEqual([
      { owner: 'raynor', type: 'terran_marine', index: 5 },
    ])
  })

  it('splits a mind-controlled unit (mindControlledBy set) into its own group carrying the controller', () => {
    const view = sampleWireView()
    const marine = view.state.units.find(
      (u) => u.value.id.owner === 'raynor' && u.value.id.type === 'terran_marine' && u.value.id.index === 5,
    )!
    marine.value = { ...marine.value, mindControlledBy: 'kerrigan' as never }
    const { view: projected, index } = run(view)
    const p = projected.planets.find((pl) => pl.id === 'tarsonis')!
    expect(p.unitGroups).toContainEqual({
      id: 'ug-tarsonis-a0-raynor-marine-mc-kerrigan',
      ownerId: 'raynor',
      count: 1,
      areaIndex: 0,
      unitDefId: 'marine',
      mindControlledBy: 'kerrigan',
    })
    expect(p.unitGroups.find((g) => g.id === 'ug-tarsonis-a0-raynor-marine')!.count).toBe(1)
    expect(index.unitsByGroup.get('ug-tarsonis-a0-raynor-marine-mc-kerrigan')).toEqual([
      { owner: 'raynor', type: 'terran_marine', index: 5 },
    ])
  })

  it('projects the base owner + areaIndex and keeps conquestMarker absent', () => {
    const p = tarsonis()
    expect(p.bases).toEqual([{ id: 'base-tarsonis-a0', ownerId: 'raynor', areaIndex: 0 }])
    expect(p.conquestMarker).toBeUndefined()
  })

  /**
   * [sc-boardgame/ui-browser#32] The reported bug: `PlanetState.base` was a single optional base
   * filled by `state.bases.find(...)`, so on a planet where two players each hold one — one base
   * per AREA — only the first the wire happened to list ever reached the map. The reporter's own
   * words: *"the base of player 2 (terran) on antiga prime on a2 is not visible - maybe because we
   * already have a base on a1 of the zerg player?"* — exactly right.
   */
  it('projects EVERY base on a contested planet, not just the first (#32)', () => {
    const wire = sampleWireView()
    wire.state.bases = [
      { key: { owner: 'raynor', index: 0 }, value: { id: { owner: 'raynor', index: 0 }, planet: 'tarsonis', areaIndex: 1 } },
      { key: { owner: 'kerrigan', index: 1 }, value: { id: { owner: 'kerrigan', index: 1 }, planet: 'tarsonis', areaIndex: 2 } },
    ] as unknown as typeof wire.state.bases
    const { view } = run(wire)
    const p = view.planets.find((pl) => pl.id === 'tarsonis')!
    expect(p.bases).toEqual([
      { id: 'base-tarsonis-a1', ownerId: 'raynor', areaIndex: 1 },
      { id: 'base-tarsonis-a2', ownerId: 'kerrigan', areaIndex: 2 },
    ])
  })

  it('projects an empty list — never undefined — for a planet with no base', () => {
    const { view } = run()
    expect(view.planets.find((pl) => pl.id === 'bhekarro')!.bases).toEqual([])
  })
})

/**
 * [sc-boardgame/ui-browser#100] Brood War board installations (Cerebrate Doggath's token, The
 * Overmind's, Warp Gate's, an Infested Command Center) were on the wire and never reached the map.
 * Each is projected onto its own planet with its owner, its def id (which picks the art) and its
 * area — the same per-area shape `PlanetState.bases` has.
 */
describe('projectView — board installations (#100)', () => {
  const withInstallations = () => {
    const wire = sampleWireView()
    wire.state.installations = [
      {
        key: { owner: 'kerrigan', type: 'cerebrate_token', index: 0 },
        value: { id: { owner: 'kerrigan', type: 'cerebrate_token', index: 0 }, planet: 'tarsonis', areaIndex: 2 },
      },
      {
        key: { owner: 'kerrigan', type: 'infested_command_center', index: 1 },
        value: { id: { owner: 'kerrigan', type: 'infested_command_center', index: 1 }, planet: 'vyctor_v', areaIndex: 0 },
      },
    ] as unknown as typeof wire.state.installations
    return run(wire).view
  }

  it('puts each installation on its own planet, in its own area, with owner and type', () => {
    const view = withInstallations()
    expect(view.planets.find((p) => p.id === 'tarsonis')!.installations).toEqual([
      { id: 'inst-tarsonis-a2-cerebrate_token-kerrigan-0', ownerId: 'kerrigan', type: 'cerebrate_token', areaIndex: 2 },
    ])
    expect(view.planets.find((p) => p.id === 'vyctorv')!.installations).toEqual([
      {
        id: 'inst-vyctorv-a0-infested_command_center-kerrigan-1',
        ownerId: 'kerrigan',
        type: 'infested_command_center',
        areaIndex: 0,
      },
    ])
  })

  it('projects an empty list for a planet with none, and for the base ruleset', () => {
    expect(withInstallations().planets.find((p) => p.id === 'bhekarro')!.installations).toEqual([])
    for (const p of run().view.planets) expect(p.installations).toEqual([])
  })

  it('tolerates a wire with no installations list at all (pre-BW4)', () => {
    const wire = sampleWireView()
    delete (wire.state as { installations?: unknown }).installations
    for (const p of run(wire).view.planets) expect(p.installations).toEqual([])
  })
})

// doc 13 §1 / rulesEngine `aaee8ec` ("Gap-fix plan Step 0: give UnitId a real, permanent owner",
// 2026-07-27 13:48): the engine's `UnitId` now carries `owner`, and `Unit` drops `controller`.
// `server/.engine-ref` still pins an ancestor of that commit, so today's wire — and the
// `sc-console` types this file compiles against — still use the OLD shape (asserted throughout
// this file's other tests, which must keep passing unmodified as the regression proof). This
// block proves `projectView`'s transitional `unitOwner` helper (projectView.ts) also reads the
// NEW shape correctly, so unit ownership survives the day the server re-pins past `aaee8ec` even
// though the `ui-console` mirror PR (github.com/sc-boardgame/ui-console/pull/4) hasn't merged yet.
describe('projectView — unit ownership reads both UnitId shapes (doc 13 §1 transition)', () => {
  /** Reshapes `sampleWireView()`'s units BACK from the NEW shape (`UnitId { owner, type, index }`,
   *  no `Unit.controller`) to the OLD one (`Unit.controller`, bare `UnitId { type, index }`).
   *
   *  The direction of this helper flipped when the `ui-console` mirror PR merged and the fixture
   *  itself moved to the new shape (it has to — the mirrored `UnitId` now REQUIRES `owner`, and no
   *  `Unit.controller` exists to set). `unitOwner`'s dual-shape read is still worth pinning both
   *  ways round, because a server pinned to an older engine still sends the old payload. */
  function oldUnitIdShapeView(): PlayerView {
    const view = sampleWireView()
    view.state.units = view.state.units.map((entry) => {
      const modern = entry.value as unknown as {
        id: { owner: string; type: string; index: number }
        location: { '@kind': string; planet: string; areaIndex: number }
      }
      const legacyId = { type: modern.id.type, index: modern.id.index }
      // The OLD `UnitId` shape (no `owner`, a sibling `controller`) paired with the CURRENT
      // `UnitLocation` — the two migrations are independent, and `location` is not the thing this
      // fixture is being old about.
      const legacyUnit = {
        id: legacyId,
        controller: modern.id.owner,
        location: modern.location,
      }
      return { key: legacyId, value: legacyUnit } as unknown as (typeof view.state.units)[number]
    })
    return view
  }

  it('OLD shape (Unit.controller, no UnitId.owner) — what a server on an older engine still sends', () => {
    const { view } = run(oldUnitIdShapeView())
    const p = view.planets.find((pl) => pl.id === 'tarsonis')!
    expect(p.unitGroups).toEqual([
      { id: 'ug-tarsonis-a0-raynor-firebat', ownerId: 'raynor', count: 1, areaIndex: 0, unitDefId: 'firebat' },
      { id: 'ug-tarsonis-a0-raynor-marine', ownerId: 'raynor', count: 2, areaIndex: 0, unitDefId: 'marine' },
      { id: 'ug-tarsonis-a1-kerrigan-zergling', ownerId: 'kerrigan', count: 1, areaIndex: 1, unitDefId: 'zergling' },
    ])
  })

  it('NEW shape (UnitId.owner, no Unit.controller) — the main fixture, i.e. the mirrored wire today', () => {
    const { view } = run() // sampleWireView() default: new shape
    const p = view.planets.find((pl) => pl.id === 'tarsonis')!
    // Identical result to the OLD-shape test above: same owners, same group ids/counts/defIds —
    // proving `unitOwner` makes the wire-shape switch invisible to the projection's output.
    expect(p.unitGroups).toEqual([
      { id: 'ug-tarsonis-a0-raynor-firebat', ownerId: 'raynor', count: 1, areaIndex: 0, unitDefId: 'firebat' },
      { id: 'ug-tarsonis-a0-raynor-marine', ownerId: 'raynor', count: 2, areaIndex: 0, unitDefId: 'marine' },
      { id: 'ug-tarsonis-a1-kerrigan-zergling', ownerId: 'kerrigan', count: 1, areaIndex: 1, unitDefId: 'zergling' },
    ])
  })
})

describe('projectView — ProjectionIndex', () => {
  it('records group members in stable order (unit type then index)', () => {
    const { index } = run()
    expect(index.unitsByGroup.get('ug-tarsonis-a0-raynor-marine')).toEqual([
      { owner: 'raynor', type: 'terran_marine', index: 2 },
      { owner: 'raynor', type: 'terran_marine', index: 5 },
    ])
    expect(index.unitsByGroup.get('ug-tarsonis-a0-raynor-firebat')).toEqual([
      { owner: 'raynor', type: 'terran_firebat', index: 9 },
    ])
  })

  it('is stable across identical inputs', () => {
    const a = run()
    const b = run()
    expect(a.view).toEqual(b.view)
    expect([...a.index.unitsByGroup]).toEqual([...b.index.unitsByGroup])
  })

  it('round-trips ui route id ↔ wire RouteId and exposes the planet id map', () => {
    const { index } = run()
    for (const [uiRoute, wireId] of index.routeIdByUiRoute) {
      expect(index.uiRouteByRouteId.get(wireId)).toBe(uiRoute)
    }
    expect(index.planetIdMap.toUi('bhekar_ro')).toBe('bhekarro')
    expect(index.planetIdMap.toEngine('bhekarro')).toBe('bhekar_ro')
  })
})

describe('projectView — route markers from transports', () => {
  it('maps a transport to its ui route id', () => {
    const { view, index } = run()
    const uiRoute = index.uiRouteByRouteId.get(0)! // route 0 = tarsonis↔bhekarro
    expect(view.routeMarkers).toEqual([
      { id: 'tr-raynor-0', routeId: uiRoute, heroArt: '/assets/heroes/jimraynor.png' },
    ])
  })

  // [Iter. 6, doc 08 §3] The reverse lookup `matchDestroyTransport` needs to turn a clicked route
  // marker back into the wire `TransportId` `DestroyTransport.transport` names.
  it('records the wire TransportId a ui route-marker id was projected from', () => {
    const { index } = run()
    expect(index.transportIdByUiMarker.get('tr-raynor-0')).toEqual({ owner: 'raynor', index: 0 })
  })

  // #29 follow-up: a z-axis transport stands on the major end but is drawn on both ends; the twin
  // is the same wire transport, so it disappears with it.
  it('draws a z-axis transport on BOTH ends, the twin naming the same transport', () => {
    const wire = sampleWireView()
    wire.state.routes.push({
      key: 2,
      value: {
        '@kind': 'ZAxisRoute',
        id: 2,
        majorEnd: { planet: 'tarsonis', side: 'NORTH' },
        minorEnd: { planet: 'vyctor_v', side: 'WEST' },
      },
    })
    wire.state.transports = [{ key: { owner: 'raynor', index: 0 }, value: { id: { owner: 'raynor', index: 0 }, route: 2 } }]
    const { view, index } = projectView(wire, catalog)
    expect(view.routeMarkers).toEqual([
      { id: 'tr-raynor-0', routeId: 'zaxis-tarsonis-U', heroArt: '/assets/heroes/jimraynor.png' },
      { id: 'tr-raynor-0-minor', routeId: 'zaxis-vyctorv-L', heroArt: '/assets/heroes/jimraynor.png' },
    ])
    expect(index.transportIdByUiMarker.get('tr-raynor-0-minor')).toEqual({ owner: 'raynor', index: 0 })

    wire.state.transports = []
    expect(projectView(wire, catalog).view.routeMarkers).toEqual([])
  })
})

// [Iter. 6, doc 08 §3] The reverse lookup `matchDestroyBase` needs to turn a clicked base marker
// back into the wire `BaseId` `DestroyBase.base` names — populated in the SAME per-planet loop
// that projects `PlanetState.bases` (see "projects the base owner + areaIndex" above).
// [sc-boardgame/ui-browser#32] Keyed per BASE now, not per planet.
describe('projectView — ProjectionIndex.baseIdByUiBase', () => {
  it('records the wire BaseId of the base on a planet that has one', () => {
    const { index } = run()
    expect(index.baseIdByUiBase.get('base-tarsonis-a0')).toEqual({ owner: 'raynor', index: 0 })
  })

  it('has no entry for a planet with no base', () => {
    const { index } = run()
    expect(index.baseIdByUiBase.has('base-bhekarro-a0')).toBe(false)
    expect(index.baseIdByUiBase.has('base-vyctorv-a0')).toBe(false)
  })

  it('keys TWO bases on one planet separately, so a click resolves the one clicked (#32)', () => {
    const wire = sampleWireView()
    wire.state.bases = [
      { key: { owner: 'raynor', index: 0 }, value: { id: { owner: 'raynor', index: 0 }, planet: 'tarsonis', areaIndex: 1 } },
      { key: { owner: 'kerrigan', index: 1 }, value: { id: { owner: 'kerrigan', index: 1 }, planet: 'tarsonis', areaIndex: 2 } },
    ] as unknown as typeof wire.state.bases
    const { index } = run(wire)
    expect(index.baseIdByUiBase.get('base-tarsonis-a1')).toEqual({ owner: 'raynor', index: 0 })
    expect(index.baseIdByUiBase.get('base-tarsonis-a2')).toEqual({ owner: 'kerrigan', index: 1 })
  })
})

describe('projectView — local player (bottom bar)', () => {
  const local = () => run().view.localPlayer

  it('projects own hand/draw/discard counts and a representative discardTopId', () => {
    const lp = local()
    expect(lp.hand).toEqual([8, 15])
    // drawCount comes from `combatCardDrawPileSizes` (5), NOT `me.combatCardDrawPile.length` —
    // the fixture's own `combatCardDrawPile` is emptied (order-blinded, per real engine
    // redaction) precisely so this assertion can't pass by reading the wrong field.
    expect(lp.drawCount).toBe(5)
    expect(lp.discardCount).toBe(1)
    // discard is public/face-up: a non-empty pile projects a representative card (the last
    // element of the wire's unordered discardPile array), not an empty-slot placeholder.
    expect(lp.discardTopId).toBe(5)
  })

  it('reads drawCount from combatCardDrawPileSizes even when the wire pile array is empty', () => {
    const view = sampleWireView()
    const raynor = view.state.players.find((e) => e.key === 'raynor')!.value
    raynor.combatCardDrawPile = [] // already empty in the fixture, but assert it explicitly here
    view.combatCardDrawPileSizes = [{ key: 'raynor', value: 7 }, { key: 'kerrigan', value: 3 }]
    const { view: projected } = run(view)
    expect(projected.localPlayer.drawCount).toBe(7)
  })

  it('falls back to 0 drawCount when combatCardDrawPileSizes has no entry for the viewer', () => {
    const view = sampleWireView()
    view.combatCardDrawPileSizes = [{ key: 'kerrigan', value: 3 }]
    const { view: projected } = run(view)
    expect(projected.localPlayer.drawCount).toBe(0)
  })

  it('projects discardTopId as the LAST element of a multi-card discard, deterministically', () => {
    const view = sampleWireView()
    const raynor = view.state.players.find((e) => e.key === 'raynor')!.value
    raynor.discardPile = [5, 8, 30]
    const { view: projected } = run(view)
    expect(projected.localPlayer.discardCount).toBe(3)
    expect(projected.localPlayer.discardTopId).toBe(30)
  })

  it('leaves discardTopId undefined when the discard is genuinely empty', () => {
    const view = sampleWireView()
    const raynor = view.state.players.find((e) => e.key === 'raynor')!.value
    raynor.discardPile = []
    const { view: projected } = run(view)
    expect(projected.localPlayer.discardCount).toBe(0)
    expect(projected.localPlayer.discardTopId).toBeUndefined()
  })

  it('projects workers verbatim from the pool', () => {
    expect(local().workers).toEqual({ available: 4, unavailable: 2 })
  })

  it('projects buildable units as my race in catalog order', () => {
    expect(local().buildableUnits).toEqual(['terran_marine', 'terran_firebat'])
  })

  it('projects one filled/empty module slot per track in fixed order', () => {
    expect(local().moduleSlots).toEqual([
      { id: 'module-supply', filled: true },
      { id: 'module-research_and_development', filled: false },
      { id: 'module-air_support', filled: true },
      { id: 'module-defensive', filled: false },
      { id: 'module-assist', filled: false },
      { id: 'module-offensive', filled: false },
    ])
  })

  // Live-defect fix: the build modal used to render every track as though fully built (see
  // `src/hud/build/buildAvailability.ts`'s header). The fixture's raynor carries
  // `buildingLevels: [entry('FIRST', 1)]` (only the free starting building, per `ChooseFaction`)
  // — this pins that the projection surfaces that REAL, partial state verbatim, not a guess.
  it("projects the local player's real per-track building levels from the wire (never redacted for your own player)", () => {
    expect(local().buildingLevels).toEqual({ FIRST: 1 })
  })

  it('projects an empty buildingLevels map for a player who has built nothing yet (SECOND/THIRD absent, never defaulted to built)', () => {
    const view = sampleWireView()
    const raynor = view.state.players.find((e) => e.key === 'raynor')!.value
    raynor.buildingLevels = []
    const { view: projected } = run(view)
    expect(projected.localPlayer.buildingLevels).toEqual({})
  })

  it('reflects a purchased SECOND-track level alongside the starting FIRST level', () => {
    const view = sampleWireView()
    const raynor = view.state.players.find((e) => e.key === 'raynor')!.value
    raynor.buildingLevels = [{ key: 'FIRST', value: 1 }, { key: 'SECOND', value: 1 }]
    const { view: projected } = run(view)
    expect(projected.localPlayer.buildingLevels).toEqual({ FIRST: 1, SECOND: 1 })
  })

  // [Iteration 12, M6, R-B, H8] BEHAVIOUR CHANGE to this shipped surface, made deliberately in
  // this commit: `InCommonPlayArea` (id 20) used to be merged into `eventCardsInPlay` alongside
  // the viewer's own `InPlayArea` card (id 5) — see the pre-i12 assertion this replaces,
  // `toEqual([EVENT_CARD_ID_OFFSET + 5, EVENT_CARD_ID_OFFSET + 20])`. It is now split into the new
  // `eventCardsInCommonPlay` sibling field (below), so each card renders in exactly one place —
  // leaving it in both would draw every common card twice (the bottom-bar strip AND the new
  // top-left `CommonPlayArea` corner).
  it('projects event cards in play (InPlayArea me ONLY — InCommonPlayArea moved to eventCardsInCommonPlay) under namespaced ids', () => {
    expect(local().eventCardsInPlay).toEqual([EVENT_CARD_ID_OFFSET + 5])
  })

  it('projects the common play area (InCommonPlayArea) under namespaced ids, separately from eventCardsInPlay', () => {
    expect(local().eventCardsInCommonPlay).toEqual([EVENT_CARD_ID_OFFSET + 20])
  })

  it('the common play area is IDENTICAL from every viewer\'s perspective — it is ownerless/public, no redaction question', () => {
    const raynorView = sampleWireView()
    const kerriganView = sampleWireView()
    kerriganView.player = 'kerrigan'
    const raynorResult = run(raynorView).view.localPlayer.eventCardsInCommonPlay
    const kerriganResult = run(kerriganView).view.localPlayer.eventCardsInCommonPlay
    expect(raynorResult).toEqual([EVENT_CARD_ID_OFFSET + 20])
    expect(kerriganResult).toEqual([EVENT_CARD_ID_OFFSET + 20])
  })

  // ── Iteration 6, Stream H3 (doc `.../iteration6/10-technology-purchase.md` §9.2 item 2): the
  // wire `Player.playAreaTechnologies` mapped straight through, right beside `eventCardsInPlay`
  // above — a one-field addition, no new traversal, no dedup (unlike `technologyUnlockedUnits`
  // below, which asks a DIFFERENT question over the same wire field).

  it('defaults to an empty array when the player owns no play-area technologies', () => {
    expect(local().playAreaTechnologies).toEqual([])
  })

  it('projects playAreaTechnologies straight through, verbatim order, no dedup', () => {
    const view = sampleWireView()
    const raynor = view.state.players.find((e) => e.key === 'raynor')!.value
    raynor.playAreaTechnologies = [31, 40, 41, 40] // duplicate 40 proves NO dedup at this field
    const { view: projected } = run(view)
    expect(projected.localPlayer.playAreaTechnologies).toEqual([31, 40, 41, 40])
  })

  // ── Iteration 6, Stream J6 (doc `.../iteration6/12-inventory-overlay.md` §7, doc
  // `.../iteration6/13-upstream-and-mirror-work.md` §2): `Player.technologyDeck`, mapped straight
  // through exactly like `playAreaTechnologies` above — the SAME shape, one field over. The
  // fixture's own `raynor.technologyDeck` is `[]` (today's real, wire-redacted value; see
  // `sampleWireView.ts`'s own comment), so the base `local()` read below pins the redacted-today
  // case for free; the second test proves the projection carries real ids through unchanged once
  // the wire stops redacting it — `hud/build/technologyInventory.ts` is the one place that treats
  // an empty result as the documented degraded state, not this projection.

  it('defaults to an empty array when technologyDeck is redacted (today`s real wire value)', () => {
    expect(local().technologyDeck).toEqual([])
  })

  it('projects technologyDeck straight through, verbatim order, no dedup, once the wire carries real ids', () => {
    const view = sampleWireView()
    const raynor = view.state.players.find((e) => e.key === 'raynor')!.value
    raynor.technologyDeck = [31, 42, 77, 42] // duplicate 42 proves NO dedup at this field
    const { view: projected } = run(view)
    expect(projected.localPlayer.technologyDeck).toEqual([31, 42, 77, 42])
  })

  // ── Iteration 6, Stream U2 (doc 13 §4): the real per-type module counts `moduleSlots` above
  // collapses to a boolean. A NEW sibling field — proven against the SAME fixture data
  // (`moduleCounts: [entry('SUPPLY', 1), entry('AIR_SUPPORT', 2)]`) the `moduleSlots` test above
  // reads, so both fields are pinned to be consistent with one another.

  it('projects the real per-type module counts from Player.moduleCounts (moduleCounts), independent of the moduleSlots boolean', () => {
    expect(local().moduleCounts).toEqual({
      SUPPLY: 1,
      RESEARCH_AND_DEVELOPMENT: 0,
      AIR_SUPPORT: 2,
      DEFENSIVE: 0,
      ASSIST: 0,
      OFFENSIVE: 0,
    })
  })

  it('defaults an absent module type to 0, never omits it', () => {
    const view = sampleWireView()
    const raynor = view.state.players.find((e) => e.key === 'raynor')!.value
    raynor.moduleCounts = []
    const { view: projected } = run(view)
    expect(projected.localPlayer.moduleCounts).toEqual({
      SUPPLY: 0,
      RESEARCH_AND_DEVELOPMENT: 0,
      AIR_SUPPORT: 0,
      DEFENSIVE: 0,
      ASSIST: 0,
      OFFENSIVE: 0,
    })
  })

  // ── Iteration 6, Stream U2 (doc 13 §4 / doc 12 §3.3): Zerg Guardian and Protoss Archon have NO
  // unlocking building — `technologyUnlockedUnits` is the projection of the engine's second,
  // technology-sourced unlock check (`ConstructionQuery.technologyUnlockFor`) over the player's own
  // `playAreaTechnologies`, proven against the two real designs the fixture carries (ids 40/41 —
  // see sampleWireView.ts). A lock rule that only ever compares building levels would mark both
  // permanently locked — this field is what lets a later milestone avoid that trap.

  it('defaults to an empty array when the player owns no play-area technologies', () => {
    expect(local().technologyUnlockedUnits).toEqual([])
  })

  it('projects Protoss Archon as technology-unlocked from a PermanentPlayAreaEffect.unlock carrying it', () => {
    const view = sampleWireView()
    const raynor = view.state.players.find((e) => e.key === 'raynor')!.value
    raynor.playAreaTechnologies = [40] // 'Khaydarin Amulet' → unlock.unit = 'protoss_archon'
    const { view: projected } = run(view)
    expect(projected.localPlayer.technologyUnlockedUnits).toEqual(['protoss_archon'])
  })

  it('projects Zerg Guardian as technology-unlocked from a PermanentPlayAreaEffect.unlock carrying it', () => {
    const view = sampleWireView()
    const raynor = view.state.players.find((e) => e.key === 'raynor')!.value
    raynor.playAreaTechnologies = [41] // 'Anabolic Synthesis' → unlock.unit = 'zerg_guardian'
    const { view: projected } = run(view)
    expect(projected.localPlayer.technologyUnlockedUnits).toEqual(['zerg_guardian'])
  })

  it('projects BOTH when the player owns both technologies, deduplicated and independent of order', () => {
    const view = sampleWireView()
    const raynor = view.state.players.find((e) => e.key === 'raynor')!.value
    raynor.playAreaTechnologies = [40, 41, 40] // duplicate 40 proves dedup
    const { view: projected } = run(view)
    expect([...projected.localPlayer.technologyUnlockedUnits!].sort()).toEqual(['protoss_archon', 'zerg_guardian'])
  })

  it('does NOT unlock anything for a PermanentPlayAreaEffect technology with no unit unlock (Bunker, id 31)', () => {
    const view = sampleWireView()
    const raynor = view.state.players.find((e) => e.key === 'raynor')!.value
    raynor.playAreaTechnologies = [31]
    const { view: projected } = run(view)
    expect(projected.localPlayer.technologyUnlockedUnits).toEqual([])
  })
})

// [Iteration 11, doc `.../iteration11/01-architecture.md` §3.4, doc 05 §2.4] The redaction
// fixture: one card at EVERY EventCardLocation variant (`sc-console/core`'s `view.ts:322-332` —
// DrawnUnread, Revealed, DrawnForImmediateExecution, InPlayArea and InCommonPlayArea/Discarded,
// the last two of which carry no `player` field at all), seeded for both seats where the variant
// has one. This is the fixture `eventCardsInHand`/`pendingEventCardResolution` exist to pin: a
// naive `location.player === wire.player` filter WITHOUT the `'@kind'` check would also match the
// viewer's own `DrawnUnread` card, since `DrawnUnread` carries the identical `player` field.
describe('projectView — eventCardsInHand / pendingEventCardResolution (six-location redaction, iteration 11)', () => {
  // raynor = the viewer (`wire.player`), kerrigan = the opponent.
  const RAYNOR_DRAWN_UNREAD = 100
  const KERRIGAN_DRAWN_UNREAD = 101
  const RAYNOR_REVEALED = 102
  const KERRIGAN_REVEALED = 103
  const RAYNOR_PENDING = 104
  const KERRIGAN_PENDING = 105
  const RAYNOR_IN_PLAY = 106
  const KERRIGAN_IN_PLAY = 107
  const COMMON_IN_PLAY = 108
  const DISCARDED = 109

  function sixLocationView() {
    const view = sampleWireView()
    view.state.eventCards = [
      { key: RAYNOR_DRAWN_UNREAD, value: { id: RAYNOR_DRAWN_UNREAD, location: { '@kind': 'DrawnUnread', player: 'raynor' } } },
      { key: KERRIGAN_DRAWN_UNREAD, value: { id: KERRIGAN_DRAWN_UNREAD, location: { '@kind': 'DrawnUnread', player: 'kerrigan' } } },
      { key: RAYNOR_REVEALED, value: { id: RAYNOR_REVEALED, location: { '@kind': 'Revealed', player: 'raynor' } } },
      { key: KERRIGAN_REVEALED, value: { id: KERRIGAN_REVEALED, location: { '@kind': 'Revealed', player: 'kerrigan' } } },
      { key: RAYNOR_PENDING, value: { id: RAYNOR_PENDING, location: { '@kind': 'DrawnForImmediateExecution', player: 'raynor' } } },
      { key: KERRIGAN_PENDING, value: { id: KERRIGAN_PENDING, location: { '@kind': 'DrawnForImmediateExecution', player: 'kerrigan' } } },
      { key: RAYNOR_IN_PLAY, value: { id: RAYNOR_IN_PLAY, location: { '@kind': 'InPlayArea', player: 'raynor' } } },
      { key: KERRIGAN_IN_PLAY, value: { id: KERRIGAN_IN_PLAY, location: { '@kind': 'InPlayArea', player: 'kerrigan' } } },
      { key: COMMON_IN_PLAY, value: { id: COMMON_IN_PLAY, location: { '@kind': 'InCommonPlayArea' } } },
      { key: DISCARDED, value: { id: DISCARDED, location: { '@kind': 'Discarded' } } },
    ]
    return view
  }

  it('eventCardsInHand contains EXACTLY the viewer\'s own Revealed id — not the opponent\'s, not any other location', () => {
    const { view } = run(sixLocationView())
    expect(view.localPlayer.eventCardsInHand).toEqual([uiEventCardId(RAYNOR_REVEALED)])
  })

  it("the viewer's own DrawnUnread card is ABSENT from eventCardsInHand — the assertion a kind-less filter would fail", () => {
    const { view } = run(sixLocationView())
    expect(view.localPlayer.eventCardsInHand).not.toContain(uiEventCardId(RAYNOR_DRAWN_UNREAD))
  })

  it('no opponent id ever appears in eventCardsInHand or pendingEventCardResolution, at any location', () => {
    const { view } = run(sixLocationView())
    const opponentIds = [
      KERRIGAN_DRAWN_UNREAD,
      KERRIGAN_REVEALED,
      KERRIGAN_PENDING,
      KERRIGAN_IN_PLAY,
    ].map(uiEventCardId)
    for (const id of opponentIds) {
      expect(view.localPlayer.eventCardsInHand).not.toContain(id)
      expect(view.localPlayer.pendingEventCardResolution).not.toBe(id)
    }
  })

  it("pendingEventCardResolution is set to the viewer's own DrawnForImmediateExecution id when one exists", () => {
    const { view } = run(sixLocationView())
    expect(view.localPlayer.pendingEventCardResolution).toBe(uiEventCardId(RAYNOR_PENDING))
  })

  it('pendingEventCardResolution is undefined when the viewer owns no DrawnForImmediateExecution card', () => {
    const withoutPending = sixLocationView()
    withoutPending.state.eventCards = withoutPending.state.eventCards.filter(
      (e) => e.key !== RAYNOR_PENDING,
    )
    const { view } = run(withoutPending)
    expect(view.localPlayer.pendingEventCardResolution).toBeUndefined()
  })

  it('eventCardsInPlay contains EXACTLY the viewer\'s own InPlayArea id — not the opponent\'s, and (iteration 12, M6, H8) no longer InCommonPlayArea', () => {
    const { view } = run(sixLocationView())
    expect(view.localPlayer.eventCardsInPlay).toEqual([uiEventCardId(RAYNOR_IN_PLAY)])
    expect(view.localPlayer.eventCardsInPlay).not.toContain(uiEventCardId(KERRIGAN_IN_PLAY))
    expect(view.localPlayer.eventCardsInPlay).not.toContain(uiEventCardId(COMMON_IN_PLAY))
  })

  // [Iteration 12, M6, R-B, H8 — the mandatory "M6 exclusivity" assertion from
  // doc `.../iteration12/05-testing.md` §2] A common-area card appears in
  // `eventCardsInCommonPlay` and NOT in `eventCardsInPlay` — the exact split this milestone's
  // projection change makes, run against the SAME six-location fixture iteration 11's M1 used for
  // the analogous `eventCardsInHand` redaction proof.
  it('eventCardsInCommonPlay contains EXACTLY the InCommonPlayArea id, and it is excluded from eventCardsInPlay', () => {
    const { view } = run(sixLocationView())
    expect(view.localPlayer.eventCardsInCommonPlay).toEqual([uiEventCardId(COMMON_IN_PLAY)])
    expect(view.localPlayer.eventCardsInPlay).not.toContain(uiEventCardId(COMMON_IN_PLAY))
  })

  it('none of the six other locations (DrawnUnread/Revealed/DrawnForImmediateExecution/Discarded, either seat) leak into eventCardsInCommonPlay', () => {
    const { view } = run(sixLocationView())
    const nonCommonIds = [
      RAYNOR_DRAWN_UNREAD,
      KERRIGAN_DRAWN_UNREAD,
      RAYNOR_REVEALED,
      KERRIGAN_REVEALED,
      RAYNOR_PENDING,
      KERRIGAN_PENDING,
      RAYNOR_IN_PLAY,
      KERRIGAN_IN_PLAY,
      DISCARDED,
    ].map(uiEventCardId)
    for (const id of nonCommonIds) {
      expect(view.localPlayer.eventCardsInCommonPlay).not.toContain(id)
    }
  })
})

// [Iteration 7, Stream 0, doc 01 §4 Gap 1] Decision D2: a seat is only added to `state.players`
// once it chooses a faction (`SetupDecider.decideChooseFaction`'s `players().size() + 1 ==
// turnOrder().size()` check), so on the literal first frame of every game — CHOOSE_FACTIONS,
// before the viewer has picked — `wire.player` has NO `state.players` entry at all.
// `projectLocalPlayer`'s `me = playersById.get(wire.player)` is `undefined` in exactly this case;
// every downstream `me.`/`me?.` read must degrade to an honest empty, never throw.
describe('projectView — Gap 1: viewer absent from state.players (D2)', () => {
  it('does not throw, and projects an honest-empty localPlayer, when the viewer has not chosen a faction yet', () => {
    const view = sampleWireView()
    view.state.players = [] // the literal first frame of a real game
    expect(() => projectView(view, catalog)).not.toThrow()

    const { view: projected } = projectView(view, catalog)
    expect(projected.localPlayer).toMatchObject({
      buildableUnits: [], // `myRace` can't be resolved without `me.faction`
      hand: [],
      playAreaTechnologies: [],
      technologyDeck: [],
      workers: { available: 0, unavailable: 0 },
      buildingLevels: {},
      moduleCounts: { SUPPLY: 0, RESEARCH_AND_DEVELOPMENT: 0, AIR_SUPPORT: 0 },
      technologyUnlockedUnits: [],
      discardCount: 0,
      discardTopId: undefined,
    })
    expect(projected.localPlayer.moduleSlots.every((s) => !s.filled)).toBe(true)
    // `eventCardsInPlay`/`planetsInHand` are NOT `me`-dependent (they key off `wire.player`
    // directly, not `state.players`) — they stay populated even though `me` is undefined, which
    // is correct and unrelated to this gap; asserted separately so this test doesn't imply
    // otherwise.
    expect(projected.localPlayer.eventCardsInPlay.length).toBeGreaterThan(0)
    expect(projected.localPlayer.planetsInHand).toEqual([
      { engineId: 'abaddon', uiId: 'abaddon', areaCount: 2, directions: ['L', 'R'] },
    ])
  })

  it('the players loop (D2, already-tolerant) keeps rendering both turnOrder seats with defaults', () => {
    const view = sampleWireView()
    view.state.players = []
    // `flow.turnOrder` still names both seats (D2: turn order exists independent of `players`).
    expect(view.state.flow.turnOrder).toEqual(['raynor', 'kerrigan'])
    const { view: projected } = projectView(view, catalog)
    expect(projected.players.map((p) => p.id)).toEqual(['raynor', 'kerrigan'])
    expect(projected.players[0]).toMatchObject({ race: 'terran', conquestPoints: 0, heroArt: '', isActive: true })
    expect(projected.players[1]).toMatchObject({ race: 'terran', conquestPoints: 0, heroArt: '' })
  })
})

// [Iteration 7, Stream 0, doc 01 §4 Gap 2] `LocalPlayerState.planetsInHand` — projected in the
// SAME `state.planets` loop that already skips every held-in-hand planet for the map (no new
// traversal). The fixture's `abaddon` is held in RAYNOR's hand (sampleWireView.ts).
describe('projectView — Gap 2: LocalPlayerState.planetsInHand', () => {
  it('projects my own drawn-and-unplaced planet, resolved via the manifest, and still excludes it from the map', () => {
    const { view } = run()
    expect(view.localPlayer.planetsInHand).toEqual([
      { engineId: 'abaddon', uiId: 'abaddon', areaCount: 2, directions: ['L', 'R'] },
    ])
    expect(view.planets.map((p) => p.id)).not.toContain('abaddon')
  })

  it('excludes a planet held in an OPPONENT\'s hand', () => {
    const view = sampleWireView()
    view.state.planets.push({
      key: 'braken',
      value: { id: 'braken', inPlayerHand: 'kerrigan', depletion: [] },
    })
    const { view: projected } = run(view)
    expect(projected.localPlayer.planetsInHand!.some((p) => p.engineId === 'braken')).toBe(false)
  })

  it('is empty when nothing is held', () => {
    const view = sampleWireView()
    view.state.planets = view.state.planets.filter((p) => p.value.inPlayerHand == null)
    const { view: projected } = run(view)
    expect(projected.localPlayer.planetsInHand).toEqual([])
  })

  it('omits (never defaults) a held planet whose engine id has no ui/manifest mapping', () => {
    const view = sampleWireView()
    view.state.planets.push({
      key: 'zzz_unknown_hand_planet',
      value: { id: 'zzz_unknown_hand_planet', inPlayerHand: 'raynor', depletion: [] },
    })
    const { view: projected } = run(view)
    expect(projected.localPlayer.planetsInHand!.some((p) => p.engineId === 'zzz_unknown_hand_planet')).toBe(false)
  })

  it('preserves engine order', () => {
    const view = sampleWireView()
    view.state.planets.push({
      key: 'braken',
      value: { id: 'braken', inPlayerHand: 'raynor', depletion: [] },
    })
    const { view: projected } = run(view)
    expect(projected.localPlayer.planetsInHand!.map((p) => p.engineId)).toEqual(['abaddon', 'braken'])
  })
})

// Iteration 6, Stream J4 (doc 12 §5.2 / doc 13 §1). The fixture's raynor owns 2 marines + 1
// firebat on tarsonis (sampleWireView.ts's `units`), a worker pool of 4 available + 2 unavailable,
// one base, and one transport — see that fixture's own comments.
describe('projectView — localPlayer in-play counts (doc 12 §5.2)', () => {
  it('counts state.units by (owner, RAW wire UnitDefId) — not the stripped model-registry id', () => {
    const { view } = run()
    // Raw, race-prefixed ids ('terran_marine'/'terran_firebat') — the SAME space
    // `Catalog.unitComponentCounts` and `BuildableUnitDef.unitDefId` use, deliberately NOT the
    // stripped ids ('marine'/'firebat') `PlanetState.unitGroups[].unitDefId` carries.
    expect(view.localPlayer.unitCounts).toEqual({ terran_marine: 2, terran_firebat: 1 })
  })

  it("excludes other players' units from the count", () => {
    const { view } = run()
    // kerrigan's zergling must not leak into raynor's (the viewer's) unitCounts.
    expect(Object.keys(view.localPlayer.unitCounts ?? {})).not.toContain('zerg_zergling')
  })

  it('projects raceBuildCounts: worker = the FULL pool (available + unavailable + working), transport/base by real wire ownership', () => {
    const { view } = run()
    expect(view.localPlayer.raceBuildCounts).toEqual({ worker: 12, transport: 1, base: 1 })
    // 4 available + 2 unavailable + 6 working (2 + 3 + 1): the engine's WorkerComponentLimitExceeded
    // counts placed workers too, so leaving them out showed room for workers it would refuse.
  })
})

// doc 13 §1's transition, mirrored for `unitCounts` (the same reshape this file's own
// `newUnitIdShapeView` helper above performs for `unitGroups`, duplicated here rather than shared
// so this block stays self-contained and the pre-existing block above stays untouched): proves the
// per-type in-play count is identical under BOTH wire shapes, because it is counted through the
// SAME `unitOwner` helper the per-planet unit-group loop already uses.
describe('projectView — unitCounts reads both UnitId shapes (doc 13 §1 transition)', () => {
  /** The OLD-shape reshape, same direction-flip as its sibling above (see that helper's own doc
   *  comment): the fixture is NEW-shape now, so this maps back to the legacy payload. */
  function oldUnitIdShapeView(): PlayerView {
    const view = sampleWireView()
    view.state.units = view.state.units.map((entry) => {
      const modern = entry.value as unknown as {
        id: { owner: string; type: string; index: number }
        location: { '@kind': string; planet: string; areaIndex: number }
      }
      const legacyId = { type: modern.id.type, index: modern.id.index }
      // The OLD `UnitId` shape (no `owner`, a sibling `controller`) paired with the CURRENT
      // `UnitLocation` — the two migrations are independent, and `location` is not the thing this
      // fixture is being old about.
      const legacyUnit = {
        id: legacyId,
        controller: modern.id.owner,
        location: modern.location,
      }
      return { key: legacyId, value: legacyUnit } as unknown as (typeof view.state.units)[number]
    })
    return view
  }

  it('OLD shape (Unit.controller, no UnitId.owner) — what a server on an older engine still sends', () => {
    const { view } = run(oldUnitIdShapeView())
    expect(view.localPlayer.unitCounts).toEqual({ terran_marine: 2, terran_firebat: 1 })
  })

  it('NEW shape (UnitId.owner, no Unit.controller) — the main fixture, i.e. the mirrored wire today', () => {
    const { view } = run() // sampleWireView() default: new shape
    // Identical result to the OLD-shape test above — proving `unitOwner` makes the wire-shape
    // switch invisible to this derivation's output too.
    expect(view.localPlayer.unitCounts).toEqual({ terran_marine: 2, terran_firebat: 1 })
  })
})

describe('projectView — resource cards', () => {
  const cards = () => run().view.localPlayer.resourceCards

  it('maps MINERAL→crystal / GAS→gas, capacity→value, depletion→depleted, workers from working', () => {
    const byId = new Map(cards().map((c) => [c.id, c]))
    // res-tarsonis-1 (areaIndex 0): tarsonis has no REAL resourceArtManifest entry at area 0
    // (the real base-game Tarsonis only has resources at areas 1/2 — CatalogFixtures.
    // resourceCards()) — falls back to the crystal blank (Bug C, live-testing fix).
    expect(byId.get('res-tarsonis-1')).toMatchObject({
      type: 'crystal',
      value: 2,
      depleted: false,
      workersPlaced: 2,
      art: '/assets/resources/crystal-blank.png',
      planetId: 'tarsonis',
      areaIndex: 0,
    })
    expect(byId.get('res-tarsonis-2')).toMatchObject({ type: 'gas', value: 3, depleted: true, workersPlaced: 0 })
  })

  it('resolves real per-(planet, area) art honoring the depleted flag (Bug B/C manifest)', () => {
    const byId = new Map(cards().map((c) => [c.id, c]))
    // res-tarsonis-2 (areaIndex 1, depleted:true) -> the _depleted variant, never the normal one.
    expect(byId.get('res-tarsonis-2')!.art).toBe('/assets/resources/cards/tarsonis-2-depleted.jpg')
    // res-tarsonis-3 (areaIndex 2, not depleted) -> the real card, no longer the blank fallback.
    expect(byId.get('res-tarsonis-3')!.art).toBe('/assets/resources/cards/tarsonis-1.jpg')
  })

  it('maps a snake_case planet id to the squashed ui id and excludes cards not owned by me', () => {
    const ids = cards().map((c) => c.id)
    expect(ids).toContain('res-bhekarro-2') // bhekar_ro → bhekarro
    expect(ids).not.toContain('res-bhekarro-1') // owner null → excluded
  })

  it('adds the two synthetic default header cards with permanent-resource workers', () => {
    const byId = new Map(cards().map((c) => [c.id, c]))
    expect(byId.get('default-crystal')).toMatchObject({ isDefault: true, type: 'crystal', workersPlaced: 3, value: 4 })
    expect(byId.get('default-gas')).toMatchObject({ isDefault: true, type: 'gas', workersPlaced: 1, value: 2 })
  })
})

// (sc-boardgame/ui-browser#9) `depletionState` — the fine-grained sibling of `depleted` (which
// only collapses the wire cell to a boolean, losing the "which force-mine step" information
// `classifyStaging`/`worstDepletionOfType` need). Same `cell` read, just not collapsed.
describe('projectView — resource card depletionState (sc-boardgame/ui-browser#9)', () => {
  const cards = () => run().view.localPlayer.resourceCards

  it('is NONE for an undepleted card (res-tarsonis-1)', () => {
    const byId = new Map(cards().map((c) => [c.id, c]))
    expect(byId.get('res-tarsonis-1')).toMatchObject({ depletionState: 'NONE' })
  })

  it('is FULLY_DEPLETED for a card whose wire depletion cell says so (res-tarsonis-2)', () => {
    const byId = new Map(cards().map((c) => [c.id, c]))
    expect(byId.get('res-tarsonis-2')).toMatchObject({ depletionState: 'FULLY_DEPLETED' })
  })

  it('is PARTIALLY_DEPLETED for a card whose wire depletion cell says so', () => {
    const view = sampleWireView()
    const tarsonis = view.state.planets.find((p) => p.key === 'tarsonis')!.value
    tarsonis.depletion = ['NONE', 'PARTIALLY_DEPLETED', 'NONE']
    const byId = new Map(run(view).view.localPlayer.resourceCards.map((c) => [c.id, c]))
    expect(byId.get('res-tarsonis-2')).toMatchObject({ depletionState: 'PARTIALLY_DEPLETED' })
  })

  it('is undefined for the two synthetic default header cards — a permanent resource never depletes (RES-BG-060), so there is no wire cell to read', () => {
    const byId = new Map(cards().map((c) => [c.id, c]))
    expect(byId.get('default-crystal')?.depletionState).toBeUndefined()
    expect(byId.get('default-gas')?.depletionState).toBeUndefined()
  })
})

// [Iteration 12, R-C, doc 03 §3] `PlanetArea.depletion` — the GLOBAL BOARD FACT sibling of the
// owner-scoped `ResourceCardState.depletionState` above. The "redaction test" doc 05 §2's M0 row
// calls for: proving this reads straight off the wire `Planet.depletion[index]` for an area the
// VIEWER holds no resource card on at all — the whole point of this field existing separately from
// the resourceCards loop's own (owner-filtered) read of the same wire array.
describe('projectView — PlanetArea.depletion (Iteration 12, R-C)', () => {
  const areasOf = (id: string) => run().view.planets.find((p) => p.id === id)!.areas

  it('is the wire Planet.depletion[index] verbatim for tarsonis (raynor owns every tarsonis resource card here, so this alone would not distinguish it from the owner-scoped read)', () => {
    // sampleWireView's tarsonis: ['NONE', 'FULLY_DEPLETED', 'NONE']
    expect(areasOf('tarsonis').map((a) => a.depletion)).toEqual(['NONE', 'FULLY_DEPLETED', 'NONE'])
  })

  it('is visible for an area the viewer holds NO resource card on at all — the actual redaction-shaped proof (sc-boardgame/ui-browser fixture: bhekar_ro area 0 is owner:null, never raynor\'s)', () => {
    const view = sampleWireView()
    const bhekarRo = view.state.planets.find((p) => p.key === 'bhekar_ro')!.value
    bhekarRo.depletion = ['FULLY_DEPLETED', 'NONE', 'NONE']
    const result = run(view)
    // Confirm the premise: raynor (the viewer) owns no resourceCard for bhekar_ro area 0 — so if
    // depletion were (wrongly) read off the owner-scoped resourceCards path instead of the global
    // planetsById map, this area's depletion would be invisible/undefined here.
    expect(
      result.view.localPlayer.resourceCards.some(
        (c) => c.planetId === 'bhekarro' && c.areaIndex === 0,
      ),
    ).toBe(false)
    const areas = result.view.planets.find((p) => p.id === 'bhekarro')!.areas
    expect(areas[0]!.depletion).toBe('FULLY_DEPLETED')
  })

  it('is undefined — never a guessed "NONE" — when the wire depletion array has no cell for an area index', () => {
    const view = sampleWireView()
    const tarsonis = view.state.planets.find((p) => p.key === 'tarsonis')!.value
    tarsonis.depletion = [] // shorter than tarsonis's 3 areas
    const areas = run(view).view.planets.find((p) => p.id === 'tarsonis')!.areas
    expect(areas.map((a) => a.depletion)).toEqual([undefined, undefined, undefined])
  })
})

describe('projectView — resourceCardIdByUiId (Iteration 4, doc 03 §7)', () => {
  it('agrees with every emitted resourceCards[i].id, for planet cards and the two default headers', () => {
    const { view, index } = run()
    for (const card of view.localPlayer.resourceCards) {
      expect(index.resourceCardIdByUiId.has(card.id)).toBe(true)
    }
  })

  it('maps a planet card id to its wire AreaResourceCardId', () => {
    const { index } = run()
    expect(index.resourceCardIdByUiId.get('res-tarsonis-1')).toEqual({
      '@kind': 'AreaResourceCardId',
      planet: 'tarsonis',
      areaIndex: 0,
    })
  })

  it('maps the two default headers to their wire PermanentResourceId (MINERAL→index 0, GAS→index 1)', () => {
    const { index } = run()
    expect(index.resourceCardIdByUiId.get('default-crystal')).toEqual({
      '@kind': 'PermanentResourceId',
      owner: 'raynor',
      index: 0,
    })
    expect(index.resourceCardIdByUiId.get('default-gas')).toEqual({
      '@kind': 'PermanentResourceId',
      owner: 'raynor',
      index: 1,
    })
  })
})

describe('projectView — resourceSummary (computed, documented deviation)', () => {
  it('sums card values + workers per type (real + default cards)', () => {
    const summary = run().view.localPlayer.resourceSummary
    // crystal: tarsonis-1(2/2) + tarsonis-3(1/0) + bhekarro-2(2/0) + default(4/3)
    expect(summary.crystal).toEqual({ value: 9, workers: 5 })
    // gas: tarsonis-2(3/0) + default(2/1)
    expect(summary.gas).toEqual({ value: 5, workers: 1 })
  })
})

describe('projectView — z-axis route markers', () => {
  it('resolves both ends of a z-axis route to the SAME color via PlanetState.zAxisRouteMarkers', () => {
    const view = sampleWireView()
    view.state.routes.push({
      key: 2,
      value: {
        '@kind': 'ZAxisRoute',
        id: 2,
        majorEnd: { planet: 'tarsonis', side: 'NORTH' },
        minorEnd: { planet: 'vyctor_v', side: 'WEST' },
      },
    })
    const { view: projected } = projectView(view, catalog)
    const tarsonis = projected.planets.find((p) => p.id === 'tarsonis')!
    const vyctorv = projected.planets.find((p) => p.id === 'vyctorv')!
    const bhekarro = projected.planets.find((p) => p.id === 'bhekarro')!
    // ...and says which end is which, so the major end can render as the larger piece (#29).
    expect(tarsonis.zAxisRouteMarkers).toEqual([{ direction: 'U', colorName: 'yellow', end: 'major' }])
    expect(vyctorv.zAxisRouteMarkers).toEqual([{ direction: 'L', colorName: 'yellow', end: 'minor' }])
    // A placed planet with no z-axis route of its own still gets an (empty) array, never
    // undefined — mirrors the deprecated zAxisStubs' own "always populated, honestly" contract.
    expect(bhekarro.zAxisRouteMarkers).toEqual([])
  })
})

describe('projectView — phase mapping & degradation', () => {
  it('maps SETUP / PLANNING / REGROUPING / GAME_OVER from the bottom frame', () => {
    const setup: PlayerView = withStack('SetupFrame')
    expect(projectView(setup, catalog).view.phase).toBe('SETUP')
    expect(projectView(withStack('PlanningFrame'), catalog).view.phase).toBe('PLANNING')
    expect(projectView(withStack('RegroupingFrame'), catalog).view.phase).toBe('REGROUPING')
    expect(projectView(withStack('GameOverFrame'), catalog).view.phase).toBe('GAME_OVER')
  })

  it('does not throw when a ResearchFrame (M10.2, new in this iteration) sits on the stack', () => {
    // ResearchFrame isn't a case `frameToPhase`/`activePlayerOf` special-case (it's not this
    // stream's job to project a Research sub-screen — doc 09/README §5) — this just pins that the
    // wire-shape addition degrades gracefully (defensive default) rather than throwing.
    const view = sampleWireView()
    view.state.flow.stack = [
      { '@kind': 'ResearchFrame', order: { owner: 'raynor', type: 'RESEARCH', special: false, index: 0 }, planet: 'tarsonis', step: 'COMBAT_CARDS', purchasedCombatDeckCards: [] },
    ]
    expect(() => projectView(view, catalog)).not.toThrow()
    const result = projectView(view, catalog)
    expect(result.view.phase).toBe('EXECUTION') // falls back to the loop's EXECUTION default
  })

  it('does not throw and records a diagnostic for an unknown placed planet', () => {
    const view = sampleWireView()
    view.state.planets.push({ key: 'zzz_unknown', value: { id: 'zzz_unknown', inPlayerHand: null, depletion: [] } })
    const result = projectView(view, catalog)
    // Unknown planet is skipped from the map, but the derivation still succeeds.
    expect(result.view.planets.map((p) => p.id)).not.toContain('zzz_unknown')
    expect(result.index.layout.diagnostics.some((d) => d.includes('zzz_unknown'))).toBe(true)
  })
})

describe('projectView — ProjectionIndex.battle (Iteration 9, doc 01 §A.9)', () => {
  /** The sample view's stack with a `BattleFrame` pushed on top of it. Two of raynor's marines and
   *  kerrigan's zergling already sit on tarsonis, but in DIFFERENT areas — so area 0 contests
   *  raynor's two marines + firebat alone, which is all this index assertion needs. */
  function withBattleOnTop(): PlayerView {
    const view = sampleWireView()
    view.state.flow.stack = [
      {
        '@kind': 'BattleFrame',
        step: 'ESTABLISH_SKIRMISHES',
        awaiting: null,
        order: { owner: 'raynor', type: 'MOBILIZE', special: false, index: 0 },
        planet: 'tarsonis',
        areaIndex: 0,
        attacker: 'raynor',
        defender: 'kerrigan',
        skirmishes: [],
        pending: null,
        battleWideDetector: [],
        triggeredSplash: [],
        battleWideBonus: [],
        mustPlayCardsFirstFaceUp: null,
        pendingAdaptiveDraw: null,
        ...BASE_RULESET_BATTLE,
      },
      ...view.state.flow.stack,
    ]
    return view
  }

  it('is absent when the top frame is not a BattleFrame — an optional field, not an empty map', () => {
    // Additive by construction: every pre-existing index assertion in this file is untouched.
    expect(run().index.battle).toBeUndefined()
  })

  it('carries the wire UnitId for every contested-area unit while a battle is on top', () => {
    const { battle } = projectView(withBattleOnTop(), catalog).index
    expect(battle).toBeDefined()
    // raynor's two tarsonis-area-0 marines plus his firebat; kerrigan's zergling is in area 1.
    expect([...battle!.unitIdByCombatUnitId.keys()].sort()).toEqual([
      'bu-raynor|terran_firebat|9',
      'bu-raynor|terran_marine|2',
      'bu-raynor|terran_marine|5',
    ])
    expect(battle!.unitIdByCombatUnitId.get('bu-raynor|terran_marine|5')).toEqual({
      owner: 'raynor',
      type: 'terran_marine',
      index: 5,
    })
  })

  it('is absent when a BattleFrame sits BELOW the top frame (topFrame, not findFrame)', () => {
    const view = withBattleOnTop()
    view.state.flow.stack = [...view.state.flow.stack.slice(1), view.state.flow.stack[0]!]
    expect(projectView(view, catalog).index.battle).toBeUndefined()
  })
})

/** A view whose bottom-most frame is replaced, to test the phase mapping in isolation. */
function withStack(kind: string): PlayerView {
  const view = sampleWireView()
  const frame = frameOf(kind)
  view.state.flow.stack = [frame]
  return view
}

function frameOf(kind: string): PlayerView['state']['flow']['stack'][number] {
  switch (kind) {
    case 'SetupFrame':
      return {
        '@kind': 'SetupFrame',
        step: 'PLACE_STARTING_FORCES',
        pendingBaseDecision: null,
        pendingZAxisRoutePlacement: [],
        pendingLeadershipChoice: null,
        pendingInstallationDecision: null,
      }
    case 'PlanningFrame':
      return {
        '@kind': 'PlanningFrame',
        pending: ['raynor'],
        pendingPreemptiveActionChoices: [],
        pendingUnexpectedActionChoices: [],
        ...BASE_RULESET_PLANNING,
      }
    case 'RegroupingFrame':
      return {
        '@kind': 'RegroupingFrame',
        step: 'RETRIEVE_WORKERS',
        owesDiscard: [],
        pendingStrategyChoices: [],
        ...BASE_RULESET_REGROUPING,
      }
    case 'GameOverFrame':
      // Engine `0e05081` replaced `kind: VictoryKind` with the full `VictoryResolution`, which
      // carries WHY the game ended, not just what kind of ending it was.
      return {
        '@kind': 'GameOverFrame',
        resolution: {
          '@kind': 'Normal',
          thresholds: [{ key: 'raynor', value: 15 }],
          crossers: ['raynor'],
          tiebreak: { decidedBy: null, standings: [] },
        },
        winners: ['raynor'],
      }
    default:
      return { '@kind': 'ExecutionFrame', current: 'raynor', revealed: null, ...BASE_RULESET_EXECUTION }
  }
}

/**
 * Brood War board tokens with no type of their own: Tactical Mastery's special conquest-point tokens
 * and the Defend order's guard tokens (`{ id: {owner, index}, planet, areaIndex }` both). Each is
 * projected onto its own planet and area, like an installation.
 */
describe('projectView — conquest-point and guard tokens', () => {
  const token = (owner: string, index: number, planet: string, areaIndex: number) => ({
    key: { owner, index },
    value: { id: { owner, index }, planet, areaIndex },
  })

  it('puts each token on its own planet, in its own area, with its owner', () => {
    const wire = sampleWireView()
    wire.state.conquestPointTokens = [
      token('raynor', 0, 'tarsonis', 1),
      token('raynor', 1, 'vyctor_v', 2),
    ] as unknown as typeof wire.state.conquestPointTokens
    wire.state.guardTokens = [token('kerrigan', 0, 'tarsonis', 1)] as unknown as typeof wire.state.guardTokens
    const { view } = run(wire)
    const tarsonis = view.planets.find((p) => p.id === 'tarsonis')!
    expect(tarsonis.conquestPointTokens).toEqual([{ id: 'cpt-tarsonis-a1-raynor-0', ownerId: 'raynor', areaIndex: 1 }])
    expect(tarsonis.guardTokens).toEqual([{ id: 'guard-tarsonis-a1-kerrigan-0', ownerId: 'kerrigan', areaIndex: 1 }])
    expect(view.planets.find((p) => p.id === 'vyctorv')!.conquestPointTokens).toEqual([
      { id: 'cpt-vyctorv-a2-raynor-1', ownerId: 'raynor', areaIndex: 2 },
    ])
    expect(view.planets.find((p) => p.id === 'bhekarro')!.guardTokens).toEqual([])
  })

  it('tolerates a wire with neither list at all (pre-BW6)', () => {
    const wire = sampleWireView()
    delete (wire.state as { conquestPointTokens?: unknown }).conquestPointTokens
    delete (wire.state as { guardTokens?: unknown }).guardTokens
    for (const p of run(wire).view.planets) {
      expect(p.conquestPointTokens).toEqual([])
      expect(p.guardTokens).toEqual([])
    }
  })
})
