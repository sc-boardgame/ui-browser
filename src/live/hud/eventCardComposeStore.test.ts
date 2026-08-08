/**
 * eventCardComposeStore — colocated test (iteration 12, M1), on `retreatPickerStore.test.ts`'s
 * shape.
 *
 * Two things are tested here and the second is the important one:
 *
 *  1. the store's own mechanics — toggle semantics, the branch/model pairing, the clear-down;
 *  2. **hazard H10, executably.** `toResolution(model, selection)` throws at RUNTIME on a kind
 *     mismatch and there is no type error to warn you, because both arguments are wide unions. The
 *     block at the bottom crosses all 12 model kinds with all 12 selection kinds and asserts the
 *     diagonal succeeds and every off-diagonal cell throws — 144 cells, which is the only honest
 *     way to state "carry the model you used for the bounds all the way through to the submit."
 *     This is the seam every later composer (M4, M8, M9, M10) will walk through.
 */
import { beforeEach, describe, expect, it } from 'vitest'
import { toResolution } from 'sc-console/core'
import type { ResolutionModel, ResolutionSelection } from 'sc-console/core'
import { useEventCardComposeStore } from './eventCardComposeStore'
import type { EventCardTarget } from '../eventCardTargets'

const model = (o: Record<string, unknown>): ResolutionModel => o as unknown as ResolutionModel
const selection = (o: Record<string, unknown>): ResolutionSelection => o as unknown as ResolutionSelection

const EMPTY_LIST = { items: [], total: 0, noun: 'things' }
const AREA_ID = { '@kind': 'AreaResourceCardId', planet: 'char', areaIndex: 0 }

beforeEach(() => {
  useEventCardComposeStore.getState().clear()
})

// ── the store's own mechanics ─────────────────────────────────────────────────────────────────

describe('eventCardComposeStore', () => {
  it('starts empty — nothing selected, no branch, no model', () => {
    const s = useEventCardComposeStore.getState()
    expect(s.branch).toBeNull()
    expect(s.model).toBeNull()
    expect(s.picked).toEqual([])
  })

  it('setBranch records the branch AND its model together — the H10 pairing', () => {
    // One call, not two, because recording a branch without the model it came from is exactly the
    // state that makes `toResolution` throw later. There is deliberately no `setBranch(kind)`.
    const m = model({ kind: 'gainTransports', count: 1, routes: EMPTY_LIST })
    useEventCardComposeStore.getState().setBranch('route', m)
    expect(useEventCardComposeStore.getState().branch).toBe('route')
    // `toBe`, not `toEqual`: the model object carried through must be the SAME one the bounds were
    // read off, never a structural copy that could have come from a second `resolutionModelsFor`.
    expect(useEventCardComposeStore.getState().model).toBe(m)
  })

  it('entering a branch drops any partial pick from the previous one', () => {
    const store = useEventCardComposeStore.getState()
    store.toggle({ kind: 'area', planet: 'char', areaIndex: 0 })
    expect(useEventCardComposeStore.getState().picked).toHaveLength(1)
    store.setBranch('route', model({ kind: 'chooseRoute', routes: EMPTY_LIST }))
    expect(useEventCardComposeStore.getState().picked).toEqual([])
  })

  it('toggle adds, and a repeat click on the SAME target removes it', () => {
    const store = useEventCardComposeStore.getState()
    const a: EventCardTarget = { kind: 'area', planet: 'char', areaIndex: 0 }
    const b: EventCardTarget = { kind: 'area', planet: 'char', areaIndex: 1 }
    store.toggle(a)
    store.toggle(b)
    expect(useEventCardComposeStore.getState().picked).toEqual([a, b])
    store.toggle(a)
    expect(useEventCardComposeStore.getState().picked).toEqual([b])
  })

  it('toggle compares by structural identity, not by object identity', () => {
    // A click handler builds its target from the candidate it matched, so the same area clicked
    // twice arrives as two different objects. Comparing by reference would make the second click
    // add a duplicate instead of removing the first.
    const store = useEventCardComposeStore.getState()
    store.toggle({ kind: 'area', planet: 'char', areaIndex: 0 })
    store.toggle({ kind: 'area', planet: 'char', areaIndex: 0 })
    expect(useEventCardComposeStore.getState().picked).toEqual([])
  })

  it('preserves click ORDER — the pick sequence is part of the answer for an ordered composition', () => {
    const store = useEventCardComposeStore.getState()
    store.toggle({ kind: 'routeEnd', route: 3, majorEnd: true })
    store.toggle({ kind: 'routeEnd', route: 8, majorEnd: false })
    expect(useEventCardComposeStore.getState().picked.map((t) => (t.kind === 'routeEnd' ? t.route : -1))).toEqual([
      3, 8,
    ])
  })

  it('clear empties all three fields at once', () => {
    const store = useEventCardComposeStore.getState()
    store.setBranch('area', model({ kind: 'depleteAreas', max: 2, optional: true, areas: EMPTY_LIST }))
    store.toggle({ kind: 'area', planet: 'char', areaIndex: 0 })
    store.clear()
    const s = useEventCardComposeStore.getState()
    expect([s.branch, s.model, s.picked]).toEqual([null, null, []])
  })
})

// ── hazard H10: `toResolution` throws at RUNTIME on a model/selection kind mismatch ───────────
// (`07-implementation-seams.md` §3 step 4, `04-milestones.md` §5 H10.)

/** All 12 model kinds and the ONE selection kind each of them demands. The 13th `ResolutionModel`
 *  member, `{kind:'none'}`, has no `ResolutionSelection` counterpart at all and is therefore not a
 *  composable branch — which is itself asserted below. */
const PAIRS: { kind: string; model: ResolutionModel; selection: ResolutionSelection }[] = [
  {
    kind: 'gainUnits',
    model: model({ kind: 'gainUnits', options: EMPTY_LIST, destinations: EMPTY_LIST }),
    selection: selection({ kind: 'gainUnits', optionIndex: 0, planet: 'char', areaIndex: 1 }),
  },
  {
    kind: 'gainTransports',
    model: model({ kind: 'gainTransports', count: 1, routes: EMPTY_LIST }),
    selection: selection({ kind: 'gainTransports', routes: [4] }),
  },
  {
    kind: 'depleteAreas',
    model: model({ kind: 'depleteAreas', max: 2, optional: true, areas: EMPTY_LIST }),
    selection: selection({ kind: 'depleteAreas', areas: [AREA_ID] }),
  },
  {
    kind: 'undepleteArea',
    model: model({ kind: 'undepleteArea', areas: EMPTY_LIST }),
    selection: selection({ kind: 'undepleteArea', area: null }),
  },
  {
    kind: 'relocateTransports',
    model: model({ kind: 'relocateTransports', max: 2, transports: EMPTY_LIST, routes: EMPTY_LIST }),
    selection: selection({ kind: 'relocateTransports', moves: [{ transport: { owner: 'p1', index: 0 }, route: 7 }] }),
  },
  {
    kind: 'chooseRoute',
    model: model({ kind: 'chooseRoute', routes: EMPTY_LIST }),
    selection: selection({ kind: 'chooseRoute', route: 12 }),
  },
  {
    kind: 'swapZAxis',
    model: model({ kind: 'swapZAxis', ends: EMPTY_LIST }),
    selection: selection({
      kind: 'swapZAxis',
      routeA: 3,
      routeAMajorEnd: true,
      routeB: 8,
      routeBMajorEnd: false,
    }),
  },
  {
    kind: 'relocateUnits',
    model: model({ kind: 'relocateUnits', max: 2, units: EMPTY_LIST, destinations: EMPTY_LIST }),
    selection: selection({
      kind: 'relocateUnits',
      units: [{ owner: 'p1', index: 0 }],
      planet: 'char',
      areaIndex: 1,
    }),
  },
  {
    kind: 'purchaseBuildingOrModule',
    model: model({ kind: 'purchaseBuildingOrModule', free: false, discount: {}, upgrades: EMPTY_LIST }),
    selection: selection({ kind: 'purchaseBuildingOrModule', upgrade: {}, payment: {} }),
  },
  {
    kind: 'purchaseTechnology',
    model: model({
      kind: 'purchaseTechnology',
      free: false,
      discount: {},
      addOneToHandAllowed: false,
      techs: EMPTY_LIST,
    }),
    selection: selection({ kind: 'purchaseTechnology', techName: 'x', payment: {}, addOneToHand: false }),
  },
  {
    kind: 'chooseOpponentsEventCard',
    model: model({ kind: 'chooseOpponentsEventCard', cards: EMPTY_LIST }),
    selection: selection({ kind: 'chooseOpponentsEventCard', card: 21 }),
  },
  {
    kind: 'endDrawsNear',
    model: model({ kind: 'endDrawsNear', conquestPoints: 1, executable: EMPTY_LIST, needingResolution: [] }),
    selection: selection({ kind: 'endDrawsNear', executeCard: null }),
  },
]

describe('H10 — the model carried in this store is the one `toResolution` must be called with', () => {
  it('covers all 12 composable model kinds', () => {
    expect(PAIRS).toHaveLength(12)
    expect(new Set(PAIRS.map((p) => p.kind)).size).toBe(12)
  })

  for (const pair of PAIRS) {
    it(`${pair.kind}: the MATCHING selection converts without throwing`, () => {
      expect(() => toResolution(pair.model, pair.selection)).not.toThrow()
    })
  }

  it('EVERY mismatched (model, selection) pair throws — 132 off-diagonal cells', () => {
    let mismatches = 0
    for (const m of PAIRS) {
      for (const s of PAIRS) {
        if (m.kind === s.kind) continue
        mismatches += 1
        expect(() => toResolution(m.model, s.selection), `${m.kind} × ${s.kind}`).toThrow(/does not match model/)
      }
    }
    expect(mismatches).toBe(12 * 11)
  })

  it('the store round-trips the model by REFERENCE, so the submit uses the bounds model', () => {
    // The executable form of "never re-derive the model at submit time": what comes out of the
    // store is `toBe`-identical to what went in, so a composer that reads it cannot accidentally
    // be holding the OTHER model off a split-effect card's two-element array.
    for (const pair of PAIRS) {
      useEventCardComposeStore.getState().setModel(pair.model)
      const stored = useEventCardComposeStore.getState().model!
      expect(stored).toBe(pair.model)
      expect(() => toResolution(stored, pair.selection), pair.kind).not.toThrow()
    }
  })

  it('the split-effect case, concretely: picking the WRONG model off a two-element array throws', () => {
    // `resolutionModelsFor` returns TWO models for Emergency Rerouting / Invasion Preparation.
    // This is the crash, reproduced: the player chose "gain a transport", the composer re-derived
    // and grabbed models[0].
    const models = [
      model({ kind: 'relocateTransports', max: 2, transports: EMPTY_LIST, routes: EMPTY_LIST }),
      model({ kind: 'gainTransports', count: 1, routes: EMPTY_LIST }),
    ]
    const gainSelection = selection({ kind: 'gainTransports', routes: [4] })
    expect(() => toResolution(models[0]!, gainSelection)).toThrow(/does not match model/)
    // …and the fix, which is the whole reason `branch` and `model` are set in one call.
    useEventCardComposeStore.getState().setBranch('route', models[1]!)
    expect(() => toResolution(useEventCardComposeStore.getState().model!, gainSelection)).not.toThrow()
  })

  it('`{kind:"none"}` is a `ResolutionModel` with NO selection counterpart — never a composable branch', () => {
    // Core's union has 13 members; only 12 are composable. A composer that stored `none` would
    // throw for every selection, so this states plainly that it is not one of the 12.
    expect(PAIRS.some((p) => p.kind === 'none')).toBe(false)
    for (const pair of PAIRS) {
      expect(() => toResolution(model({ kind: 'none' }), pair.selection), pair.kind).toThrow(
        /does not match model/,
      )
    }
  })
})
