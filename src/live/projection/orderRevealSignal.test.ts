import { BASE_RULESET_EXECUTION } from '../../engine/__fixtures__/baseRuleset.js'
import { describe, it, expect } from 'vitest'
import type { LoggedEvent, PlayerView as WirePlayerView } from 'sc-console/core'
import {
  effectiveOrderKind,
  liveOrderRevealSignals,
  pendingRevealFromView,
} from './orderRevealSignal'
import type { OrderRevealSignal, PendingOrderReveal } from './orderRevealSignal'

function logged(seq: number, event: { '@kind': string; [k: string]: unknown }): LoggedEvent {
  return { seq, event, receivedAt: seq }
}

const revealed = (seq: number, owner: string, type: string, planet: string): LoggedEvent =>
  logged(seq, { '@kind': 'OrderRevealed', owner, type, planet, special: false })
const placed = (seq: number, owner: string, planet: string): LoggedEvent =>
  logged(seq, { '@kind': 'OrderPlaced', owner, planet })
const returned = (seq: number, owner: string, planet: string): LoggedEvent =>
  logged(seq, { '@kind': 'OrderReturned', owner, planet })
const newRound = (seq: number): LoggedEvent =>
  logged(seq, {
    '@kind': 'PlanningPhaseBegan',
    firstPlayer: 'raynor',
    pending: [],
    pendingPreemptiveActionChoices: [],
  })

/** A wire view whose flow stack is exactly `stack` — everything else `projectView` reads is
 *  irrelevant to the two functions under test here. */
function viewWithStack(stack: unknown[]): WirePlayerView {
  return { state: { flow: { stack } } } as unknown as WirePlayerView
}

/** The Planning Phase: a `PlanningFrame`, no `ExecutionFrame` anywhere. */
const planningView = viewWithStack([
  {
    '@kind': 'PlanningFrame',
    pending: ['raynor'],
    pendingPreemptiveActionChoices: [],
    pendingUnexpectedActionChoices: [],
  },
])
/** Execution, nobody has revealed yet. */
const executionIdleView = viewWithStack([
  { '@kind': 'ExecutionFrame', current: 'raynor', revealed: null, ...BASE_RULESET_EXECUTION },
])
/** Execution, `owner` has revealed an order of `type` (planet unknowable from the view). */
const revealOpenView = (owner: string, type: string, special = false): WirePlayerView =>
  viewWithStack([
    {
      '@kind': 'ExecutionFrame',
      current: owner,
      revealed: { owner, type, special, index: 0 },
      ...BASE_RULESET_EXECUTION,
    },
  ])

describe('liveOrderRevealSignals', () => {
  it('maps a real OrderRevealed event to its ui planet id and kind', () => {
    const result = liveOrderRevealSignals([revealed(10, 'raynor', 'BUILD', 'tarsonis')])
    expect(result.get('tarsonis')).toEqual({ seq: 10, ownerId: 'raynor', kind: 'build' })
  })

  it('translates snake_case engine planet ids to their ui/manifest id', () => {
    const result = liveOrderRevealSignals([revealed(1, 'kerrigan', 'MOBILIZE', 'bhekar_ro')])
    expect(result.get('bhekarro')).toEqual({ seq: 1, ownerId: 'kerrigan', kind: 'mobilize' })
  })

  it('keeps only the NEWEST reveal per planet, by seq and not by array position', () => {
    const result = liveOrderRevealSignals([
      revealed(5, 'raynor', 'BUILD', 'tarsonis'),
      revealed(50, 'kerrigan', 'RESEARCH', 'tarsonis'),
      revealed(20, 'raynor', 'MOBILIZE', 'tarsonis'), // out-of-order arrival must not win
    ])
    expect(result.get('tarsonis')).toEqual({ seq: 50, ownerId: 'kerrigan', kind: 'research' })
  })

  it('ignores every unrelated event kind in the log', () => {
    expect(
      liveOrderRevealSignals([logged(2, { '@kind': 'ExecutionTurnAdvanced', next: 'kerrigan' })])
        .size,
    ).toBe(0)
  })

  it('degrades (skips), never throws, on a malformed or partially-redacted OrderRevealed entry', () => {
    const events = [
      logged(1, { '@kind': 'OrderRevealed', owner: 'raynor', type: 'BUILD' }), // no planet
      logged(2, {
        '@kind': 'OrderRevealed',
        owner: 'raynor',
        type: 'BUILD',
        planet: 'zzz_unknown',
      }),
      logged(3, {
        '@kind': 'OrderRevealed',
        owner: 'raynor',
        type: 'WHATEVER',
        planet: 'tarsonis',
      }),
      logged(4, { '@kind': 'OrderRevealed' }), // everything missing
    ]
    expect(() => liveOrderRevealSignals(events)).not.toThrow()
    expect(liveOrderRevealSignals(events).size).toBe(0)
  })

  it('returns an empty map for an empty log', () => {
    expect(liveOrderRevealSignals([]).size).toBe(0)
  })

  // ── RETIREMENT: a signal must never outlive the order it described ────────────────────────
  // (regression: the previous implementation kept the newest reveal per planet FOREVER)

  it('REGRESSION: retires a planet signal the moment a new order is PLACED there', () => {
    const result = liveOrderRevealSignals([
      revealed(10, 'raynor', 'BUILD', 'abaddon'),
      returned(11, 'raynor', 'abaddon'),
      newRound(12),
      placed(13, 'raynor', 'abaddon'),
    ])
    expect(result.get('abaddon')).toBeUndefined()
  })

  it('REGRESSION: an OrderPlaced alone retires the signal, even without a round boundary', () => {
    const result = liveOrderRevealSignals([
      revealed(10, 'raynor', 'RESEARCH', 'braken'),
      placed(11, 'raynor', 'braken'),
    ])
    expect(result.get('braken')).toBeUndefined()
  })

  it('retires a planet signal when the revealed token RETURNS to its owner', () => {
    const result = liveOrderRevealSignals([
      revealed(10, 'raynor', 'BUILD', 'tarsonis'),
      returned(11, 'raynor', 'tarsonis'),
    ])
    expect(result.get('tarsonis')).toBeUndefined()
  })

  it('retires signals via the M11.6 bonus order placements too', () => {
    const preemptive = liveOrderRevealSignals([
      revealed(1, 'raynor', 'BUILD', 'tarsonis'),
      logged(2, { '@kind': 'PreemptiveActionUsed', player: 'raynor', card: 4, planet: 'tarsonis' }),
    ])
    expect(preemptive.get('tarsonis')).toBeUndefined()
    const unexpected = liveOrderRevealSignals([
      revealed(1, 'raynor', 'BUILD', 'tarsonis'),
      logged(2, { '@kind': 'UnexpectedActionUsed', player: 'raynor', card: 4, planet: 'tarsonis' }),
    ])
    expect(unexpected.get('tarsonis')).toBeUndefined()
  })

  it('REGRESSION: a NEW ROUND clears every signal at once', () => {
    const result = liveOrderRevealSignals([
      revealed(10, 'raynor', 'BUILD', 'abaddon'),
      revealed(11, 'kerrigan', 'MOBILIZE', 'braken'),
      newRound(20),
    ])
    expect(result.size).toBe(0)
  })

  it('REGRESSION: a NEW GAME (its first PlanningPhaseBegan) clears a persisted tail', () => {
    // `consoleStore.eventTail` survives a reload and is only reset by `connect()`, so a second
    // game played against the same base URL can carry the previous game's reveals in front of it.
    const result = liveOrderRevealSignals([
      revealed(10, 'raynor', 'BUILD', 'abaddon'),
      logged(11, { '@kind': 'GameEnded', kind: 'CONQUEST', winners: ['raynor'] }),
      newRound(12),
      placed(13, 'raynor', 'abaddon'),
    ])
    expect(result.size).toBe(0)
  })

  it('retires only the planet named, leaving other planets alone', () => {
    const result = liveOrderRevealSignals([
      revealed(10, 'raynor', 'BUILD', 'abaddon'),
      revealed(11, 'raynor', 'MOBILIZE', 'braken'),
      placed(12, 'raynor', 'abaddon'),
    ])
    expect(result.get('abaddon')).toBeUndefined()
    expect(result.get('braken')).toEqual({ seq: 11, ownerId: 'raynor', kind: 'mobilize' })
  })

  it('replays retirement in SEQ order, not array order', () => {
    // Same three events as the "OrderPlaced retires" case, shuffled: the placement (seq 11) still
    // has to be applied AFTER the reveal (seq 10).
    const result = liveOrderRevealSignals([
      placed(11, 'raynor', 'braken'),
      revealed(10, 'raynor', 'RESEARCH', 'braken'),
    ])
    expect(result.get('braken')).toBeUndefined()
  })

  it('degrades safely when a retiring event has no readable planet (drops everything)', () => {
    const result = liveOrderRevealSignals([
      revealed(1, 'raynor', 'BUILD', 'tarsonis'),
      logged(2, { '@kind': 'OrderPlaced', owner: 'raynor' }), // planet missing
    ])
    expect(result.size).toBe(0)
  })
})

describe('pendingRevealFromView', () => {
  it('REGRESSION: reports NO pending reveal during the Planning Phase', () => {
    expect(pendingRevealFromView(planningView)).toBeNull()
  })

  it('reports no pending reveal during Execution until an order is actually revealed', () => {
    expect(pendingRevealFromView(executionIdleView)).toBeNull()
  })

  it('reports the revealing owner and the revealed TYPE from ExecutionFrame.revealed', () => {
    expect(pendingRevealFromView(revealOpenView('raynor', 'RESEARCH'))).toEqual({
      ownerId: 'raynor',
      kind: 'research',
      special: false,
    })
  })

  it('says whether the revealed order is special', () => {
    expect(pendingRevealFromView(revealOpenView('raynor', 'BUILD', true))?.special).toBe(true)
  })

  it('stays open while a Build/Research sub-frame sits above the ExecutionFrame (execution in progress)', () => {
    // `ExecutionFrame.revealed` is only cleared on OrderReturned, so the pending reveal must
    // survive the reveal→execute handover — otherwise the rendered kind blinks and re-flips.
    const executing = viewWithStack([
      {
        '@kind': 'BuildFrame',
        step: 'UNITS',
        order: { owner: 'raynor', type: 'BUILD', special: false, index: 0 },
        planet: 'tarsonis',
      },
      {
        '@kind': 'ExecutionFrame',
        current: 'raynor',
        revealed: { owner: 'raynor', type: 'BUILD', special: false, index: 0 },
        ...BASE_RULESET_EXECUTION,
      },
    ])
    expect(pendingRevealFromView(executing)).toEqual({
      ownerId: 'raynor',
      kind: 'build',
      special: false,
    })
  })

  it('degrades to null on a missing/garbled view rather than throwing', () => {
    expect(pendingRevealFromView(undefined)).toBeNull()
    expect(pendingRevealFromView({} as unknown as WirePlayerView)).toBeNull()
    expect(
      pendingRevealFromView(
        viewWithStack([
          {
            '@kind': 'ExecutionFrame',
            current: 'raynor',
            revealed: { owner: 'raynor', type: 'NONSENSE', special: false, index: 0 },
            ...BASE_RULESET_EXECUTION,
          },
        ]),
      ),
    ).toBeNull()
  })
})

describe('effectiveOrderKind', () => {
  const buildSignal: OrderRevealSignal = { seq: 3, ownerId: 'raynor', kind: 'build' }
  const buildPending: PendingOrderReveal = { ownerId: 'raynor', kind: 'build', special: false }

  it('trusts the view kind once it has resolved, ignoring any reveal signal', () => {
    expect(effectiveOrderKind('mobilize', 'raynor', buildPending, buildSignal)).toBe('mobilize')
    expect(effectiveOrderKind('mobilize', 'raynor', null, undefined)).toBe('mobilize')
  })

  it('grants the reveal when the view says one is open and the event pins it to THIS planet', () => {
    // The original defect #4 path: the view can't attribute the reveal (ambiguous top token) so
    // `viewKind` stays 'unknown', but the view DOES say a build reveal is open and the event says
    // it happened here. The kind rendered is the VIEW's.
    expect(effectiveOrderKind('unknown', 'raynor', buildPending, buildSignal)).toBe('build')
  })

  it('grants the reveal of a Star order too', () => {
    const signal: OrderRevealSignal = { seq: 3, ownerId: 'raynor', kind: 'star' }
    const pending: PendingOrderReveal = { ownerId: 'raynor', kind: 'star', special: false }
    expect(effectiveOrderKind('unknown', 'raynor', pending, signal)).toBe('star')
  })

  it('REGRESSION: an event signal ALONE never asserts revealed-ness (no pending reveal in the view)', () => {
    // `pendingReveal === null` is the Planning Phase.
    expect(effectiveOrderKind('unknown', 'raynor', null, buildSignal)).toBe('unknown')
  })

  it('REGRESSION: the event may only REFINE the view — a signal whose kind disagrees is rejected', () => {
    const stale: OrderRevealSignal = { seq: 1, ownerId: 'raynor', kind: 'build' }
    const pendingResearch: PendingOrderReveal = {
      ownerId: 'raynor',
      kind: 'research',
      special: false,
    }
    expect(effectiveOrderKind('unknown', 'raynor', pendingResearch, stale)).toBe('unknown')
  })

  it('never attributes a reveal to the wrong owner, from either side', () => {
    const otherSignal: OrderRevealSignal = { seq: 9, ownerId: 'kerrigan', kind: 'build' }
    expect(effectiveOrderKind('unknown', 'raynor', buildPending, otherSignal)).toBe('unknown')
    const otherPending: PendingOrderReveal = { ownerId: 'kerrigan', kind: 'build', special: false }
    expect(effectiveOrderKind('unknown', 'raynor', otherPending, buildSignal)).toBe('unknown')
  })

  it('stays unknown with a pending reveal but no signal for this planet', () => {
    // The other stacks on the board during someone's reveal — exactly one planet may light up.
    expect(effectiveOrderKind('unknown', 'raynor', buildPending, undefined)).toBe('unknown')
  })
})

/**
 * The reported defect, replayed as the sequence of (event tail, wire view) snapshots the UI
 * actually sees. Each step asserts what `OrderSlots.tsx` would render for the TOP slot of
 * `abaddon`, whose top token is raynor's.
 */
describe('the reported defect, end to end', () => {
  const OWNER = 'raynor'
  const render = (
    tail: LoggedEvent[],
    view: WirePlayerView,
    viewKind: 'unknown' | 'build' | 'research',
  ): string =>
    effectiveOrderKind(
      viewKind,
      OWNER,
      pendingRevealFromView(view),
      liveOrderRevealSignals(tail).get('abaddon'),
    )

  // Round 1: raynor reveals and executes a BUILD order on abaddon, and it returns.
  const round1: LoggedEvent[] = [
    newRound(1),
    placed(2, OWNER, 'abaddon'),
    revealed(3, OWNER, 'BUILD', 'abaddon'),
    logged(4, { '@kind': 'BuildingStarted', owner: OWNER, planet: 'abaddon', step: 'UNITS' }),
    returned(5, OWNER, 'abaddon'),
  ]

  it('1. round 2 Planning: a fresh RESEARCH order placed on abaddon renders FACE-DOWN', () => {
    const tail = [...round1, newRound(6), placed(7, OWNER, 'abaddon')]
    expect(render(tail, planningView, 'unknown')).toBe('unknown')
  })

  it('2. Execution begins, nobody has revealed: still face-down', () => {
    const tail = [
      ...round1,
      newRound(6),
      placed(7, OWNER, 'abaddon'),
      logged(8, { '@kind': 'ExecutionPhaseBegan', firstPlayer: OWNER }),
    ]
    expect(render(tail, executionIdleView, 'unknown')).toBe('unknown')
  })

  it('3. RevealOrder on abaddon: flips to RESEARCH — the true type, and the unknown→known transition', () => {
    const tail = [
      ...round1,
      newRound(6),
      placed(7, OWNER, 'abaddon'),
      logged(8, { '@kind': 'ExecutionPhaseBegan', firstPlayer: OWNER }),
      revealed(9, OWNER, 'RESEARCH', 'abaddon'),
    ]
    expect(render(tail, revealOpenView(OWNER, 'RESEARCH'), 'unknown')).toBe('research')
  })

  it('4. ExecuteOrder: still RESEARCH — no second transition, so no second flip', () => {
    const tail = [
      ...round1,
      newRound(6),
      placed(7, OWNER, 'abaddon'),
      logged(8, { '@kind': 'ExecutionPhaseBegan', firstPlayer: OWNER }),
      revealed(9, OWNER, 'RESEARCH', 'abaddon'),
      logged(10, { '@kind': 'ResearchStarted', owner: OWNER, planet: 'abaddon' }),
    ]
    // Execute pushes a ResearchFrame, so `revealedSlotOrders` now resolves the kind itself —
    // the SAME value the reveal window was already showing, from a different source.
    const executingView = viewWithStack([
      {
        '@kind': 'ResearchFrame',
        order: { owner: OWNER, type: 'RESEARCH', special: false, index: 0 },
        planet: 'abaddon',
        step: 'COMBAT_CARDS',
        purchasedCombatDeckCards: [],
      },
      {
        '@kind': 'ExecutionFrame',
        current: OWNER,
        revealed: { owner: OWNER, type: 'RESEARCH', special: false, index: 0 },
        ...BASE_RULESET_EXECUTION,
      },
    ])
    expect(render(tail, executingView, 'research')).toBe('research')
    // …and it is equally stable if `gameStore`'s re-seed lags and `viewKind` is still 'unknown'.
    expect(render(tail, executingView, 'unknown')).toBe('research')
  })

  it("5. a second player's open reveal elsewhere never lights up raynor's abaddon token", () => {
    const tail = [
      ...round1,
      newRound(6),
      placed(7, OWNER, 'abaddon'),
      revealed(9, 'kerrigan', 'BUILD', 'braken'),
    ]
    expect(render(tail, revealOpenView('kerrigan', 'BUILD'), 'unknown')).toBe('unknown')
  })
})
