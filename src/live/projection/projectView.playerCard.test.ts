import { BASE_RULESET_EXECUTION, BASE_RULESET_PLANNING } from '../../engine/__fixtures__/baseRuleset.js'
import { describe, it, expect } from 'vitest'
import { projectView } from './projectView'
import { sampleWireView, sampleCatalog } from './__fixtures__/sampleWireView'
import type { PlayerView as WirePlayerView } from 'sc-console/core'

/**
 * [Iteration 16] The seven per-player fields `hud/left/PlayerCard.tsx` reads —
 * `ordersRemaining` / `workersAvailable` / `resources` / `combatCardsInHand` / `eventCardsDrawn` /
 * `moduleCounts` / `buildingLevels` — projected for EVERY player, not just the viewer.
 *
 * Its own test file rather than an edit to `projectView.test.ts`, per this repo's convention that a
 * milestone owns its new test files (and the precedent set right beside it by
 * `projectView.opponentEventCardsInPlay.test.ts`, the last milestone to widen `PlayerSummary`).
 *
 * The load-bearing risks, and why each has a test below rather than a comment:
 *
 *  1. **`handSizes` and `drawnEventCardCounts` OMIT THE VIEWER on purpose** (engine
 *     `PlayerView.java:269`/`:296` — "already visible in full"). Read naively, the local player's
 *     own card reports 0 combat cards and undercounts his event cards, on every view, forever, while
 *     every opponent's card looks right — the kind of defect that survives a screenshot review.
 *  2. **`PlanningFrame.pending` is a SCHEDULE, not a roster.** It carries one entry per remaining
 *     placement, with repeats (`RegroupingDecider.resolveStep10` builds it from
 *     `RoundQuery.fullPlacementSchedule`; `PlanningApplier.java:37` pops index 0 per placement). A
 *     `.includes()` or a `pending.length` would both be wrong, in different directions.
 *  3. **`PlayerResourceStat.available` is capacity MINUS workers already standing on it**, per CARD,
 *     floored per card, and it includes the permanent resources every player owns (`RES-BG-060`) —
 *     which are exactly the ones that can never contribute to `depletionExtra`.
 */
const catalog = sampleCatalog()
const run = (view: WirePlayerView = sampleWireView()) => projectView(view, catalog)
const playerOf = (view: WirePlayerView | undefined, id: string) =>
  run(view).view.players.find((p) => p.id === id)!

describe('projectView — PlayerCard fields, resources (iteration 16)', () => {
  // raynor's cards in the fixture, with their catalog capacities and his placed workers:
  //   tarsonis/0  MINERAL cap 2, 2 workers  -> 0 available; depletion NONE            -> +2
  //   tarsonis/1  GAS     cap 3, 0 workers  -> 3 available; depletion FULLY_DEPLETED  -> +0
  //   tarsonis/2  MINERAL cap 1, 0 workers  -> 1 available; depletion NONE            -> +2
  //   bhekar_ro/1 MINERAL cap 2, 0 workers  -> 2 available; depletion NONE            -> +2
  //   bhekar_ro/0 owner null                -> not his at all
  // plus the two permanent resources every player owns: MINERAL cap 4 (3 of his workers on it) -> 1,
  // GAS cap 2 (1 worker) -> 1. Permanents never force mine.
  it("the viewer's minerals: 4 available (0+1+2 from cards, +1 from the permanent), 6 more force-minable", () => {
    expect(playerOf(undefined, 'raynor').resources?.crystal).toEqual({ available: 4, depletionExtra: 6 })
  })

  it("the viewer's gas: 4 available (3 from the depleted card's untouched capacity, +1 permanent), 0 force-minable — its only gas card is FULLY_DEPLETED", () => {
    expect(playerOf(undefined, 'raynor').resources?.gas).toEqual({ available: 4, depletionExtra: 0 })
  })

  it('an OPPONENT gets real numbers too — kerrigan owns no area cards, so exactly her two permanents (4 mineral / 2 gas) and nothing force-minable', () => {
    const kerrigan = playerOf(undefined, 'kerrigan')
    expect(kerrigan.resources?.crystal).toEqual({ available: 4, depletionExtra: 0 })
    expect(kerrigan.resources?.gas).toEqual({ available: 2, depletionExtra: 0 })
  })

  it('available is floored PER CARD: a force-mined card (workers past capacity) contributes 0, it does not eat another card of the same type', () => {
    const view = sampleWireView()
    const raynor = view.state.players.find((e) => e.key === 'raynor')!.value
    // 5 workers on a capacity-2 card — over by 3. Its own contribution must clamp to 0, leaving
    // tarsonis/2 (1) + bhekar_ro/1 (2) + the permanent's remaining 1 = 4... minus nothing.
    raynor.workerPool.working = [
      { key: { '@kind': 'AreaResourceCardId', planet: 'tarsonis', areaIndex: 0 }, value: 5 },
    ]
    // With no permanent workers placed either, the permanent mineral now contributes its full 4.
    expect(playerOf(view, 'raynor').resources?.crystal.available).toBe(0 + 1 + 2 + 4)
  })

  it('force-mine headroom is 2 / 1 / 0 for NONE / PARTIALLY_DEPLETED / FULLY_DEPLETED (RES-BG-070/090/100)', () => {
    const view = sampleWireView()
    const tarsonis = view.state.planets.find((e) => e.key === 'tarsonis')!.value
    // tarsonis' three areas are raynor's cards 0 (MINERAL), 1 (GAS), 2 (MINERAL).
    tarsonis.depletion = ['PARTIALLY_DEPLETED', 'PARTIALLY_DEPLETED', 'FULLY_DEPLETED']
    const raynor = playerOf(view, 'raynor')
    // minerals: tarsonis/0 partial (+1), tarsonis/2 full (+0), bhekar_ro/1 still NONE (+2) = 3
    expect(raynor.resources?.crystal.depletionExtra).toBe(3)
    // gas: the one card is now partial rather than fully depleted = 1
    expect(raynor.resources?.gas.depletionExtra).toBe(1)
  })
})

describe('projectView — PlayerCard fields, orders remaining (iteration 16)', () => {
  /** Replaces the fixture's `ExecutionFrame` with an open Planning Phase whose remaining schedule
   *  is `pending` — the shape `RoundQuery.fullPlacementSchedule` produces (round-robin, repeated). */
  function planning(pending: string[]): WirePlayerView {
    const view = sampleWireView()
    view.state.flow.stack = [
      {
        '@kind': 'PlanningFrame',
        pending,
        pendingPreemptiveActionChoices: [],
        pendingUnexpectedActionChoices: [],
      ...BASE_RULESET_PLANNING,
      },
    ]
    return view
  }

  it('counts REPEATS in the schedule, per player — not its length, and not a membership check', () => {
    const view = planning(['raynor', 'kerrigan', 'raynor', 'kerrigan', 'raynor'])
    expect(playerOf(view, 'raynor').ordersRemaining).toBe(3)
    expect(playerOf(view, 'kerrigan').ordersRemaining).toBe(2)
  })

  it('a player absent from the remaining schedule has placed all of his: 0, not undefined', () => {
    const view = planning(['kerrigan'])
    expect(playerOf(view, 'raynor').ordersRemaining).toBe(0)
    expect(playerOf(view, 'kerrigan').ordersRemaining).toBe(1)
  })

  it('0 for everybody when no PlanningFrame is open at all (the fixture is mid-Execution)', () => {
    expect(playerOf(undefined, 'raynor').ordersRemaining).toBe(0)
    expect(playerOf(undefined, 'kerrigan').ordersRemaining).toBe(0)
  })

  it('finds the PlanningFrame even when another frame sits above it on the stack', () => {
    const view = planning(['raynor', 'raynor'])
    view.state.flow.stack = [
      { '@kind': 'ExecutionFrame', current: 'raynor', revealed: null, ...BASE_RULESET_EXECUTION },
      ...view.state.flow.stack,
    ]
    expect(playerOf(view, 'raynor').ordersRemaining).toBe(2)
  })
})

describe('projectView — PlayerCard fields, card counts (iteration 16)', () => {
  it("the VIEWER's combat-card count falls back to his own un-redacted hand — `handSizes` omits him by design", () => {
    // The fixture's `handSizes` has a kerrigan entry only; raynor's real hand is `[8, 15]`.
    expect(playerOf(undefined, 'raynor').combatCardsInHand).toBe(2)
  })

  it("an opponent's combat-card count comes from the opaque `handSizes` sidecar, never from her (empty, redacted) hand array", () => {
    expect(playerOf(undefined, 'kerrigan').combatCardsInHand).toBe(4)
  })

  it("the VIEWER's event-card count adds back his own Revealed / DrawnForImmediateExecution cards, which the sidecar omits", () => {
    const view = sampleWireView()
    view.state.eventCards = [
      { key: 40, value: { id: 40, location: { '@kind': 'DrawnUnread', player: 'raynor' } } },
      { key: 41, value: { id: 41, location: { '@kind': 'Revealed', player: 'raynor' } } },
      { key: 42, value: { id: 42, location: { '@kind': 'DrawnForImmediateExecution', player: 'raynor' } } },
      // Neither of these is a card raynor is holding — one is played out, one is gone.
      { key: 43, value: { id: 43, location: { '@kind': 'InPlayArea', player: 'raynor' } } },
      { key: 44, value: { id: 44, location: { '@kind': 'Discarded' } } },
    ]
    // The engine's sidecar would carry only the `DrawnUnread` one for him (1); the projection adds
    // his two visible ones back, so his card says 3 — the same three cards an opponent's card would
    // have reported for him.
    view.drawnEventCardCounts = [{ key: 'raynor', value: 1 }]
    expect(playerOf(view, 'raynor').eventCardsDrawn).toBe(3)
  })

  it("an opponent's event-card count is the sidecar verbatim — nothing is added back for a player who is not the viewer", () => {
    expect(playerOf(undefined, 'kerrigan').eventCardsDrawn).toBe(1)
  })
})

describe('projectView — PlayerCard fields, workers / modules / buildings (iteration 16)', () => {
  it('workersAvailable is the wire Worker Pool, for both players', () => {
    expect(playerOf(undefined, 'raynor').workersAvailable).toBe(4)
    expect(playerOf(undefined, 'kerrigan').workersAvailable).toBe(5)
  })

  it("moduleCounts carries every module type, with a real per-type count — including one bought TWICE", () => {
    expect(playerOf(undefined, 'raynor').moduleCounts).toEqual({
      SUPPLY: 1,
      RESEARCH_AND_DEVELOPMENT: 0,
      AIR_SUPPORT: 2,
      DEFENSIVE: 0,
      ASSIST: 0,
      OFFENSIVE: 0,
    })
  })

  it('a player who has bought no modules gets explicit zeros, not an empty map — the card still draws his empty spaces', () => {
    expect(playerOf(undefined, 'kerrigan').moduleCounts).toEqual({
      SUPPLY: 0,
      RESEARCH_AND_DEVELOPMENT: 0,
      AIR_SUPPORT: 0,
      DEFENSIVE: 0,
      ASSIST: 0,
      OFFENSIVE: 0,
    })
  })

  it('buildingLevels is the per-track map, with an unbuilt track ABSENT rather than 0 (BuildingLevels\' own contract)', () => {
    expect(playerOf(undefined, 'raynor').buildingLevels).toEqual({ FIRST: 1 })
    expect(playerOf(undefined, 'kerrigan').buildingLevels).toEqual({})
  })
})

describe('projectView — the local player\'s round resource tokens (RES-BW-105)', () => {
  it('maps Player.resourceTokens onto localPlayer.resourceTokens, MINERAL as crystal', () => {
    const view = sampleWireView()
    const raynor = view.state.players.find((e) => e.key === 'raynor')!.value
    raynor.resourceTokens = [
      { key: 'MINERAL', value: 2 },
      { key: 'GAS', value: 1 },
    ]
    expect(run(view).view.localPlayer.resourceTokens).toEqual({ crystal: 2, gas: 1 })
  })

  it('reads as none when the player holds no tokens', () => {
    expect(run().view.localPlayer.resourceTokens).toEqual({ crystal: 0, gas: 0 })
  })
})

describe('projectView — resource tokens count toward PlayerCard available resources (RES-BW-105)', () => {
  it("adds each player's tokens to that type's available, never to force-minable headroom", () => {
    const view = sampleWireView()
    const kerrigan = view.state.players.find((e) => e.key === 'kerrigan')!.value
    kerrigan.resourceTokens = [
      { key: 'MINERAL', value: 2 },
      { key: 'GAS', value: 1 },
    ]
    const p = playerOf(view, 'kerrigan')
    expect(p.resources?.crystal).toEqual({ available: 4 + 2, depletionExtra: 0 })
    expect(p.resources?.gas).toEqual({ available: 2 + 1, depletionExtra: 0 })
  })
})
