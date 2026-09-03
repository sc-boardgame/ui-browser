// @vitest-environment jsdom
/**
 * The hook-level gate tests for `liveReact.ts` — written by the Iteration-6 test audit, because
 * this module had **no colocated test file at all** while Iteration 6 added nine new hooks to it.
 *
 * ## Why this file exists, and what it is NOT duplicating
 *
 * Every hook in `liveReact.ts` is deliberately thin: a `useIsLiveMode()` gate plus one or two
 * narrow store selectors wrapped around a pure function that is already tested beside its own
 * module (`commandsArea.test.ts`, `technologyCost.test.ts`, `buildStepFlow.test.ts`,
 * `liveGestures.test.ts`, …). This file therefore does **not** re-test any of that logic. It tests
 * the ONE thing living only in the hook — **the mode gate** — which is
 * `docs/agents/tasks/iteration6/README.md` §4's first scope boundary:
 *
 * > *"Mock mode stays byte-identical. Every new behaviour is gated at the gesture entry point
 * > (`liveModeActive()` / `useIsLiveMode()`), never inside `gameStore`."*
 *
 * A gate that has silently stopped gating is exactly the class of defect the README calls out and
 * the class this repo's own history keeps producing: it does not crash, it does not fail a pure
 * test, it just makes mock mode start behaving like live mode — highlighted areas, an overlay page,
 * a populated Commands bar, all against a `legal` list that mock has no business reading. Nothing
 * else in the suite would notice.
 *
 * **Every gate test below is paired with its live-mode counterpart over the SAME store state**, so
 * that "returns the inert value in mock" can never pass vacuously (i.e. because the fixture was
 * empty anyway). The only difference between the two assertions in each pair is `mapLive`.
 *
 * `liveGestures.test.ts`'s `liveAcceptsUnitDrop` block carries a note saying the hook wrapper is
 * "untestable here, this repo has no hook-rendering harness". That was true when M3 landed; it is
 * no longer true — `ConfirmModal.test.tsx`, `CommandsArea.test.tsx` and the `BuildingModal.*`
 * suites all render React against real `jsdom`. This file uses the same `react-dom/client` + `act`
 * approach (no testing-library — not a repo dependency) with a null-rendering probe component.
 */
import { BASE_RULESET_BATTLE, BASE_RULESET_EXECUTION } from '../engine/__fixtures__/baseRuleset.js'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Command, PaymentWire, PlayerView as WirePlayerView, ResourceCardId, UnitId } from 'sc-console/core'
import { useConsoleStore } from '../console/consoleStore'
import { useGameStore } from '../state/gameStore'
import { useUiStore } from '../state/uiStore'
import { planetId } from '../engine/types'
import type { ResourceCardState } from '../engine/types'
import { useLiveStore } from './liveStore'
import { PLANET_ID_MAPPING } from './projection/planetIdMap'
import type { ProjectionIndex } from './projection/projectView'
import {
  useBroodWarRuleset,
  useCanDeclineStrategyChoice,
  useCanPassResearchStep,
  useChoosableFactions,
  useChoosableLeadershipCards,
  useCommandsAreaEntries,
  useFactionPickerActive,
  useLeadershipChoice,
  useLocalFaction,
  useOverlayPage,
  useTechnologiesOnOffer,
  useTechnologyCosts,
  useUnitDropHighlight,
} from './liveReact'
// [Closing pass — iteration7 audit-flagged test gap] Own import block for the starting-forces
// lifecycle/confirm hook tests (doc 05 §3/§5). Additive only — nothing above this line is touched.
import { useStartingForcesConfirm, useStartingForcesLifecycle } from './liveReact'
import { useStartingForcesStore } from '../state/startingForcesStore'
import { paymentOf } from 'sc-console/core'

const cmd = (o: Record<string, unknown>): Command => o as unknown as Command
const u = (type: string, index: number): UnitId => ({ owner: 'p1', type, index })

// ── the probe harness ────────────────────────────────────────────────────────────────────────

// [Closing pass] Needed only by the `useStartingForcesLifecycle` describe block below, which is
// the first test in this file to mutate a store AFTER an initial mount and expect the resulting
// effect to have run synchronously by the time `act()` returns (every other test in this file
// only ever mounts fresh). Without this, React can't tell the zustand-subscription-triggered
// re-render was meant to be flushed inside `act()`'s scope and defers it past the callback,
// per https://react.dev/warnings/react-dom-test-utils — the documented fix for a custom harness.
declare global {
  // eslint-disable-next-line no-var
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let container: HTMLDivElement
let root: Root | null = null

/** Render `hook` inside a null-rendering component and expose its latest return value. */
function renderHook<T>(hook: () => T): { readonly current: T } {
  const box = { current: undefined as T }
  function Probe(): null {
    box.current = hook()
    return null
  }
  act(() => {
    root = createRoot(container)
    root.render(<Probe />)
  })
  return box
}

// ── fixtures ─────────────────────────────────────────────────────────────────────────────────

/** Group `ug-tarsonis-a0-p1` holds two marines — the A1 per-member drag fixture. */
function twoMarineIndex(): ProjectionIndex {
  return {
    unitsByGroup: new Map<string, UnitId[]>([['ug-tarsonis-a0-p1', [u('marine', 0), u('marine', 1)]]]),
    uiRouteByRouteId: new Map(),
    routeIdByUiRoute: new Map(),
    planetIdMap: PLANET_ID_MAPPING,
    layout: {} as ProjectionIndex['layout'],
    resourceCardIdByUiId: new Map(),
    baseIdByUiBase: new Map(),
    transportIdByUiMarker: new Map(),
  }
}

/** Seeds a projection + legal set and puts the store into LIVE mode. */
function seedLive(legal: Command[], wire: WirePlayerView, index: ProjectionIndex): void {
  useConsoleStore.setState({ activeSeat: 'p1', mapLive: true })
  useLiveStore.getState().setProjection(wire, index)
  useLiveStore.getState().setLegal(legal, 1, 'p1')
}

/** The manual "Map: mock" opt-out — the seat and every store fact stay exactly as they were. */
function switchToMockMode(): void {
  useConsoleStore.setState({ mapLive: false })
}

/** A `'unitGroup'` drag of group member `memberIndex`, as `UnitGroupTokens.tsx` sets it up. */
function beginUnitDrag(memberIndex: number | undefined): void {
  useUiStore.getState().setDrag({
    entityId: 'ug-tarsonis-a0-p1',
    kind: 'unitGroup',
    fromPlanet: planetId('tarsonis'),
    fromAreaIndex: 0,
    memberIndex,
  })
}

/** A real-shaped wire view with NO open frame — what the server sends between orders. Shaped
 *  rather than `{}` on purpose: several hooks reach `topFrame(view)`, which reads
 *  `view.state.flow.stack`, and `liveStore.wireView` is only ever set from a server projection. */
const NO_FRAME_WIRE = { player: 'p1', state: { flow: { stack: [] } } } as unknown as WirePlayerView

beforeEach(() => {
  useConsoleStore.setState({ activeSeat: 'p1', mapLive: true, view: undefined, eventTail: [] })
  useLiveStore.getState().clear()
  useUiStore.getState().setDrag(null)
  container = document.createElement('div')
  document.body.appendChild(container)
})

afterEach(() => {
  if (root) {
    const r = root
    act(() => {
      r.unmount()
    })
    root = null
  }
  container.remove()
  useUiStore.getState().setDrag(null)
  useLiveStore.getState().clear()
})

// ── useUnitDropHighlight (Iter. 6, A3 — doc 02 §7's named test row) ──────────────────────────
//
// doc 02 §7's test bar asks for exactly this row, in this file, by name:
//   "`useUnitDropHighlight` false in mock, false with no drag, true only for accepting areas"
// The per-member legal-destination SET and the `movedThisOrder` behaviour are already pinned in
// `liveGestures.test.ts` against `liveAcceptsUnitDrop`; what is pinned HERE is the wrapper's own
// three short-circuits, which that function cannot see.

describe('useUnitDropHighlight — doc 02 §7\'s named test row', () => {
  /** marine 0 may move into area 1 and nowhere else; marine 1 is offered nothing at all. */
  const MOVE_MARINE_0_TO_AREA_1 = [
    cmd({ '@type': 'MoveUnit', player: 'p1', unit: u('marine', 0), destAreaIndex: 1 }),
  ]

  it('true only for an area the server actually offers a move into, and false for every other', () => {
    seedLive(MOVE_MARINE_0_TO_AREA_1, NO_FRAME_WIRE, twoMarineIndex())
    beginUnitDrag(0)
    expect(renderHook(() => useUnitDropHighlight('tarsonis', 1)).current).toBe(true)
  })

  it('false for a non-offered area on the same planet during the same drag', () => {
    seedLive(MOVE_MARINE_0_TO_AREA_1, NO_FRAME_WIRE, twoMarineIndex())
    beginUnitDrag(0)
    expect(renderHook(() => useUnitDropHighlight('tarsonis', 2)).current).toBe(false)
  })

  // The README §4 invariant, at the hook boundary. Identical store state to the `true` case above;
  // ONLY `mapLive` differs. If the gate is ever removed this flips to `true` and mock mode starts
  // ring-highlighting areas off a live `legal` list — a plausible-looking screen, not a crash.
  it('false in MOCK mode on the exact state that highlights in live mode (README §4: mock stays byte-identical)', () => {
    seedLive(MOVE_MARINE_0_TO_AREA_1, NO_FRAME_WIRE, twoMarineIndex())
    beginUnitDrag(0)
    switchToMockMode()
    expect(renderHook(() => useUnitDropHighlight('tarsonis', 1)).current).toBe(false)
  })

  it('false with no drag in progress at all, on the same accepting area', () => {
    seedLive(MOVE_MARINE_0_TO_AREA_1, NO_FRAME_WIRE, twoMarineIndex())
    useUiStore.getState().setDrag(null)
    expect(renderHook(() => useUnitDropHighlight('tarsonis', 1)).current).toBe(false)
  })

  it('false for a drag of a different KIND over the same accepting area (the `drag.kind` short-circuit)', () => {
    seedLive(MOVE_MARINE_0_TO_AREA_1, NO_FRAME_WIRE, twoMarineIndex())
    useUiStore.getState().setDrag({
      entityId: 'route-tarsonis-braken',
      kind: 'routeMarker',
      fromPlanet: null,
      fromRoute: 'route-tarsonis-braken',
    })
    expect(renderHook(() => useUnitDropHighlight('tarsonis', 1)).current).toBe(false)
  })

  // The hook must pass `drag.memberIndex` through, not the group. If it ever stopped doing so, the
  // whole-group fallback would light area 1 up for BOTH marines and the A1 defect would be back
  // in the highlight while staying fixed in the drop — the two disagreeing silently.
  it('carries drag.memberIndex through: dragging the marine the server offers nothing for highlights nothing', () => {
    seedLive(MOVE_MARINE_0_TO_AREA_1, NO_FRAME_WIRE, twoMarineIndex())
    beginUnitDrag(1)
    expect(renderHook(() => useUnitDropHighlight('tarsonis', 1)).current).toBe(false)
  })
})

// ── the mode gate on the eight other Iteration-6 hooks ───────────────────────────────────────

describe('useOverlayPage — live/mock gate over the same open BuildFrame', () => {
  function ownBuildFrameView(): WirePlayerView {
    return {
      player: 'p1',
      state: {
        flow: {
          stack: [
            {
              '@kind': 'BuildFrame',
              step: 'UNITS',
              order: { owner: 'p1', type: 'BUILD', special: false, index: 0 },
              planet: 'tarsonis',
              unitsBuilt: 0,
              baseBuilt: false,
              buildingPurchased: false,
              modulePurchased: false,
            },
          ],
        },
      },
    } as unknown as WirePlayerView
  }

  it('derives a page in live mode', () => {
    seedLive([], ownBuildFrameView(), twoMarineIndex())
    expect(renderHook(() => useOverlayPage()).current).not.toBeNull()
  })

  it('is null in mock mode on the identical wire view (doc 09 §8 — the gate is the mode, not the data)', () => {
    seedLive([], ownBuildFrameView(), twoMarineIndex())
    switchToMockMode()
    expect(renderHook(() => useOverlayPage()).current).toBeNull()
  })
})

describe('useCanPassResearchStep / useCanDeclineStrategyChoice — presence-checks behind the same gate', () => {
  const PASS_RESEARCH = cmd({
    '@type': 'PassResearchStep',
    player: 'p1',
    order: { owner: 'p1', type: 'RESEARCH', special: false, index: 0 },
  })
  const DECLINE_STRATEGY = cmd({ '@type': 'DeclineStrategyChoice', player: 'p1' })

  it('useCanPassResearchStep is true when the command is offered, false in mock on the same legal set', () => {
    seedLive([PASS_RESEARCH], NO_FRAME_WIRE, twoMarineIndex())
    expect(renderHook(() => useCanPassResearchStep()).current).toBe(true)
    switchToMockMode()
    expect(renderHook(() => useCanPassResearchStep()).current).toBe(false)
  })

  it('useCanPassResearchStep is false in live mode when the command is NOT offered (never a rule, always presence)', () => {
    seedLive([DECLINE_STRATEGY], NO_FRAME_WIRE, twoMarineIndex())
    expect(renderHook(() => useCanPassResearchStep()).current).toBe(false)
  })

  it('useCanDeclineStrategyChoice is true when the command is offered, false in mock on the same legal set', () => {
    seedLive([DECLINE_STRATEGY], NO_FRAME_WIRE, twoMarineIndex())
    expect(renderHook(() => useCanDeclineStrategyChoice()).current).toBe(true)
    switchToMockMode()
    expect(renderHook(() => useCanDeclineStrategyChoice()).current).toBe(false)
  })
})

describe('useCommandsAreaEntries — the bar is empty outside live mode (doc 07 §5)', () => {
  // A Tier-2 (`'common'`) entry: it needs no prompting frame, so the live-mode positive below
  // depends on nothing but the gate and the tier table.
  const USE_DOUBLE_TIME = cmd({ '@type': 'UseDoubleTime', player: 'p1' })

  it('lists a legal Tier-2 command in live mode', () => {
    seedLive([USE_DOUBLE_TIME], NO_FRAME_WIRE, twoMarineIndex())
    const entries = renderHook(() => useCommandsAreaEntries()).current
    expect(entries.common).toHaveLength(1)
    expect(entries.prompted).toHaveLength(0)
  })

  it('is empty in mock mode on the identical legal set', () => {
    seedLive([USE_DOUBLE_TIME], NO_FRAME_WIRE, twoMarineIndex())
    switchToMockMode()
    const entries = renderHook(() => useCommandsAreaEntries()).current
    expect(entries.common).toHaveLength(0)
    expect(entries.prompted).toHaveLength(0)
  })
})

describe('useTechnologiesOnOffer / useTechnologyCosts — the Technology page is live-only (doc 10 §10)', () => {
  const MINERAL_CARD: ResourceCardId = { '@kind': 'AreaResourceCardId', planet: 'tarsonis', areaIndex: 0 }
  const GAS_CARD: ResourceCardId = { '@kind': 'AreaResourceCardId', planet: 'tarsonis', areaIndex: 1 }

  function resourceCard(id: string, type: 'crystal' | 'gas'): ResourceCardState {
    return { id, planetId: planetId('tarsonis'), areaIndex: 0, type, value: 0, art: '', workersPlaced: 0 }
  }

  /** The `technologyCost.test.ts` fixture shape: the index joins ui card ids to wire ids so an
   *  offered payment's entries can be TYPED (crystal vs gas) without any catalog price lookup. */
  function payableIndex(): ProjectionIndex {
    return {
      ...twoMarineIndex(),
      resourceCardIdByUiId: new Map<string, ResourceCardId>([
        ['res-tarsonis-1', MINERAL_CARD],
        ['res-tarsonis-2', GAS_CARD],
      ]),
    }
  }

  const PAYMENT: PaymentWire = paymentOf([
    { key: MINERAL_CARD, value: 2 },
    { key: GAS_CARD, value: 1 },
  ])
  const PURCHASE_STIM_PACKS = cmd({
    '@type': 'PurchaseTechnology',
    player: 'p1',
    order: { owner: 'p1', type: 'RESEARCH', special: false, index: 0 },
    techName: 'Stim Packs',
    payment: PAYMENT,
  })

  beforeEach(() => {
    useGameStore.setState((s) => ({
      localPlayer: {
        ...s.localPlayer,
        resourceCards: [resourceCard('res-tarsonis-1', 'crystal'), resourceCard('res-tarsonis-2', 'gas')],
      },
    }))
  })

  it('offers the technology and prices it off the OFFERED payment in live mode', () => {
    seedLive([PURCHASE_STIM_PACKS], NO_FRAME_WIRE, payableIndex())
    const offers = renderHook(() => useTechnologiesOnOffer()).current
    expect(offers.map((o) => o.techName)).toEqual(['Stim Packs'])
    // 2 mineral + 1 gas, straight off the payment above — never a techName -> cost lookup.
    expect(offers[0]!.cost).toEqual({ crystal: 2, gas: 1 })
  })

  it('useTechnologyCosts flattens the same offer to the cost map the Staging modal prices from', () => {
    seedLive([PURCHASE_STIM_PACKS], NO_FRAME_WIRE, payableIndex())
    expect(renderHook(() => useTechnologyCosts()).current).toEqual({ 'Stim Packs': { crystal: 2, gas: 1 } })
  })

  it('both are empty in mock mode on the identical legal set + index + cards', () => {
    seedLive([PURCHASE_STIM_PACKS], NO_FRAME_WIRE, payableIndex())
    switchToMockMode()
    expect(renderHook(() => useTechnologiesOnOffer()).current).toEqual([])
    expect(renderHook(() => useTechnologyCosts()).current).toEqual({})
  })

  // The other half of the gate: live mode with no projection index yet (the window between
  // entering live mode and the first re-seed) must degrade to empty, not throw.
  it('is empty in live mode before the first projection lands (no index)', () => {
    useConsoleStore.setState({ activeSeat: 'p1', mapLive: true })
    useLiveStore.getState().setLegal([PURCHASE_STIM_PACKS], 1, 'p1')
    expect(renderHook(() => useTechnologiesOnOffer()).current).toEqual([])
  })
})

// ── Iteration 7, Stream A: the faction picker (doc 02 §7/§8) ────────────────────────────────

/** A real-shaped `SetupFrame` wire view at `CHOOSE_FACTIONS` — the one frame the picker mounts
 *  for. `pendingBaseDecision`/`pendingZAxisRoutePlacement` are irrelevant to this step but kept
 *  present (not omitted) so the fixture is shaped like a real server frame, not a partial stub. */
function chooseFactionsView(): WirePlayerView {
  return {
    player: 'p1',
    state: {
      flow: {
        stack: [
          {
            '@kind': 'SetupFrame',
            step: 'CHOOSE_FACTIONS',
            pendingBaseDecision: null,
            pendingZAxisRoutePlacement: [],
      pendingLeadershipChoice: null,
      pendingInstallationDecision: null,
          },
        ],
      },
    },
  } as unknown as WirePlayerView
}

/** A real-shaped `SetupFrame` at a LATER step — proves the hook keys off `step`, not merely
 *  `'SetupFrame'` being on top. */
function placePlanetsView(): WirePlayerView {
  return {
    player: 'p1',
    state: {
      flow: {
        stack: [
          {
            '@kind': 'SetupFrame',
            step: 'PLACE_PLANETS_ROUND_1',
            pendingBaseDecision: null,
            pendingZAxisRoutePlacement: [],
      pendingLeadershipChoice: null,
      pendingInstallationDecision: null,
          },
        ],
      },
    },
  } as unknown as WirePlayerView
}

describe('useFactionPickerActive — doc 02 §7', () => {
  it('is true in live mode exactly when the top frame is a SetupFrame at CHOOSE_FACTIONS', () => {
    seedLive([], chooseFactionsView(), twoMarineIndex())
    expect(renderHook(() => useFactionPickerActive()).current).toBe(true)
  })

  it('is false in mock mode on the identical wire view (mock has no SetupFrame at all)', () => {
    seedLive([], chooseFactionsView(), twoMarineIndex())
    switchToMockMode()
    expect(renderHook(() => useFactionPickerActive()).current).toBe(false)
  })

  it('is false once Setup has advanced past CHOOSE_FACTIONS', () => {
    seedLive([], placePlanetsView(), twoMarineIndex())
    expect(renderHook(() => useFactionPickerActive()).current).toBe(false)
  })

  it('is false with no open frame at all', () => {
    seedLive([], NO_FRAME_WIRE, twoMarineIndex())
    expect(renderHook(() => useFactionPickerActive()).current).toBe(false)
  })
})

describe('useChoosableFactions — presence-check per faction, doc 02 §4/§6', () => {
  const CHOOSE_RAYNOR = cmd({ '@type': 'ChooseFaction', player: 'p1', faction: 'RAYNOR' })
  const CHOOSE_MENGSK = cmd({ '@type': 'ChooseFaction', player: 'p1', faction: 'MENGSK' })

  it('contains exactly the factions with a legal ChooseFaction', () => {
    seedLive([CHOOSE_RAYNOR, CHOOSE_MENGSK], chooseFactionsView(), twoMarineIndex())
    const set = renderHook(() => useChoosableFactions()).current
    expect([...set].sort()).toEqual(['MENGSK', 'RAYNOR'])
  })

  it('is empty when nothing is legal (not this seat\'s turn)', () => {
    seedLive([], chooseFactionsView(), twoMarineIndex())
    expect(renderHook(() => useChoosableFactions()).current.size).toBe(0)
  })

  it('is empty in mock mode on the identical legal set', () => {
    seedLive([CHOOSE_RAYNOR], chooseFactionsView(), twoMarineIndex())
    switchToMockMode()
    expect(renderHook(() => useChoosableFactions()).current.size).toBe(0)
  })
})

/** A real-shaped `SetupFrame` still at `DETERMINE_FIRST_PLAYER` — the FIRST frame of every new
 *  game. One of the five zero-player-agency steps the engine folds while deciding a command, so a
 *  game in which nothing has been decided yet reports this step while `legalCommands` already
 *  offers the first seat its `ChooseFaction`s. */
function determineFirstPlayerView(): WirePlayerView {
  return {
    player: 'p1',
    state: {
      flow: {
        stack: [
          {
            '@kind': 'SetupFrame',
            step: 'DETERMINE_FIRST_PLAYER',
            pendingBaseDecision: null,
            pendingZAxisRoutePlacement: [],
      pendingLeadershipChoice: null,
      pendingInstallationDecision: null,
          },
        ],
      },
    },
  } as unknown as WirePlayerView
}

describe('useFactionPickerActive — the frame lags the offer on a new game (decision D1)', () => {
  const CHOOSE_RAYNOR = cmd({ '@type': 'ChooseFaction', player: 'p1', faction: 'RAYNOR' })

  it('is TRUE at DETERMINE_FIRST_PLAYER when a ChooseFaction is already legal', () => {
    // The shipped defect: gating on `step === 'CHOOSE_FACTIONS'` alone meant the six cards never
    // appeared on a brand-new game, so the first move of the whole iteration was unreachable.
    seedLive([CHOOSE_RAYNOR], determineFirstPlayerView(), twoMarineIndex())
    expect(renderHook(() => useFactionPickerActive()).current).toBe(true)
  })

  // [Live-feedback widening] Was FALSE — the residual the FIRST fix (the branch tested just above)
  // left behind: every seat OTHER than the first-to-act one saw nothing at all while the frame
  // still read DETERMINE_FIRST_PLAYER, because neither the step check (not yet CHOOSE_FACTIONS)
  // nor the choosable check (nothing legal for THIS seat) fired. Now TRUE: `useFactionPickerActive`
  // widens the step check to "at or before CHOOSE_FACTIONS in step order", so every Setup step that
  // cannot yet have reached the real choice also activates the picker — display-only, decision D1
  // untouched (`FactionPicker.test.tsx`'s DOM-level test on the same scenario asserts nothing is
  // clickable here).
  it('is TRUE at DETERMINE_FIRST_PLAYER even with nothing on offer (display-only; D1 still gates clicks)', () => {
    seedLive([], determineFirstPlayerView(), twoMarineIndex())
    expect(renderHook(() => useFactionPickerActive()).current).toBe(true)
  })

  it('stays TRUE at CHOOSE_FACTIONS with an EMPTY legal set (not my turn, step still running)', () => {
    seedLive([], chooseFactionsView(), twoMarineIndex())
    expect(renderHook(() => useFactionPickerActive()).current).toBe(true)
  })

  it('is false in mock mode even with a legal ChooseFaction on the identical view', () => {
    seedLive([CHOOSE_RAYNOR], determineFirstPlayerView(), twoMarineIndex())
    switchToMockMode()
    expect(renderHook(() => useFactionPickerActive()).current).toBe(false)
  })

  it('is false in mock mode at DETERMINE_FIRST_PLAYER with nothing on offer too (still live-only)', () => {
    seedLive([], determineFirstPlayerView(), twoMarineIndex())
    switchToMockMode()
    expect(renderHook(() => useFactionPickerActive()).current).toBe(false)
  })

  it('is false once Setup has moved past CHOOSE_FACTIONS, even though the widening covers steps BEFORE it', () => {
    // Guards against a widening that's too wide: PLACE_PLANETS_ROUND_1 is well after
    // CHOOSE_FACTIONS in step order, so it must NOT be covered by "at or before".
    seedLive([], placePlanetsView(), twoMarineIndex())
    expect(renderHook(() => useFactionPickerActive()).current).toBe(false)
  })
})

// ── useStartingForcesLifecycle / useStartingForcesConfirm (Iteration 7, Stream C, doc 05 §3/§5) ─
//
// [Closing pass — iteration7 integration audit] The audit found these two hooks shipped with zero
// tests. The auditor exercised them in throwaway scratch tests and found the base-planet gate,
// partial-consistency narrowing, exclude-self and mock-refusal behaviour correct (now pinned in
// `liveGestures.test.ts`'s own new describe blocks, the wrapper functions these hooks sit beside);
// this covers the two behaviours that live only in `liveReact.ts` itself: the step-change/
// phase-exit clear effect, and Confirm's visibility/enablement projection.

/** A real-shaped `SetupFrame` at an arbitrary step — the generic sibling of this file's own
 *  `chooseFactionsView`/`placePlanetsView`/`determineFirstPlayerView` helpers above. */
function setupFrameView(step: string): WirePlayerView {
  return {
    player: 'p1',
    state: {
      flow: {
        stack: [
          { '@kind': 'SetupFrame', step, pendingBaseDecision: null, pendingZAxisRoutePlacement: [] },
        ],
      },
    },
  } as unknown as WirePlayerView
}

const psf = (unitAreaIndexes: number[], transportRoute: number) =>
  cmd({ '@type': 'PlaceStartingForces', player: 'p1', unitAreaIndexes, transportRoute })

describe('useStartingForcesLifecycle — clear-on-step-change, phase-exit, and seed (doc 05 §3)', () => {
  beforeEach(() => {
    useStartingForcesStore.getState().clear()
  })

  it('seeds the draft once PLACE_STARTING_FORCES opens with no draft yet and a legal candidate exists', () => {
    const candidate = psf([0, 1, 2], 10)
    seedLive([candidate], setupFrameView('PLACE_STARTING_FORCES'), twoMarineIndex())
    renderHook(() => useStartingForcesLifecycle())
    expect(useStartingForcesStore.getState().draft).toBe(candidate)
  })

  it('does not seed at any other step, even with a PlaceStartingForces candidate legal', () => {
    seedLive([psf([0, 1, 2], 10)], setupFrameView('PLACE_Z_AXIS_ROUTES'), twoMarineIndex())
    renderHook(() => useStartingForcesLifecycle())
    expect(useStartingForcesStore.getState().draft).toBeNull()
  })

  it('does not re-seed (or otherwise touch) an already-seeded draft', () => {
    const first = psf([0, 1, 2], 10)
    seedLive([first], setupFrameView('PLACE_STARTING_FORCES'), twoMarineIndex())
    useStartingForcesStore.getState().seed(first as never)
    useStartingForcesStore.getState().assign(0, 0)
    renderHook(() => useStartingForcesLifecycle())
    // The in-progress assignment survives — a second `seed()` call would have reset `placed` to
    // empty (`startingForcesStore.test.ts`'s own "seed is a no-op once a draft already exists" is
    // the store-level half of this contract; this is the hook-level half: the seeding EFFECT must
    // not even attempt it).
    expect(useStartingForcesStore.getState().placed.has(0)).toBe(true)
  })

  it('the FIRST observed step never clears a store that was already populated (the "unset" sentinel)', () => {
    // A draft seeded before this component ever mounted (e.g. by a sibling instance, or — in the
    // real app — carried across a fast remount) must not be wiped just because THIS hook instance
    // is seeing its first render.
    const first = psf([0, 1, 2], 10)
    useStartingForcesStore.getState().seed(first as never)
    seedLive([first], setupFrameView('PLACE_STARTING_FORCES'), twoMarineIndex())
    renderHook(() => useStartingForcesLifecycle())
    expect(useStartingForcesStore.getState().draft).toBe(first)
  })

  it('clears on an OBSERVED step change within the same mounted instance', () => {
    // Starts AT `PLACE_STARTING_FORCES` with an already-seeded draft, then moves to a step that
    // does NOT re-seed — isolates the clear effect from the seed effect right above it (which
    // would otherwise immediately re-populate `draft` the moment the step becomes
    // `PLACE_STARTING_FORCES` again with the same candidate still legal).
    const first = psf([0, 1, 2], 10)
    seedLive([first], setupFrameView('PLACE_STARTING_FORCES'), twoMarineIndex())
    useStartingForcesStore.getState().seed(first as never)
    renderHook(() => useStartingForcesLifecycle())
    expect(useStartingForcesStore.getState().draft).toBe(first) // still there — no change observed yet

    act(() => {
      useLiveStore.getState().setProjection(setupFrameView('PLACE_Z_AXIS_ROUTES'), twoMarineIndex())
    })
    expect(useStartingForcesStore.getState().draft).toBeNull()
  })

  it('phase-exit clears too: the step disappearing entirely (no SetupFrame at all) counts as a change', () => {
    const first = psf([0, 1, 2], 10)
    seedLive([first], setupFrameView('PLACE_STARTING_FORCES'), twoMarineIndex())
    useStartingForcesStore.getState().seed(first as never)
    renderHook(() => useStartingForcesLifecycle())
    expect(useStartingForcesStore.getState().draft).toBe(first)

    act(() => {
      useLiveStore.getState().setProjection(NO_FRAME_WIRE, twoMarineIndex())
    })
    expect(useStartingForcesStore.getState().draft).toBeNull()
  })
})

describe('useStartingForcesConfirm — visibility, counts, and candidate enablement (doc 05 §5)', () => {
  beforeEach(() => {
    useStartingForcesStore.getState().clear()
  })

  it('not visible outside PLACE_STARTING_FORCES, even with a PlaceStartingForces candidate legal', () => {
    seedLive([psf([0, 1, 2], 10)], setupFrameView('PLACE_Z_AXIS_ROUTES'), twoMarineIndex())
    expect(renderHook(() => useStartingForcesConfirm()).current.visible).toBe(false)
  })

  it('not visible at PLACE_STARTING_FORCES with no PlaceStartingForces candidate legal (not my turn)', () => {
    seedLive([], setupFrameView('PLACE_STARTING_FORCES'), twoMarineIndex())
    expect(renderHook(() => useStartingForcesConfirm()).current.visible).toBe(false)
  })

  it('visible with a zeroed count and no candidate before any draft is seeded', () => {
    seedLive([psf([0, 1, 2], 10)], setupFrameView('PLACE_STARTING_FORCES'), twoMarineIndex())
    const info = renderHook(() => useStartingForcesConfirm()).current
    expect(info).toEqual({ visible: true, placedCount: 0, totalCount: 0, candidate: null })
  })

  it('reports placed/total counts off the local store once a draft is seeded and some units placed', () => {
    const draft = psf([0, 1, 2], 10)
    seedLive([draft], setupFrameView('PLACE_STARTING_FORCES'), twoMarineIndex())
    useStartingForcesStore.getState().seed(draft as never)
    useStartingForcesStore.getState().assign(0, 0)
    const info = renderHook(() => useStartingForcesConfirm()).current
    expect(info.placedCount).toBe(1)
    expect(info.totalCount).toBe(3)
    expect(info.candidate).toBeNull() // not everything is assigned yet
  })

  it('candidate stays null until EVERY roster index is placed AND the transport is chosen, even once legal narrows to one', () => {
    const draft = psf([0, 1, 2], 10)
    seedLive([draft], setupFrameView('PLACE_STARTING_FORCES'), twoMarineIndex())
    useStartingForcesStore.getState().seed(draft as never)
    useStartingForcesStore.getState().assign(0, 0)
    useStartingForcesStore.getState().assign(1, 1)
    useStartingForcesStore.getState().assign(2, 2)
    // Every unit placed, but the transport was never touched — must not enable off a route the
    // player never actually chose (the draft's own seeded transportRoute doesn't count).
    expect(renderHook(() => useStartingForcesConfirm()).current.candidate).toBeNull()
  })

  it('candidate is the exact single matching legal command once everything is locally assigned', () => {
    const draft = psf([0, 1, 2], 10)
    seedLive([draft], setupFrameView('PLACE_STARTING_FORCES'), twoMarineIndex())
    useStartingForcesStore.getState().seed(draft as never)
    useStartingForcesStore.getState().assign(0, 0)
    useStartingForcesStore.getState().assign(1, 1)
    useStartingForcesStore.getState().assign(2, 2)
    useStartingForcesStore.getState().setTransportRoute('route-tarsonis-braken', 10)
    const info = renderHook(() => useStartingForcesConfirm()).current
    expect(info.candidate).toBe(draft)
  })

  it('candidate stays null when the locally-assigned draft no longer matches any legal candidate', () => {
    const stale = psf([0, 1, 2], 10)
    const current = psf([1, 0, 2], 10) // the only thing actually legal now
    seedLive([current], setupFrameView('PLACE_STARTING_FORCES'), twoMarineIndex())
    useStartingForcesStore.getState().seed(stale as never)
    useStartingForcesStore.getState().assign(0, 0)
    useStartingForcesStore.getState().assign(1, 1)
    useStartingForcesStore.getState().assign(2, 2)
    useStartingForcesStore.getState().setTransportRoute('route-tarsonis-braken', 10)
    expect(renderHook(() => useStartingForcesConfirm()).current.candidate).toBeNull()
  })

  it('is NOT visible in mock mode on the identical otherwise-visible state (the mode gate)', () => {
    const draft = psf([0, 1, 2], 10)
    seedLive([draft], setupFrameView('PLACE_STARTING_FORCES'), twoMarineIndex())
    useStartingForcesStore.getState().seed(draft as never)
    switchToMockMode()
    expect(renderHook(() => useStartingForcesConfirm()).current).toEqual({
      visible: false,
      placedCount: 0,
      totalCount: 0,
      candidate: null,
    })
  })
})

// ── useBattleAreaMarker (iteration9 doc 03 §3/§6, milestone MK.3) ───────────────────────────
// APPEND-ONLY section — own import block, own describe blocks, nothing above this line touched.

import { useBattleAreaMarker } from './liveReact'
import { useCombatStore, EMPTY_COMBAT_STATE } from '../state/combatStore'

/** A wire view whose top frame is a `BattleFrame` at `(planet, areaIndex)` — mirrors
 *  `battlePresence.test.ts`'s own `battleFrame`/`wireViewWithFrame` fixtures (MK.1), the module
 *  this hook's live branch calls straight through. */
function battleFrameWire(planet: string, areaIndex: number): WirePlayerView {
  const frame = {
    '@kind': 'BattleFrame',
    step: 'DEPLOY_UNITS',
    awaiting: null,
    order: 'order-1',
    planet,
    areaIndex,
    attacker: 'p1',
    defender: 'p2',
    skirmishes: [],
    pending: null,
    battleWideDetector: [],
    triggeredSplash: [],
    battleWideBonus: [],
    mustPlayCardsFirstFaceUp: null,
    pendingAdaptiveDraw: null,
      ...BASE_RULESET_BATTLE,
  }
  return { player: 'p1', state: { flow: { stack: [frame] } } } as unknown as WirePlayerView
}

describe('useBattleAreaMarker — mock branch (doc 03 §3, MK.3)', () => {
  beforeEach(() => {
    useCombatStore.setState(EMPTY_COMBAT_STATE)
    switchToMockMode()
  })

  it('true iff combatStore.planetId/areaIndex match exactly', () => {
    useCombatStore.setState({ planetId: 'tarsonis', areaIndex: 0 })
    expect(renderHook(() => useBattleAreaMarker('tarsonis', 0)).current).toBe(true)
  })

  it('false for a different area index on the SAME planet (asymmetric non-identity case)', () => {
    useCombatStore.setState({ planetId: 'tarsonis', areaIndex: 0 })
    expect(renderHook(() => useBattleAreaMarker('tarsonis', 1)).current).toBe(false)
  })

  it('false for a different planet at the same area index', () => {
    useCombatStore.setState({ planetId: 'tarsonis', areaIndex: 0 })
    expect(renderHook(() => useBattleAreaMarker('antigaprime', 0)).current).toBe(false)
  })

  it('false for EMPTY_COMBAT_STATE\'s untouched sentinel (planetId: \'\')', () => {
    expect(EMPTY_COMBAT_STATE.planetId).toBe('')
    expect(renderHook(() => useBattleAreaMarker('tarsonis', 0)).current).toBe(false)
  })

  // doc 03 §3/§9: close() only clears `open`, so a minimized battle still marks its area —
  // exercised here as "planetId/areaIndex alone are the whole signal, `open` is never read".
  it('stays true with open: false (the "minimized, still there" state close() leaves behind)', () => {
    useCombatStore.setState({ planetId: 'tarsonis', areaIndex: 0, open: false })
    expect(renderHook(() => useBattleAreaMarker('tarsonis', 0)).current).toBe(true)
  })
})

describe('useBattleAreaMarker — live branch (doc 03 §1/§3, MK.3)', () => {
  beforeEach(() => {
    useCombatStore.setState(EMPTY_COMBAT_STATE)
  })

  it('true iff battlePresence resolves to the exact (uiPlanetId, areaIndex) pair asked for', () => {
    seedLive([], battleFrameWire('antiga_prime', 2), twoMarineIndex())
    expect(renderHook(() => useBattleAreaMarker('antigaprime', 2)).current).toBe(true)
  })

  it('false when wireView is null', () => {
    useConsoleStore.setState({ activeSeat: 'p1', mapLive: true })
    useLiveStore.getState().clear()
    expect(renderHook(() => useBattleAreaMarker('tarsonis', 0)).current).toBe(false)
  })

  // The asymmetric non-identity case doc 03's MK.3 acceptance line calls out explicitly: a matcher
  // that only compared the planet would pass this as true. The real battle sits on area 2; area 0
  // of the SAME planet must read false.
  it('false when the battle is at a DIFFERENT area index on the SAME planet', () => {
    seedLive([], battleFrameWire('antiga_prime', 2), twoMarineIndex())
    expect(renderHook(() => useBattleAreaMarker('antigaprime', 0)).current).toBe(false)
  })

  it('false for a different planet entirely', () => {
    seedLive([], battleFrameWire('antiga_prime', 2), twoMarineIndex())
    expect(renderHook(() => useBattleAreaMarker('tarsonis', 2)).current).toBe(false)
  })

  it('false when only mock-mode combatStore state exists (live branch never reads combatStore)', () => {
    useCombatStore.setState({ planetId: 'tarsonis', areaIndex: 0 })
    seedLive([], NO_FRAME_WIRE, twoMarineIndex())
    expect(renderHook(() => useBattleAreaMarker('tarsonis', 0)).current).toBe(false)
  })

  it('is NOT true in mock mode on the identical wire state that resolves true in live mode (the mode gate)', () => {
    seedLive([], battleFrameWire('antiga_prime', 2), twoMarineIndex())
    switchToMockMode()
    expect(renderHook(() => useBattleAreaMarker('antigaprime', 2)).current).toBe(false)
  })
})

// H3, pinned as an observable behavior rather than inferred from the source: two PRIMITIVE
// selectors only trigger a re-render when their OWN field changes. A selector that instead
// bundled `{ planetId, areaIndex }` into one object would allocate a fresh reference on every
// `getSnapshot`, which — via `useSyncExternalStore`'s Object.is comparison — re-renders on EVERY
// store change, including one that touches neither field. This is the observable symptom the
// blank-page defect (doc 03 §Hazards H3) produced: uncontrolled re-render churn from an
// object-allocating selector, not merely "the wrong return type."
describe('useBattleAreaMarker — H3: primitive selectors do not re-render on an unrelated field change', () => {
  it('an update to combatStore.step (neither planetId nor areaIndex) triggers no re-render', () => {
    useCombatStore.setState(EMPTY_COMBAT_STATE)
    switchToMockMode()
    useCombatStore.setState({ planetId: 'tarsonis', areaIndex: 0 })

    let renders = 0
    function Probe(): null {
      renders++
      useBattleAreaMarker('tarsonis', 0)
      return null
    }
    act(() => {
      root = createRoot(container)
      root.render(<Probe />)
    })
    expect(renders).toBe(1)

    act(() => {
      useCombatStore.setState({ step: 'RESOLVE_SKIRMISHES' })
    })
    expect(renders).toBe(1) // still 1 — an unrelated field change must not force a re-render

    act(() => {
      useCombatStore.setState({ areaIndex: 1 })
    })
    expect(renders).toBe(2) // the OWN field changing does trigger exactly one more render
  })
})

// ── useCombatLifecycle / useCombatUnitDraggable (iteration9 doc 02 §E, milestone A.4) ─────────
// APPEND-ONLY section — own import block, own describe blocks, nothing above this line touched.

import { vi } from 'vitest'
import { useCombatLifecycle, useCombatReseedEpoch, useCombatUnitDraggable } from './liveReact'
import { combatUnitId } from './projection/projectBattle'
import { noteCombatReseed } from './liveGestures'
import type { CombatState } from '../state/combatTypes'

const LC_ATTACKER = 'pA'
const LC_DEFENDER = 'pD'
const LC_ATT_UNIT = { owner: LC_ATTACKER, type: 'terran_marine', index: 0 }
const LC_DEF_UNIT = { owner: LC_DEFENDER, type: 'zerg_zergling', index: 0 }
const LC_ATT_ID = combatUnitId(LC_ATT_UNIT)

const mapEntry = <K, V>(key: K, value: V) => ({ key, value })

/**
 * A real-shaped wire view carrying a live `BattleFrame` on top — enough for `projectBattle` to
 * return a projection (players, units in the contested area, hand sizes). `battle: false` drops
 * the frame, which is what "the battle concluded" looks like on the wire (`applyBattleConcluded`
 * pops it off stack position 0).
 */
function combatWire(opts: { battle?: boolean; planet?: string; areaIndex?: number } = {}): WirePlayerView {
  const { battle = true, planet = 'tarsonis', areaIndex = 0 } = opts
  const frame = {
    '@kind': 'BattleFrame',
    step: 'ESTABLISH_SKIRMISHES',
    awaiting: null,
    order: { owner: LC_ATTACKER, type: 'MOBILIZE', special: false, index: 0 },
    planet,
    areaIndex,
    attacker: LC_ATTACKER,
    defender: LC_DEFENDER,
    skirmishes: [],
    pending: null,
    battleWideDetector: [],
    triggeredSplash: [],
    battleWideBonus: [],
    mustPlayCardsFirstFaceUp: null,
    pendingAdaptiveDraw: null,
      ...BASE_RULESET_BATTLE,
  }
  const execution = { '@kind': 'ExecutionFrame', current: LC_ATTACKER, revealed: null, ...BASE_RULESET_EXECUTION }
  return {
    player: LC_ATTACKER,
    state: {
      flow: { stack: battle ? [frame] : [execution] },
      players: [
        mapEntry(LC_ATTACKER, { id: LC_ATTACKER, faction: 'RAYNOR', hand: [], moduleCounts: [] }),
        mapEntry(LC_DEFENDER, { id: LC_DEFENDER, faction: 'KERRIGAN', hand: [], moduleCounts: [] }),
      ],
      units: [
        mapEntry(LC_ATT_UNIT, { id: LC_ATT_UNIT, planet, areaIndex }),
        mapEntry(LC_DEF_UNIT, { id: LC_DEF_UNIT, planet, areaIndex }),
      ],
      routes: [],
    },
    handSizes: [mapEntry(LC_DEFENDER, 3)],
  } as unknown as WirePlayerView
}

// Captured ONCE, at import time, before anything has a chance to wrap them — so `spyCombatStore`
// always delegates to the genuine implementation rather than to a previous test's spy.
const REAL_OPEN_COMBAT = useCombatStore.getState().openCombat
const REAL_CLOSE = useCombatStore.getState().close

/** Replaces `openCombat`/`close` with spies that still run the REAL implementations, so every
 *  assertion below is about behaviour and the store genuinely moves. `openCombat` is a partial
 *  `set` (`combatStore.ts:274`), so the spies survive their own calls. */
function spyCombatStore(): { openCombat: ReturnType<typeof vi.fn>; close: ReturnType<typeof vi.fn> } {
  const openCombat = vi.fn((s: CombatState) => REAL_OPEN_COMBAT(s))
  const close = vi.fn(() => REAL_CLOSE())
  useCombatStore.setState({ openCombat, close })
  return { openCombat, close }
}

function restoreCombatStore(): void {
  useCombatStore.setState({ openCombat: REAL_OPEN_COMBAT, close: REAL_CLOSE })
}

function seedCombatLive(wire: WirePlayerView): void {
  useConsoleStore.setState({ activeSeat: LC_ATTACKER, mapLive: true })
  useLiveStore.getState().setProjection(wire, twoMarineIndex())
}

describe('useCombatLifecycle — opens, reseeds without closing, closes, and is inert in mock (A.4)', () => {
  beforeEach(() => {
    useCombatStore.setState(EMPTY_COMBAT_STATE)
  })

  afterEach(restoreCombatStore)

  it('opens the viewport when a BattleFrame is the TOP frame — nobody clicked anything', () => {
    const { openCombat, close } = spyCombatStore()
    seedCombatLive(combatWire())
    renderHook(() => useCombatLifecycle())

    expect(openCombat).toHaveBeenCalledTimes(1)
    expect(close).not.toHaveBeenCalled()
    const state = useCombatStore.getState()
    expect(state.open).toBe(true)
    expect(state.attacker).toBe(LC_ATTACKER)
    expect(state.defender).toBe(LC_DEFENDER)
    // The projection really ran: the engine planet id was MAPPED, not copied (doc 01 §A.3).
    expect(state.planetId).toBe('tarsonis')
  })

  it('RESEEDS on a second frame WITHOUT closing — the core contract (doc 02 §E.2)', () => {
    const { openCombat, close } = spyCombatStore()
    seedCombatLive(combatWire({ areaIndex: 0 }))
    renderHook(() => useCombatLifecycle())
    expect(openCombat).toHaveBeenCalledTimes(1)
    expect(useCombatStore.getState().areaIndex).toBe(0)

    // The opponent acts; the server pushes a new frame. Same battle, new state.
    act(() => {
      useLiveStore.getState().setProjection(combatWire({ areaIndex: 2 }), twoMarineIndex())
    })

    expect(openCombat).toHaveBeenCalledTimes(2)
    expect(close).not.toHaveBeenCalled() // ← the contract: `open` never passes through false
    expect(useCombatStore.getState().open).toBe(true)
    expect(useCombatStore.getState().areaIndex).toBe(2) // the board updated in place
  })

  it('reseeds on EVERY frame, not only when something changed (no prevRef, no diff)', () => {
    const { openCombat } = spyCombatStore()
    seedCombatLive(combatWire())
    renderHook(() => useCombatLifecycle())
    act(() => {
      useLiveStore.getState().setProjection(combatWire(), twoMarineIndex())
    })
    act(() => {
      useLiveStore.getState().setProjection(combatWire(), twoMarineIndex())
    })
    expect(openCombat).toHaveBeenCalledTimes(3)
  })

  it('LATCHES (does not close) when the frame LEAVES the top of the stack — the terminal-latch fix', () => {
    // This test used to pin the defect itself ("closes … the battle concluded"). The engine can
    // fold RESOLVE_SKIRMISHES -> RESOLVE_SPLASH_DAMAGE -> RESOLVE_RETREATS -> concludeBattle inside
    // ONE command response (`Decider.runAutoTransitions`, `Decider.java:116-130`), so the very next
    // reseed a player sees after resolving their LAST skirmish can already carry no `BattleFrame` at
    // all. Closing here (the old behaviour) made the viewport vanish on that exact click, showing
    // the player nothing. It must LATCH instead: stay open, keep the last real content, and flip the
    // hook's own `concluded` return value so the caller can show an honest "this is the end" cue.
    const { close, openCombat } = spyCombatStore()
    seedCombatLive(combatWire())
    const box = renderHook(() => useCombatLifecycle())
    expect(useCombatStore.getState().open).toBe(true)
    expect(box.current).toBe(false) // not concluded yet — the battle is still open

    act(() => {
      useLiveStore.getState().setProjection(combatWire({ battle: false }), twoMarineIndex())
    })

    expect(close).not.toHaveBeenCalled()
    expect(useCombatStore.getState().open).toBe(true) // ← the fix: still open, not closed
    expect(box.current).toBe(true) // ← and now honestly flagged as concluded
    // Nothing was reseeded/fabricated for the conclusion — the store still holds exactly what the
    // last REAL frame wrote.
    expect(useCombatStore.getState().attacker).toBe(LC_ATTACKER)
    expect(openCombat).toHaveBeenCalledTimes(1) // only the original open — no phantom reseed
  })

  it('a battle that was never open stays closed on a no-battle frame — no latch, no open', () => {
    // The other half of "concluded" vs "never open": a frame with no battle that was never preceded
    // by one must not open or latch anything.
    const { openCombat, close } = spyCombatStore()
    seedCombatLive(combatWire({ battle: false }))
    const box = renderHook(() => useCombatLifecycle())

    expect(openCombat).not.toHaveBeenCalled()
    expect(close).not.toHaveBeenCalled()
    expect(useCombatStore.getState().open).toBe(false)
    expect(box.current).toBe(false)
  })

  it('once dismissed, the latched viewport stays dismissed through further no-battle reseeds', () => {
    seedCombatLive(combatWire())
    renderHook(() => useCombatLifecycle())
    act(() => {
      useLiveStore.getState().setProjection(combatWire({ battle: false }), twoMarineIndex())
    })
    expect(useCombatStore.getState().open).toBe(true) // latched

    // The player dismisses deliberately — `CombatViewport`'s exit path, reused directly here.
    act(() => {
      useCombatStore.getState().close()
    })
    expect(useCombatStore.getState().open).toBe(false)

    // A further reseed that still carries no battle must not reopen it.
    act(() => {
      useLiveStore.getState().setProjection(combatWire({ battle: false, areaIndex: 3 }), twoMarineIndex())
    })
    expect(useCombatStore.getState().open).toBe(false)
  })

  it('a NEW battle after a dismissed, concluded one opens normally — the latch does not swallow it', () => {
    const { openCombat } = spyCombatStore()
    seedCombatLive(combatWire())
    const box = renderHook(() => useCombatLifecycle())
    act(() => {
      useLiveStore.getState().setProjection(combatWire({ battle: false }), twoMarineIndex())
    })
    act(() => {
      useCombatStore.getState().close()
    })
    expect(useCombatStore.getState().open).toBe(false)
    expect(box.current).toBe(true) // still recorded as concluded, from the PREVIOUS battle

    // A genuinely new battle frame lands — a fresh `wireView` identity, exactly what a new Mobilize
    // into contact produces.
    act(() => {
      useLiveStore.getState().setProjection(combatWire({ areaIndex: 5 }), twoMarineIndex())
    })

    expect(useCombatStore.getState().open).toBe(true)
    expect(useCombatStore.getState().areaIndex).toBe(5)
    expect(box.current).toBe(false) // the latch cleared — this is a fresh battle, not the old one
    expect(openCombat).toHaveBeenCalledTimes(2) // the first battle's open + this one's
  })

  it('is a NO-OP in mock mode: a mock render never calls openCombat, and never closes either', () => {
    const { openCombat, close } = spyCombatStore()
    // The identical wire state that opens the viewport in live mode.
    seedCombatLive(combatWire())
    switchToMockMode()
    renderHook(() => useCombatLifecycle())

    expect(openCombat).not.toHaveBeenCalled()
    expect(close).not.toHaveBeenCalled()
    expect(useCombatStore.getState().open).toBe(false)
  })

  it('never closes a DEBUG-opened (mock) viewport — the close branch is live-gated', () => {
    const { close } = spyCombatStore()
    useCombatStore.setState({ open: true, attacker: 'debug' })
    useConsoleStore.setState({ activeSeat: LC_ATTACKER, mapLive: false })
    useLiveStore.getState().setProjection(NO_FRAME_WIRE, twoMarineIndex())
    renderHook(() => useCombatLifecycle())

    expect(close).not.toHaveBeenCalled()
    expect(useCombatStore.getState().open).toBe(true)
  })

  it('does not loop: one frame produces exactly one reseed, however many times the host re-renders', () => {
    const { openCombat } = spyCombatStore()
    seedCombatLive(combatWire())
    let renders = 0
    function Probe(): null {
      renders++
      useCombatLifecycle()
      // Subscribe to the store the effect WRITES — the exact shape `CombatViewport` has, and the
      // one that turns a projection-keyed effect into an infinite render loop.
      useCombatStore()
      return null
    }
    act(() => {
      root = createRoot(container)
      root.render(<Probe />)
    })
    expect(openCombat).toHaveBeenCalledTimes(1)
    expect(renders).toBeLessThan(5) // mount + the store write's re-render; never unbounded
  })

  it('bumps the reseed epoch immediately before each openCombat (doc 02 §E.2s clear() rule)', () => {
    spyCombatStore()
    seedCombatLive(combatWire())
    const box = renderHook(() => {
      useCombatLifecycle()
      return useCombatReseedEpoch()
    })
    const first = box.current
    act(() => {
      useLiveStore.getState().setProjection(combatWire({ areaIndex: 1 }), twoMarineIndex())
    })
    expect(box.current).toBe(first + 1)
  })
})

describe('useCombatReseedEpoch — the React subscription half', () => {
  it('re-renders its consumer when the epoch is bumped', () => {
    const box = renderHook(() => useCombatReseedEpoch())
    const before = box.current
    act(() => {
      noteCombatReseed()
    })
    expect(box.current).toBe(before + 1)
  })
})

describe('useCombatUnitDraggable — one hook, two regimes (doc 01 §C.3)', () => {
  /** A hand-authored battle in which `canDragUnit` says yes for the viewer's own staged unit. */
  function mockBattle(): CombatState {
    return {
      open: true,
      step: 'ESTABLISH_SKIRMISHES',
      awaiting: null,
      planetId: 'tarsonis',
      areaIndex: 0,
      attacker: LC_ATTACKER,
      defender: LC_DEFENDER,
      skirmishes: [
        {
          attackerUnit: null,
          defenderUnit: null,
          supportingUnits: [],
          attackerCards: { standard: null, reinforcement: null, standardFromDeck: false, faceUp: false },
          defenderCards: { standard: null, reinforcement: null, standardFromDeck: false, faceUp: false },
        },
      ],
      viewer: LC_ATTACKER,
      units: {
        [LC_ATT_ID]: {
          id: LC_ATT_ID,
          owner: LC_ATTACKER,
          unitDefId: 'terran_marine',
          race: 'terran',
          assist: false,
        },
      },
      staging: { viewer: [LC_ATT_ID], opponent: [] },
      hands: { viewer: [], opponentCount: 0 },
      modules: { viewer: [], opponent: [] },
      resolvedRows: [],
    }
  }

  beforeEach(() => {
    useCombatStore.setState(EMPTY_COMBAT_STATE)
  })

  it('MOCK: answers from combatModel.canDragUnit — the fixture stays a driveable demo', () => {
    useCombatStore.getState().openCombat(mockBattle())
    switchToMockMode()
    expect(renderHook(() => useCombatUnitDraggable(LC_ATT_ID)).current).toBe(true)
    expect(renderHook(() => useCombatUnitDraggable('bu-nobody|nothing|0')).current).toBe(false)
  })

  it('LIVE: ignores the store entirely and answers from `legal` — the SAME state, empty legal', () => {
    useCombatStore.getState().openCombat(mockBattle())
    useConsoleStore.setState({ activeSeat: LC_ATTACKER, mapLive: true })
    useLiveStore.getState().setProjection(combatWire(), twoMarineIndex())
    useLiveStore.getState().setLegal([], 1, LC_ATTACKER)
    // `canDragUnit` would say `true` for this exact state; `legal` is empty, so live says no.
    expect(renderHook(() => useCombatUnitDraggable(LC_ATT_ID)).current).toBe(false)
  })

  it('LIVE: true once the server offers a PairSkirmish naming the unit', () => {
    useCombatStore.getState().openCombat(mockBattle())
    useConsoleStore.setState({ activeSeat: LC_ATTACKER, mapLive: true })
    useLiveStore.getState().setProjection(combatWire(), {
      ...twoMarineIndex(),
      battle: { unitIdByCombatUnitId: new Map([[LC_ATT_ID, LC_ATT_UNIT as never]]) },
    })
    useLiveStore
      .getState()
      .setLegal(
        [cmd({ '@type': 'PairSkirmish', player: LC_ATTACKER, order: 'o', attackerUnit: LC_ATT_UNIT, defenderUnit: LC_DEF_UNIT })],
        1,
        LC_ATTACKER,
      )
    expect(renderHook(() => useCombatUnitDraggable(LC_ATT_ID)).current).toBe(true)
  })
})

// ── Setup: the Stage I Leadership choice (`SET-BW-075`) ─────────────────────────────────────
//
// A real-shaped Brood War `SetupFrame` at the step, carrying the open roster the server puts on the
// wire (`live/setupLeadership.ts`'s header on the type gap). Viewer `p1` has chosen RAYNOR.
function leadershipStepView(over: {
  awaiting?: string[]
  committed?: { key: string; value: { faction: string; stage: string; index: number } }[]
  step?: string
  roster?: boolean
} = {}): WirePlayerView {
  const pending =
    over.roster === false
      ? null
      : {
          stage: 'I',
          committed: over.committed ?? [],
          awaiting: over.awaiting ?? ['p1', 'p2'],
          deferred: [],
          resolutions: [],
        }
  return {
    player: 'p1',
    state: {
      ruleset: { broodWar: true, variants: [] },
      flow: {
        turnOrder: ['p1', 'p2'],
        stack: [
          {
            '@kind': 'SetupFrame',
            step: over.step ?? 'CHOOSE_STAGE_I_LEADERSHIP_CARDS',
            pendingBaseDecision: null,
            pendingZAxisRoutePlacement: [],
            pendingLeadershipChoice: pending,
            pendingInstallationDecision: null,
          },
        ],
      },
      players: [
        { key: 'p1', value: { id: 'p1', faction: 'RAYNOR' } },
        { key: 'p2', value: { id: 'p2', faction: 'KERRIGAN' } },
      ],
    },
  } as unknown as WirePlayerView
}

const CHOOSE_COVERT = cmd({
  '@type': 'ChooseLeadershipCard',
  player: 'p1',
  card: { faction: 'RAYNOR', stage: 'I', index: 0 },
  resolution: null,
})
const CHOOSE_RAIDERS = cmd({
  '@type': 'ChooseLeadershipCard',
  player: 'p1',
  card: { faction: 'RAYNOR', stage: 'I', index: 2 },
  resolution: null,
})

describe('useFactionPickerActive — stays up through the Brood War Stage I choice', () => {
  it('is TRUE at CHOOSE_STAGE_I_LEADERSHIP_CARDS with nothing on offer (my commit is in, others still choosing)', () => {
    seedLive([], leadershipStepView({ awaiting: ['p2'] }), twoMarineIndex())
    expect(renderHook(() => useFactionPickerActive()).current).toBe(true)
  })

  it('is TRUE on an open roster even if the step mirror lagged, and on a bare ChooseLeadershipCard offer', () => {
    seedLive([], leadershipStepView({ step: 'ASSEMBLE_EVENT_DECK' }), twoMarineIndex())
    expect(renderHook(() => useFactionPickerActive()).current).toBe(true)
    seedLive([CHOOSE_COVERT], leadershipStepView({ step: 'DRAW_PLANETS', roster: false }), twoMarineIndex())
    expect(renderHook(() => useFactionPickerActive()).current).toBe(true)
  })

  it('is FALSE once Setup has moved on to DRAW_PLANETS with the roster closed', () => {
    seedLive([], leadershipStepView({ step: 'DRAW_PLANETS', roster: false }), twoMarineIndex())
    expect(renderHook(() => useFactionPickerActive()).current).toBe(false)
  })
})

describe('useChoosableLeadershipCards — the legal set, keyed', () => {
  it('contains exactly the offered cards, as leadershipCardKeys', () => {
    seedLive([CHOOSE_COVERT, CHOOSE_RAIDERS], leadershipStepView(), twoMarineIndex())
    const set = renderHook(() => useChoosableLeadershipCards()).current
    expect([...set].sort()).toEqual(['RAYNOR|I|0', 'RAYNOR|I|2'])
  })

  it('is empty with nothing legal, and in mock mode on the identical legal set', () => {
    seedLive([], leadershipStepView(), twoMarineIndex())
    expect(renderHook(() => useChoosableLeadershipCards()).current.size).toBe(0)
    seedLive([CHOOSE_COVERT], leadershipStepView(), twoMarineIndex())
    switchToMockMode()
    expect(renderHook(() => useChoosableLeadershipCards()).current.size).toBe(0)
  })
})

describe('useLeadershipChoice / useBroodWarRuleset / useLocalFaction', () => {
  it('summarizes the open roster for hud/**', () => {
    seedLive(
      [],
      leadershipStepView({ awaiting: ['p2'], committed: [{ key: 'p1', value: { faction: 'RAYNOR', stage: 'I', index: 2 } }] }),
      twoMarineIndex(),
    )
    const info = renderHook(() => useLeadershipChoice()).current!
    expect(info.awaitingMe).toBe(false)
    expect(info.myCommittedCard).toEqual({ faction: 'RAYNOR', stage: 'I', index: 2 })
    expect(info.roster).toEqual([
      { player: 'p1', committed: true },
      { player: 'p2', committed: false },
    ])
  })

  it('is null with no roster, and null in mock mode', () => {
    seedLive([], leadershipStepView({ roster: false }), twoMarineIndex())
    expect(renderHook(() => useLeadershipChoice()).current).toBeNull()
    seedLive([], leadershipStepView(), twoMarineIndex())
    switchToMockMode()
    expect(renderHook(() => useLeadershipChoice()).current).toBeNull()
  })

  it('reads the ruleset and my faction off the wire, base-game/null in mock mode', () => {
    seedLive([], leadershipStepView(), twoMarineIndex())
    expect(renderHook(() => useBroodWarRuleset()).current).toBe(true)
    expect(renderHook(() => useLocalFaction()).current).toBe('RAYNOR')
    switchToMockMode()
    expect(renderHook(() => useBroodWarRuleset()).current).toBe(false)
    expect(renderHook(() => useLocalFaction()).current).toBeNull()
  })

  it('a base-game CHOOSE_FACTIONS view: not Brood War, no roster', () => {
    seedLive([], chooseFactionsView(), twoMarineIndex())
    expect(renderHook(() => useBroodWarRuleset()).current).toBe(false)
    expect(renderHook(() => useLeadershipChoice()).current).toBeNull()
  })
})

// ── useStartingForcesRoster — GAL-BW-145, the roster a player is actually placing ─────────────
//
// [live device report] *"I wasn't able to place all of my starting units as green Zerg on my
// starting planet (for some reason it showed me 5 units but I was only able to place 3)"*.
//
// The staging area's tile list is this hook, mapped one-for-one (`setupStagingModel.ts`'s
// `PLACE_STARTING_FORCES` row — never sorted, never collapsed, one tile per `rosterIndex`). Under
// Brood War the roster lives on the player's chosen Stage I Leadership card (`LEAD-BW-060`), not
// on his Faction Sheet, and `sc-console/core`'s `startingForcesRows` used to read the sheet either
// way. Because `PlaceStartingForces.unitAreaIndexes` is index-aligned to the roster and SIZED by
// it, a listing longer than the real roster is not a cosmetic slip: its surplus rows match no legal
// candidate (`setupForces.ts`'s `areaAcceptsRosterUnit` compares `c.unitAreaIndexes[rosterIndex]`),
// so they highlight no area and cannot be dropped anywhere. The rule itself is pinned in
// `sc-console`'s own `setEditors.test.ts`; what is pinned HERE is the wiring — that this hook,
// which the staging list is built from, really carries it, and really reads the live session's
// catalog to do so.
import { setLiveSession } from './sessionRegistry'
import { useStartingForcesRoster } from './liveReact'
import { CatalogIndex } from 'sc-console/core'
import type { CatalogJson, FactionSheetDefJson, GameSession } from 'sc-console/core'

/** OVERMIND's real printed data: the base sheet's five, and the two Stage I cards whose rosters
 *  differ from it and from each other (`CatalogFixtures`/`LeadershipCardFixtures`). */
function overmindCatalog(): CatalogIndex {
  const sheet = (over: Partial<FactionSheetDefJson> = {}): FactionSheetDefJson => ({
    id: 'OVERMIND',
    normalOrderTokenCounts: [],
    specialOrderTokenCounts: [],
    combatCardHandLimit: 0,
    startingUnits: [],
    startingWorkers: 0,
    startingTransports: 0,
    moduleSpaceLimit: 0,
    defendOrderTokenCount: 0,
    ...over,
  })
  const unit = (id: string, printedName: string) =>
    ({ id, printedName, availability: 'BOTH' }) as unknown as CatalogJson['units'][number]
  const card = (index: number, printedName: string, startingUnits: string[]) =>
    ({
      id: { faction: 'OVERMIND', stage: 'I', index },
      faction: 'OVERMIND',
      stage: 'I',
      printedName,
      startingUnits,
      startingWorkers: 0,
      startingTransports: 1,
      cardText: '',
      specialVictoryTrait: false,
      heroTrait: false,
      keepInPlayArea: false,
      effects: [],
    }) as unknown as CatalogJson['leadershipCards'][number]

  return new CatalogIndex({
    schemaVersion: 65,
    cards: [],
    units: [unit('zerg_zergling', 'Zergling'), unit('zerg_hydralisk', 'Hydralisk')],
    planets: [],
    buildings: [],
    workers: [],
    transports: [],
    bases: [],
    modules: [],
    resourceCards: [],
    permanentResources: [],
    eventCards: [],
    ordersPerRound: 0,
    factionCardPool: [],
    eventDeckRemovalCounts: [],
    specialVictoryObjectives: [],
    factionSheets: [
      sheet({
        startingUnits: ['zerg_zergling', 'zerg_zergling', 'zerg_zergling', 'zerg_zergling', 'zerg_hydralisk'],
      }),
    ],
    // Structurally empty under Brood War — the roster moved onto the card.
    broodWarFactionSheets: [sheet()],
    broodWarUnitOverlays: [],
    installations: [],
    leadershipCards: [
      card(1, 'Endless Hunger', ['zerg_zergling', 'zerg_hydralisk', 'zerg_hydralisk']),
      card(2, 'The Swarm', ['zerg_zergling', 'zerg_zergling', 'zerg_zergling', 'zerg_zergling', 'zerg_hydralisk']),
    ],
    guardTokenComponentLimit: 12,
  } as unknown as CatalogJson)
}

function overmindView(broodWar: boolean, chosenLeadershipCards: unknown[] = []): WirePlayerView {
  return {
    player: 'p1',
    state: {
      ruleset: { broodWar, variants: [] },
      flow: { stack: [{ '@kind': 'SetupFrame', step: 'PLACE_STARTING_FORCES' }] },
      players: [{ key: 'p1', value: { id: 'p1', faction: 'OVERMIND', chosenLeadershipCards } }],
    },
  } as unknown as WirePlayerView
}

describe('useStartingForcesRoster — the staging list is the roster the ruleset really uses', () => {
  beforeEach(() => {
    setLiveSession({ catalog: overmindCatalog() } as unknown as GameSession)
  })
  afterEach(() => {
    setLiveSession(null)
  })

  it('base game: the Faction Sheet roster, one row per unit, in printed order', () => {
    seedLive([], overmindView(false), twoMarineIndex())
    const rows = renderHook(() => useStartingForcesRoster()).current
    expect(rows.map((r) => r.unitDefId)).toEqual([
      'zerg_zergling',
      'zerg_zergling',
      'zerg_zergling',
      'zerg_zergling',
      'zerg_hydralisk',
    ])
    // `rosterIndex` is the join key `PlaceStartingForces.unitAreaIndexes` is aligned to — it must
    // be the row's own position, never re-numbered.
    expect(rows.map((r) => r.rosterIndex)).toEqual([0, 1, 2, 3, 4])
  })

  it('Brood War: the chosen Stage I card, not the sheet — the reported "5 shown, 3 placeable"', () => {
    seedLive([], overmindView(true, [{ faction: 'OVERMIND', stage: 'I', index: 1 }]), twoMarineIndex())
    const rows = renderHook(() => useStartingForcesRoster()).current
    expect(rows.map((r) => r.label)).toEqual(['Zergling', 'Hydralisk', 'Hydralisk'])
    expect(rows.map((r) => r.rosterIndex)).toEqual([0, 1, 2])
  })

  it('Brood War: a different Stage I card gives a different roster — the card is really read', () => {
    seedLive([], overmindView(true, [{ faction: 'OVERMIND', stage: 'I', index: 2 }]), twoMarineIndex())
    expect(renderHook(() => useStartingForcesRoster()).current).toHaveLength(5)
  })

  it('is empty in mock mode, and with no live session catalog to read', () => {
    seedLive([], overmindView(false), twoMarineIndex())
    switchToMockMode()
    expect(renderHook(() => useStartingForcesRoster()).current).toEqual([])

    setLiveSession(null)
    seedLive([], overmindView(false), twoMarineIndex())
    expect(renderHook(() => useStartingForcesRoster()).current).toEqual([])
  })
})
