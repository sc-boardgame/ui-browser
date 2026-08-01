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
  useCanDeclineStrategyChoice,
  useCanPassResearchStep,
  useChoosableFactions,
  useCommandsAreaEntries,
  useFactionPickerActive,
  useOverlayPage,
  useTechnologiesOnOffer,
  useTechnologyCosts,
  useUnitDropHighlight,
} from './liveReact'

const cmd = (o: Record<string, unknown>): Command => o as unknown as Command
const u = (type: string, index: number): UnitId => ({ owner: 'p1', type, index })

// ── the probe harness ────────────────────────────────────────────────────────────────────────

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

  const PAYMENT: PaymentWire = [
    { key: MINERAL_CARD, value: 2 },
    { key: GAS_CARD, value: 1 },
  ]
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
