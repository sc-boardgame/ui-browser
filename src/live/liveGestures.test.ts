import { describe, expect, it, beforeEach, vi } from 'vitest'
import { labelCommand } from 'sc-console/core'
import type {
  Command,
  PlayerView as WirePlayerView,
  Rejection,
  ResourceCardId,
  SubmitResult,
  UnitId,
} from 'sc-console/core'
import { useConsoleStore } from '../console/consoleStore'
import { useGameStore } from '../state/gameStore'
import { useConfirmStore } from '../state/confirmStore'
import { planetId } from '../engine/types'
import type { ResourceCardState, ResourceCost } from '../engine/types'
import { useLiveStore } from './liveStore'
import { setLiveSession } from './sessionRegistry'
import type { ProjectionIndex } from './projection/projectView'
import { PLANET_ID_MAPPING } from './projection/planetIdMap'
import { commandTypeNeedsConfirm } from './commandBridge'
import {
  beginSetupPlanetDrag,
  beginSetupZAxisDrag,
  cancelSetupPlacementDrag,
  cancelSetupZAxisChoice,
  cancelSetupZAxisDrag,
  noteSetupStep,
  releaseSetupZAxisDrag,
  resolveSetupZAxisDrop,
  trackSetupZAxisPointer,
  handleBaseClick,
  handleFactionCardClick,
  handleOrderStackClick,
  handleSetupAreaClick,
  handleSetupPlacementWheel,
  handleTransportClick,
  handleUnitEntityClick,
  liveAcceptsBuildDrop,
  liveAcceptsLiftBaseDrop,
  liveAcceptsSetupBaseDrop,
  liveAcceptsUnitDrop,
  liveLabelCtx,
  liveModeActive,
  releaseSetupPlacementDrag,
  reportUnitDropMiss,
  routeMarkerDraggable,
  submitBuildBasePlacement,
  submitBuildDrop,
  submitBuildPlacement,
  submitBuildTransportPlacement,
  submitBuildWorkersPlacement,
  submitCardFundedBuildingOrModulePurchase,
  submitCardFundedTechnologyPurchase,
  submitAndReport,
  submitChosen,
  submitDeclineStrategyChoice,
  submitPassBuildStep,
  submitPassResearchStep,
  submitLiftBaseDrop,
  submitPurchaseBuildingOrModulePlacement,
  submitPurchaseTechnologyPlacement,
  submitRetreatFromPicker,
  submitSetupBaseDrop,
  submitSetupFirstPlanet,
  submitSetupPlanetGhost,
  submitStrategyChoice,
  submitUnitDrop,
  submitUseIndustrialStrategyPayment,
  trackSetupPlacementPointer,
  unitDropCandidates,
} from './liveGestures'
import { useUiStore } from '../state/uiStore'
import {
  SETUP_FIRST_PLANET_TARGET_ID,
  setupGhostTargetId,
  useSetupPlacementStore,
} from '../state/setupPlacementStore'
import { setLiveCameraController } from './cameraRegistry'
import { deriveGalaxyLayout, zAxisSnapId } from './projection/galaxyLayout'
import { GRID_SPACING } from '../scene/constants'
import { useChooserStore } from './hud/chooserStore'
import { useRetreatPickerStore } from './hud/retreatPickerStore'
import { useLiveToastStore } from './hud/liveToasts'
// [Iteration 7, Stream C, doc 05 §7] Own import block for the starting-forces submit test.
import { submitStartingForces } from './liveGestures'
import { useStartingForcesStore } from '../state/startingForcesStore'
// [Closing pass — iteration7 audit-flagged test gap] Own import block for the unit/transport
// DOM->scene drop wrapper tests (doc 05 §4). Additive only — nothing above this line is touched.
import {
  commitSetupTransportDrop,
  commitSetupUnitDrop,
  liveAcceptsSetupTransportDrop,
  liveAcceptsSetupUnitDrop,
  unassignSetupTransport,
  unassignSetupUnit,
} from './liveGestures'

const u = (type: string, index: number): UnitId => ({ owner: 'p1', type, index })
const cmd = (o: Record<string, unknown>): Command => o as unknown as Command

function index(over: Partial<ProjectionIndex> = {}): ProjectionIndex {
  return {
    unitsByGroup: new Map<string, UnitId[]>([['ug-tarsonis-a0-p1', [u('marine', 0)]]]),
    uiRouteByRouteId: new Map(),
    routeIdByUiRoute: new Map(),
    planetIdMap: PLANET_ID_MAPPING,
    layout: {} as ProjectionIndex['layout'],
    resourceCardIdByUiId: new Map(),
    baseIdByUiBase: new Map(),
    transportIdByUiMarker: new Map(),
    ...over,
  }
}

/** A session that throws if ANY method is touched — proves the hot path never fetches/submits. */
const explodingSession = new Proxy(
  {},
  {
    get() {
      throw new Error('hot path must not touch the session')
    },
  },
)

const unit = { kind: 'unitGroup', id: 'ug-tarsonis-a0-p1' }

describe('liveGestures live-mode gate', () => {
  beforeEach(() => {
    useConsoleStore.setState({ activeSeat: null, mapLive: true })
    useLiveStore.getState().clear()
    setLiveSession(null)
  })

  it('liveModeActive follows activeSeat + mapLive', () => {
    expect(liveModeActive()).toBe(false)
    useConsoleStore.setState({ activeSeat: 'p1' })
    expect(liveModeActive()).toBe(true)
    useConsoleStore.setState({ mapLive: false })
    expect(liveModeActive()).toBe(false)
  })

  it('routeMarkerDraggable is true in mock, false in live (§3.6 gate)', () => {
    expect(routeMarkerDraggable()).toBe(true)
    useConsoleStore.setState({ activeSeat: 'p1' })
    expect(routeMarkerDraggable()).toBe(false)
  })
})

// [Iter. 6, A2 — docs .../iteration6/02-mobilize-drag.md §3.2(c)] `reportUnitDropMiss` — the ONE
// new reporter function this stream adds. `useDragToken.ts`'s pure `resolveUnitDropMiss` already
// pins the drop-in-place exception (never calling this function for that case); these tests pin
// the reporter's own two responsibilities: gate on live mode, and say WHAT (never WHY).
describe('reportUnitDropMiss (Iter. 6, A2)', () => {
  const payload = { kind: 'unitGroup', id: 'ug-tarsonis-a0-p1' }

  beforeEach(() => {
    useConsoleStore.setState({ activeSeat: null, mapLive: true, notices: [] })
    useLiveToastStore.setState({ toasts: [] })
  })

  it('is a no-op in mock mode — no toast, no notice', () => {
    reportUnitDropMiss(payload, 'braken', 2)
    expect(useLiveToastStore.getState().toasts).toEqual([])
    expect(useConsoleStore.getState().notices).toEqual([])
  })

  it('pushes exactly one toast + notice in live mode', () => {
    useConsoleStore.setState({ activeSeat: 'p1' })
    reportUnitDropMiss(payload, 'braken', 2)
    expect(useLiveToastStore.getState().toasts.length).toBe(1)
    expect(useConsoleStore.getState().notices.length).toBe(1)
  })

  it('states WHAT happened (destination named) and asserts no cause the server did not give', () => {
    useConsoleStore.setState({ activeSeat: 'p1' })
    reportUnitDropMiss(payload, 'braken', 2)
    const message = useLiveToastStore.getState().toasts[0]!.lines.join(' ')
    expect(message).toContain('braken')
    expect(message).toContain('area 3') // toAreaIndex 2 -> 1-based "area 3" for the player
    // Never guesses a cause the server didn't give (hookup guide §3.1) — no turn/order/capacity
    // language anywhere in the message.
    expect(message.toLowerCase()).not.toMatch(/turn|order|full|capacity/)
  })
})

// [Iter. 6, Stream F — docs .../iteration6/08-destroy-targeting.md] `handleUnitEntityClick` /
// `handleBaseClick` / `handleTransportClick`: resolve the clicked entity's wire id, match its
// legal Destroy*, and open the SAME `useChooserStore`/`CommandChooser` popover other clicks use —
// via `extraRows` (not `candidates`), because each row must await the confirm modal (doc 08 §4.4)
// before submitting rather than firing `submitChosen` directly.
// A minimal wire view sufficient for `liveLabelCtx()` (destroy rows are labeled via
// `labelCommand`, which reads `ctx.routes` off `wireView.state.routes` — see the
// `liveLabelCtx threads the live view through` block below for the full story).
const WIRE_VIEW_STUB = { state: { routes: [] } } as unknown as WirePlayerView

describe('handleUnitEntityClick / handleBaseClick / handleTransportClick — the destroy chooser', () => {
  const destroyUnit = cmd({ '@type': 'DestroyUnit', player: 'p1', unit: u('marine', 0) })
  const destroyBase = cmd({ '@type': 'DestroyBase', player: 'p1', base: { owner: 'p1', index: 0 } })
  const destroyTransport = cmd({
    '@type': 'DestroyTransport',
    player: 'p1',
    transport: { owner: 'p1', index: 0 },
  })
  const unitPayload = { kind: 'unitGroup', id: 'ug-tarsonis-a0-p1', memberIndex: 0 }

  beforeEach(() => {
    useConsoleStore.setState({ activeSeat: null, mapLive: true })
    useLiveStore.getState().clear()
    useChooserStore.getState().close()
    useConfirmStore.setState({ pending: null })
  })

  it('mock mode: a unit click opens no chooser at all (byte-identical regression proof)', () => {
    useLiveStore.getState().setProjection(WIRE_VIEW_STUB, index())
    useLiveStore.getState().setLegal([destroyUnit], 1, 'p1')
    handleUnitEntityClick(unitPayload)
    expect(useChooserStore.getState().request).toBeNull()
  })

  it('live mode: a unit with a legal DestroyUnit opens the chooser with exactly one destroy row', () => {
    useConsoleStore.setState({ activeSeat: 'p1' })
    useLiveStore.getState().setProjection(WIRE_VIEW_STUB, index())
    useLiveStore.getState().setLegal([destroyUnit], 1, 'p1')
    handleUnitEntityClick(unitPayload, { x: 10, y: 20 })
    const request = useChooserStore.getState().request
    expect(request).not.toBeNull()
    expect(request!.candidates).toEqual([]) // never a plain command row — always extraRows (§4.4)
    expect(request!.extraRows).toHaveLength(1)
    expect(request!.screenX).toBe(10)
    expect(request!.screenY).toBe(20)
  })

  it('live mode: an entity with no legal destroy opens nothing at all — silent, no chooser (§4.3)', () => {
    useConsoleStore.setState({ activeSeat: 'p1' })
    useLiveStore.getState().setProjection(WIRE_VIEW_STUB, index())
    useLiveStore.getState().setLegal([], 1, 'p1') // e.g. an opponent's unit, or CannotDestroyDuringBattle
    handleUnitEntityClick(unitPayload)
    expect(useChooserStore.getState().request).toBeNull()
  })

  it('live mode: an out-of-range/unset memberIndex is a silent no-op, never a crash', () => {
    useConsoleStore.setState({ activeSeat: 'p1' })
    useLiveStore.getState().setProjection(WIRE_VIEW_STUB, index())
    useLiveStore.getState().setLegal([destroyUnit], 1, 'p1')
    handleUnitEntityClick({ kind: 'unitGroup', id: 'ug-tarsonis-a0-p1' }) // no memberIndex at all
    expect(useChooserStore.getState().request).toBeNull()
  })

  it('handleBaseClick: resolves the base via baseIdByUiBase and opens one destroy row; returns true', () => {
    useConsoleStore.setState({ activeSeat: 'p1' })
    const idx = index({ baseIdByUiBase: new Map([['base-tarsonis-a0', { owner: 'p1', index: 0 }]]) })
    useLiveStore.getState().setProjection(WIRE_VIEW_STUB, idx)
    useLiveStore.getState().setLegal([destroyBase], 1, 'p1')
    expect(handleBaseClick('base-tarsonis-a0')).toBe(true)
    expect(useChooserStore.getState().request?.extraRows).toHaveLength(1)
  })

  it('handleBaseClick: a planet with no base entry, or no legal destroy, returns false and opens nothing', () => {
    useConsoleStore.setState({ activeSeat: 'p1' })
    useLiveStore.getState().setProjection(WIRE_VIEW_STUB, index())
    useLiveStore.getState().setLegal([], 1, 'p1')
    expect(handleBaseClick('base-tarsonis-a0')).toBe(false)
    expect(useChooserStore.getState().request).toBeNull()
  })

  it('handleTransportClick: resolves the transport via transportIdByUiMarker and opens one destroy row; returns true', () => {
    useConsoleStore.setState({ activeSeat: 'p1' })
    const idx = index({ transportIdByUiMarker: new Map([['tr-p1-0', { owner: 'p1', index: 0 }]]) })
    useLiveStore.getState().setProjection(WIRE_VIEW_STUB, idx)
    useLiveStore.getState().setLegal([destroyTransport], 1, 'p1')
    expect(handleTransportClick('tr-p1-0')).toBe(true)
    expect(useChooserStore.getState().request?.extraRows).toHaveLength(1)
  })

  it('handleTransportClick: an unresolvable marker id, or no legal destroy, returns false and opens nothing', () => {
    useConsoleStore.setState({ activeSeat: 'p1' })
    useLiveStore.getState().setProjection(WIRE_VIEW_STUB, index())
    useLiveStore.getState().setLegal([], 1, 'p1')
    expect(handleTransportClick('tr-p1-0')).toBe(false)
    expect(useChooserStore.getState().request).toBeNull()
  })
})

// [Iter. 6, Stream F, doc 08 §4.4 / doc 09] The destroy chooser row's `onPick` awaits the confirm
// modal before submitting. This is the load-bearing pair the acceptance checklist names verbatim:
// "Picking Destroy opens the confirm modal; Deny sends nothing; Confirm sends exactly once."
describe('destroy chooser row onPick — Deny sends nothing, Confirm sends exactly once', () => {
  const destroyUnit = cmd({ '@type': 'DestroyUnit', player: 'p1', unit: u('marine', 0) })
  const unitPayload = { kind: 'unitGroup', id: 'ug-tarsonis-a0-p1', memberIndex: 0 }

  beforeEach(() => {
    useConsoleStore.setState({ activeSeat: 'p1', mapLive: true })
    useLiveStore.getState().clear()
    useChooserStore.getState().close()
    useConfirmStore.setState({ pending: null })
  })

  /** Opens the destroy chooser for the one fixture unit and returns its single row's `onPick`. */
  function openAndPick(session: ReturnType<typeof recordingSession>['session']): () => void {
    setLiveSession(session)
    useLiveStore.getState().setProjection(WIRE_VIEW_STUB, index())
    useLiveStore.getState().setLegal([destroyUnit], 1, 'p1')
    handleUnitEntityClick(unitPayload)
    const row = useChooserStore.getState().request!.extraRows![0]!
    return row.onPick
  }

  it('Deny: sends nothing — session.submit is never called', async () => {
    const { session, submit } = recordingSession({ ok: true, events: [] })
    const onPick = openAndPick(session)

    onPick()
    // requestConfirm's Promise executor runs synchronously, so `pending` is set immediately.
    expect(useConfirmStore.getState().pending).not.toBeNull()

    useConfirmStore.getState().deny()
    await Promise.resolve()
    await Promise.resolve()
    await Promise.resolve()

    expect(submit).not.toHaveBeenCalled()
  })

  it('Confirm: submits the destroy command exactly once', async () => {
    const { session, submit } = recordingSession({ ok: true, events: [] })
    const onPick = openAndPick(session)

    onPick()
    expect(useConfirmStore.getState().pending).not.toBeNull()

    useConfirmStore.getState().confirm()
    await Promise.resolve()
    await Promise.resolve()
    await Promise.resolve()

    expect(submit).toHaveBeenCalledTimes(1)
    expect(submit).toHaveBeenCalledWith(destroyUnit)
  })

  it('picking the chooser row does NOT submit before the confirm modal is answered', () => {
    const { session, submit } = recordingSession({ ok: true, events: [] })
    const onPick = openAndPick(session)
    onPick()
    expect(submit).not.toHaveBeenCalled()
  })
})

describe('liveAcceptsUnitDrop (hot path)', () => {
  beforeEach(() => {
    useConsoleStore.setState({ activeSeat: null, mapLive: true })
    useLiveStore.getState().clear()
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    setLiveSession(explodingSession as any)
  })

  it('mock mode accepts any unitGroup (byte-identical to the old predicate) without consulting legal', () => {
    expect(liveAcceptsUnitDrop(unit, 'braken', 3)).toBe(true)
    expect(liveAcceptsUnitDrop({ kind: 'card', id: 'x' }, 'braken', 3)).toBe(false)
  })

  it('live mode accepts only where the cached legal set has a candidate — no fetch', () => {
    useConsoleStore.setState({ activeSeat: 'p1' })
    const legal = [cmd({ '@type': 'MoveUnit', player: 'p1', unit: u('marine', 0), destAreaIndex: 1 })]
    useLiveStore.getState().setProjection({} as unknown as WirePlayerView, index())
    useLiveStore.getState().setLegal(legal, 1, 'p1')

    expect(liveAcceptsUnitDrop(unit, 'tarsonis', 1)).toBe(true) // legal MoveUnit into area 1
    expect(liveAcceptsUnitDrop(unit, 'tarsonis', 0)).toBe(false) // no legal move into area 0
  })

  it('live mode rejects when the legal cache is empty', () => {
    useConsoleStore.setState({ activeSeat: 'p1' })
    expect(liveAcceptsUnitDrop(unit, 'tarsonis', 1)).toBe(false)
  })
})

// [Iter. 6, A3 — docs .../iteration6/02-mobilize-drag.md §4] `liveReact.useUnitDropHighlight` is a
// thin hook wrapper (mode gate + `useUiStore.drag`/`useLiveLegalSeq` subscriptions — untestable
// here, this repo has no hook-rendering harness, see `useDragToken.ts`'s `resolveUnitDropMiss`
// doc comment for the established workaround) around exactly `liveAcceptsUnitDrop` above, called
// with `{ kind: drag.kind, id: drag.entityId, memberIndex: drag.memberIndex }`. These tests pin
// its actual decision surface — the legal-destination SET derivation per dragged member, and the
// movedThisOrder/no-legal-destination case — directly through that already-hot-path-tested
// function, which is exactly what the hook calls per area.
describe('liveAcceptsUnitDrop drives useUnitDropHighlight\'s per-member legal-destination SET (Iter. 6, A3)', () => {
  function twoMemberIndex(): ProjectionIndex {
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

  beforeEach(() => {
    useConsoleStore.setState({ activeSeat: 'p1', mapLive: true })
    useLiveStore.getState().clear()
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    setLiveSession(explodingSession as any)
  })

  it('the highlight set is PER DRAGGED MEMBER, not per group: two members of the same group can have different legal areas', () => {
    const legal = [
      cmd({ '@type': 'MoveUnit', player: 'p1', unit: u('marine', 0), destAreaIndex: 1 }),
      cmd({ '@type': 'MoveUnit', player: 'p1', unit: u('marine', 1), destAreaIndex: 2 }),
    ]
    useLiveStore.getState().setProjection({} as unknown as WirePlayerView, twoMemberIndex())
    useLiveStore.getState().setLegal(legal, 1, 'p1')

    const member0 = { kind: 'unitGroup', id: 'ug-tarsonis-a0-p1', memberIndex: 0 }
    const member1 = { kind: 'unitGroup', id: 'ug-tarsonis-a0-p1', memberIndex: 1 }
    // member 0's legal destination set is {area 1} only
    expect(liveAcceptsUnitDrop(member0, 'tarsonis', 1)).toBe(true)
    expect(liveAcceptsUnitDrop(member0, 'tarsonis', 2)).toBe(false)
    // member 1's legal destination set is {area 2} only — the two sets do not leak into each other
    expect(liveAcceptsUnitDrop(member1, 'tarsonis', 2)).toBe(true)
    expect(liveAcceptsUnitDrop(member1, 'tarsonis', 1)).toBe(false)
  })

  // The doc 05 §4 step 4 acceptance, as a unit test: dragging the SAME marine a second time after
  // it has already moved this order must highlight NOTHING. `movedThisOrder` itself is invisible
  // client-side (doc 02 §4) — this is exactly why the presence-check over `legal` is the right
  // affordance: once the server stops offering a MoveUnit for this member, every area answers
  // false, with no rule ever evaluated locally.
  it('movedThisOrder: once `legal` stops offering a MoveUnit for the dragged member, EVERY area stops highlighting for it', () => {
    useLiveStore.getState().setProjection({} as unknown as WirePlayerView, twoMemberIndex())
    useLiveStore.getState().setLegal(
      [cmd({ '@type': 'MoveUnit', player: 'p1', unit: u('marine', 0), destAreaIndex: 1 })],
      1,
      'p1',
    )
    const member0 = { kind: 'unitGroup', id: 'ug-tarsonis-a0-p1', memberIndex: 0 }
    expect(liveAcceptsUnitDrop(member0, 'tarsonis', 1)).toBe(true)

    // The unit moves; the next re-seed's legal cache (post movedThisOrder) offers nothing for it.
    useLiveStore.getState().setLegal([], 2, 'p1')
    for (let area = 0; area < 4; area++) {
      expect(liveAcceptsUnitDrop(member0, 'tarsonis', area)).toBe(false)
    }
  })

  it('no drag / non-unitGroup kind: the hook itself short-circuits before reaching the bridge — pinned at the payload level', () => {
    // liveAcceptsUnitDrop's own kind guard (shared by the hook's `drag?.kind !== 'unitGroup'`
    // check) — a non-unitGroup payload never consults `legal`.
    expect(liveAcceptsUnitDrop({ kind: 'routeMarker', id: 'route-tarsonis-braken' }, 'tarsonis', 1)).toBe(false)
  })
})

function wireViewWithBuildFrame(planet: string): WirePlayerView {
  return {
    state: {
      flow: {
        stack: [
          {
            '@kind': 'BuildFrame',
            step: 'UNITS',
            order: { owner: 'p1', type: 'BUILD', special: false, index: 0 },
            planet,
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

describe('liveAcceptsBuildDrop / submitBuildDrop (M4, BuildUnit DOM->scene drop)', () => {
  beforeEach(() => {
    useConsoleStore.setState({ activeSeat: 'p1', mapLive: true, pendingConfirm: null })
    useLiveStore.getState().clear()
  })

  it('accepts only where the cached legal set has a matching BuildUnit for that planet+area', () => {
    const legal = [cmd({ '@type': 'BuildUnit', player: 'p1', unit: 'marine', areaIndex: 1, payment: [] })]
    useLiveStore.getState().setProjection(wireViewWithBuildFrame('tarsonis'), index())
    useLiveStore.getState().setLegal(legal, 1, 'p1')

    expect(liveAcceptsBuildDrop('marine', 'tarsonis', 1)).toBe(true)
    expect(liveAcceptsBuildDrop('marine', 'tarsonis', 0)).toBe(false)
    expect(liveAcceptsBuildDrop('marine', 'braken', 1)).toBe(false) // wrong planet
  })

  it('rejects when the legal/wire cache is empty', () => {
    expect(liveAcceptsBuildDrop('marine', 'tarsonis', 1)).toBe(false)
  })

  it('submitBuildDrop routes the single candidate through the confirm mailbox (BuildUnit needsConfirm)', () => {
    const built = cmd({ '@type': 'BuildUnit', player: 'p1', unit: 'marine', areaIndex: 1, payment: [{ key: 'x', value: 2 }] })
    useLiveStore.getState().setProjection(wireViewWithBuildFrame('tarsonis'), index())
    useLiveStore.getState().setLegal([built], 1, 'p1')

    submitBuildDrop('marine', 'tarsonis', 1)

    expect(useConsoleStore.getState().pendingConfirm).toBe(built)
    expect(useConsoleStore.getState().open).toBe(true)
  })

  it('submitBuildDrop is a no-op when there is no matching candidate', () => {
    useLiveStore.getState().setProjection(wireViewWithBuildFrame('tarsonis'), index())
    useLiveStore.getState().setLegal([], 1, 'p1')

    submitBuildDrop('marine', 'tarsonis', 1)

    expect(useConsoleStore.getState().pendingConfirm).toBeNull()
  })
})

function wireViewWithMobilizeFrame(planet: string): WirePlayerView {
  return {
    state: {
      flow: {
        stack: [
          {
            '@kind': 'MobilizeFrame',
            order: { owner: 'p1', type: 'MOBILIZE', special: false, index: 0 },
            planet,
            recallUsed: false,
          },
        ],
      },
    },
  } as unknown as WirePlayerView
}

// ── Iteration 6, Stream C: LiftBase — a SEPARATE DragKind, not a UNIT_DROP_MATCHERS entry
//    (doc 04 §3) ────────────────────────────────────────────────────────────────────────────

describe('liveAcceptsLiftBaseDrop / submitLiftBaseDrop (Iter. 6, Stream C, doc 04 §3)', () => {
  const order = { owner: 'p1', type: 'MOBILIZE' as const, special: false, index: 0 }
  const liftBase = (destAreaIndex: number) =>
    cmd({ '@type': 'LiftBase', player: 'p1', order, base: { owner: 'p1', index: 0 }, destAreaIndex })

  beforeEach(() => {
    useChooserStore.getState().close()
    useConsoleStore.setState({ activeSeat: 'p1', mapLive: true, pendingConfirm: null, open: false })
    useLiveStore.getState().clear()
    setLiveSession(null)
  })

  it('accepts only where the cached legal set has a matching LiftBase for that planet+area', () => {
    useLiveStore.getState().setProjection(wireViewWithMobilizeFrame('tarsonis'), index())
    useLiveStore.getState().setLegal([liftBase(1)], 1, 'p1')

    expect(liveAcceptsLiftBaseDrop('tarsonis', 1)).toBe(true)
    expect(liveAcceptsLiftBaseDrop('tarsonis', 0)).toBe(false)
    expect(liveAcceptsLiftBaseDrop('braken', 1)).toBe(false) // wrong planet
  })

  it('rejects when the legal/wire cache is empty', () => {
    expect(liveAcceptsLiftBaseDrop('tarsonis', 1)).toBe(false)
  })

  it('submitLiftBaseDrop direct-submits the single candidate — LiftBase carries no editable aspect', async () => {
    const { session, submit } = recordingSession({ ok: true } as SubmitResult)
    setLiveSession(session)
    useLiveStore.getState().setProjection(wireViewWithMobilizeFrame('tarsonis'), index())
    const lifted = liftBase(1)
    useLiveStore.getState().setLegal([lifted], 1, 'p1')

    submitLiftBaseDrop('tarsonis', 1)
    await Promise.resolve()

    expect(submit).toHaveBeenCalledTimes(1)
    expect(submit.mock.calls[0]![0]).toBe(lifted)
    expect(useConsoleStore.getState().pendingConfirm).toBeNull() // never the console mailbox
  })

  it('submitLiftBaseDrop is a no-op when there is no matching candidate', () => {
    useLiveStore.getState().setProjection(wireViewWithMobilizeFrame('tarsonis'), index())
    useLiveStore.getState().setLegal([], 1, 'p1')

    submitLiftBaseDrop('tarsonis', 1)

    expect(useChooserStore.getState().request).toBeNull()
  })
})

// ── Iteration 6, M4: the shared unit-drop resolver + the retreat hop (doc 03 §1.1/§3) ────────

describe('submitUnitDrop — the shared multi-matcher resolver (Iter. 6, M4)', () => {
  const order = { owner: 'p1', type: 'MOBILIZE' as const, special: false, index: 0 }
  const move = cmd({ '@type': 'MoveUnit', player: 'p1', order, unit: u('marine', 0), destAreaIndex: 1 })
  const retreat = cmd({
    '@type': 'Retreat',
    player: 'p1',
    order,
    units: [u('marine', 0)],
    route: null,
    destAreaIndex: 1,
  })

  beforeEach(() => {
    useChooserStore.getState().close()
    useRetreatPickerStore.getState().close()
    useConsoleStore.setState({ activeSeat: 'p1', mapLive: true, pendingConfirm: null, open: false })
    useLiveStore.getState().clear()
    setLiveSession(null)
    useLiveStore.getState().setProjection({} as unknown as WirePlayerView, index())
  })

  it('offers Move AND Retreat as 2 candidates when both are legal for the same drop (§3)', () => {
    useLiveStore.getState().setLegal([move, retreat], 1, 'p1')

    submitUnitDrop(unit, 'tarsonis', 1)

    const request = useChooserStore.getState().request
    expect(request?.candidates).toHaveLength(2)
    expect(request?.candidates.map((c) => c['@type'])).toEqual(['MoveUnit', 'Retreat'])
    // Neither branch acted on its own — nothing submitted, no picker, no console.
    expect(useRetreatPickerStore.getState().pending).toBeNull()
    expect(useConsoleStore.getState().pendingConfirm).toBeNull()
  })

  // doc 04 §5's resolver test: Move and Recall consume different resources (Recall is once per
  // order, `MobilizeFrame.recallUsed`) so both being legal for one drop is a real ambiguity, not a
  // duplicate — the chooser is correct here, unlike the old N-row-per-group-member chooser M1 fixed.
  it('offers Move AND Recall as 2 candidates when both are legal for the same drop (doc 04 §2)', () => {
    const wireView = {
      state: {
        flow: {
          stack: [{ '@kind': 'MobilizeFrame', order, planet: 'tarsonis', recallUsed: false }],
        },
      },
    } as unknown as WirePlayerView
    useLiveStore.getState().setProjection(wireView, index())
    const recall = cmd({ '@type': 'UseRecall', player: 'p1', order, unit: u('marine', 0), destAreaIndex: 1 })
    useLiveStore.getState().setLegal([move, recall], 1, 'p1')

    // `matchRecallDrop` (unlike `matchUnitDrop`'s whole-group fallback and `matchRetreatDrop`'s
    // skip-the-filter fallback) needs a resolved unit identity — it can't offer "recall one of
    // these" — so this drag carries `memberIndex: 0` to name the one member `index()` provides.
    submitUnitDrop({ ...unit, memberIndex: 0 }, 'tarsonis', 1)

    const request = useChooserStore.getState().request
    expect(request?.candidates).toHaveLength(2)
    expect(request?.candidates.map((c) => c['@type'])).toEqual(['MoveUnit', 'UseRecall'])
    // Neither branch acted on its own — nothing submitted, no picker, no console.
    expect(useRetreatPickerStore.getState().pending).toBeNull()
    expect(useConsoleStore.getState().pendingConfirm).toBeNull()
  })

  it('a lone Retreat candidate goes STRAIGHT to the in-HUD picker — never the console (§1.1)', () => {
    useLiveStore.getState().setLegal([retreat], 1, 'p1')

    submitUnitDrop(unit, 'tarsonis', 1)

    expect(useRetreatPickerStore.getState().pending).toBe(retreat)
    // Decision 5 (README §5): no console redirect. `openConfirmFor` would have set BOTH of these.
    expect(useConsoleStore.getState().pendingConfirm).toBeNull()
    expect(useConsoleStore.getState().open).toBe(false)
    expect(useChooserStore.getState().request).toBeNull()
  })

  it('a Retreat picked from the chooser takes the same hop (one interception point, not two)', () => {
    submitChosen(retreat)
    expect(useRetreatPickerStore.getState().pending).toBe(retreat)
    expect(useConsoleStore.getState().pendingConfirm).toBeNull()
  })

  it('Retreat is a needsConfirm type — so it can never have reached submitDirect unedited', () => {
    // Pins the premise of the branch above: `Retreat` declares `editable: ['unitList']`, so
    // WITHOUT the retreat hop `submitAndReport` would have routed it to `openConfirmFor`.
    expect(commandTypeNeedsConfirm('Retreat')).toBe(true)
  })

  it('a lone MoveUnit still direct-submits, unchanged by the resolver conversion', async () => {
    const { session, submit } = recordingSession({ ok: true } as SubmitResult)
    setLiveSession(session)
    useLiveStore.getState().setLegal([move], 1, 'p1')

    submitUnitDrop(unit, 'tarsonis', 1)
    await Promise.resolve()

    expect(submit).toHaveBeenCalledTimes(1)
    expect(submit.mock.calls[0]![0]).toBe(move)
    expect(useChooserStore.getState().request).toBeNull()
  })

  it('is a no-op with no candidates, and with an empty legal/index cache', () => {
    useLiveStore.getState().setLegal([], 1, 'p1')
    submitUnitDrop(unit, 'tarsonis', 1)
    expect(useChooserStore.getState().request).toBeNull()
    expect(useRetreatPickerStore.getState().pending).toBeNull()

    useLiveStore.getState().clear()
    submitUnitDrop(unit, 'tarsonis', 1)
    expect(useChooserStore.getState().request).toBeNull()
  })

  // `accepts` and the drop MUST agree — they call the same `unitDropCandidates` (doc 03 §3), so a
  // retreat-only destination has to highlight as well as act.
  it('liveAcceptsUnitDrop accepts a retreat-only destination (highlight agrees with the drop)', () => {
    useLiveStore.getState().setLegal([retreat], 1, 'p1')
    expect(liveAcceptsUnitDrop(unit, 'tarsonis', 1)).toBe(true)
    expect(liveAcceptsUnitDrop(unit, 'tarsonis', 2)).toBe(false)
    expect(unitDropCandidates(unit, 'tarsonis', 1)).toHaveLength(1)
  })

  it('mock mode never reaches the resolver — accepts stays unconditionally true for a unitGroup', () => {
    useConsoleStore.setState({ activeSeat: null })
    useLiveStore.getState().setLegal([], 1, 'p1')
    expect(liveAcceptsUnitDrop(unit, 'braken', 3)).toBe(true)
  })
})

describe('submitRetreatFromPicker (Iter. 6, M4)', () => {
  const order = { owner: 'p1', type: 'MOBILIZE' as const, special: false, index: 0 }
  const retreat = cmd({
    '@type': 'Retreat',
    player: 'p1',
    order,
    units: [u('marine', 0)],
    route: null,
    destAreaIndex: 1,
  })

  beforeEach(() => {
    useConsoleStore.setState({ activeSeat: 'p1', mapLive: true, pendingConfirm: null, open: false, notices: [] })
    useLiveToastStore.setState({ toasts: [] })
    setLiveSession(null)
  })

  it('submits the picker\'s command DIRECTLY — it must not loop back into the picker', async () => {
    const { session, submit } = recordingSession({ ok: true } as SubmitResult)
    setLiveSession(session)

    await submitRetreatFromPicker(retreat as never)

    expect(submit).toHaveBeenCalledTimes(1)
    expect(submit.mock.calls[0]![0]).toBe(retreat)
    expect(useRetreatPickerStore.getState().pending).toBeNull()
    expect(useConsoleStore.getState().pendingConfirm).toBeNull()
  })

  it('reports a rejection through the usual toast/notice path', async () => {
    const rejection = { '@type': 'NotYourTurn' } as unknown as Rejection
    const { session } = recordingSession({ ok: false, rejection } as SubmitResult)
    setLiveSession(session)

    await submitRetreatFromPicker(retreat as never)

    expect(useLiveToastStore.getState().toasts.length).toBe(1)
    expect(useConsoleStore.getState().notices.length).toBe(1)
  })

  it('is a no-op without a session', async () => {
    await expect(submitRetreatFromPicker(retreat as never)).resolves.toBeUndefined()
  })
})

describe('submitChosen routes a needsConfirm command (e.g. a chosen BuildUnit) to the mailbox', () => {
  beforeEach(() => {
    useConsoleStore.setState({ activeSeat: 'p1', mapLive: true, pendingConfirm: null, open: false })
    useLiveStore.getState().clear()
    setLiveSession(null) // submitAndReport must not even need a session for a needsConfirm command
  })

  it('sets consoleStore.pendingConfirm instead of calling session.submit', () => {
    const built = cmd({ '@type': 'BuildUnit', player: 'p1', unit: 'marine', areaIndex: 1, payment: [] })
    submitChosen(built)
    expect(useConsoleStore.getState().pendingConfirm).toBe(built)
  })
})

// ── Iteration 4, item 5 (doc .../iteration4/04 §5.2) ─────────────────────────────────────────
//
// `submitBuildPlacement` is the one gesture in this file that RETURNS its outcome: the caller owns
// the parking cart and must put the dragged item back on a rejection. It is also the one
// deliberate deviation from `openConfirmFor` for an editable command — the payment was already
// composed on the map, so it goes straight out with core's own `withPayment` substitution.
//
// [Live-defect fix, `live/buildPayment.ts`'s header] `submitBuildPlacement` now takes a `cost`
// (the unit's printed cost) and composes the payment to match it EXACTLY, rather than sending
// every staged worker verbatim — that surplus is what the server was rejecting with
// `IncorrectResourcePayment` in real play. Most tests below pass a ZERO cost (`{crystal:0,gas:0}`)
// when they aren't exercising the composition itself, since a zero cost is trivially "sufficient"
// regardless of what's staged and composes an empty wire either way — this keeps every
// candidate-matching/error-path test focused on what it actually checks.

const AREA_CARD: ResourceCardId = { '@kind': 'AreaResourceCardId', planet: 'tarsonis', areaIndex: 0 }
const ZERO_COST: ResourceCost = { crystal: 0, gas: 0 }

function indexWithCard(): ProjectionIndex {
  return { ...index(), resourceCardIdByUiId: new Map<string, ResourceCardId>([['res-tarsonis-1', AREA_CARD]]) }
}

/** A single crystal card at `res-tarsonis-1`, matching `indexWithCard()`'s wire mapping — seeded
 *  into `gameStore.localPlayer.resourceCards` so `stagedToPaymentWire` can resolve its TYPE (the
 *  index alone only carries the wire id, not the resource type). */
function seedResourceCard(): void {
  const card: ResourceCardState = {
    id: 'res-tarsonis-1',
    planetId: planetId('tarsonis'),
    areaIndex: 0,
    type: 'crystal',
    value: 0,
    art: '',
    workersPlaced: 0,
  }
  useGameStore.setState((s) => ({ localPlayer: { ...s.localPlayer, resourceCards: [card] } }))
}

/** A session recording every submit and answering with a fixed result. */
function recordingSession(result: SubmitResult) {
  // Typed parameter so `submit.mock.calls[0][0]` is the command, not an empty tuple.
  const submit = vi.fn(async (_cmd: Command | Record<string, unknown>) => result)
  return { session: { submit } as never, submit }
}

describe('submitBuildPlacement (M4, staging → map)', () => {
  beforeEach(() => {
    useChooserStore.getState().close()
    useConsoleStore.setState({ activeSeat: 'p1', mapLive: true, pendingConfirm: null, open: false })
    useLiveStore.getState().clear()
    useLiveToastStore.setState({ toasts: [] })
    setLiveSession(null)
    seedResourceCard()
  })

  it('errors without submitting when there is no session', async () => {
    useLiveStore.getState().setProjection(wireViewWithBuildFrame('tarsonis'), indexWithCard())
    useLiveStore.getState().setLegal([], 1, 'p1')
    const out = await submitBuildPlacement('marine', 'tarsonis', 1, {}, ZERO_COST)
    expect(out.kind).toBe('error')
  })

  it('0 candidates → error, and NOTHING is submitted', async () => {
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setProjection(wireViewWithBuildFrame('tarsonis'), indexWithCard())
    useLiveStore.getState().setLegal([], 1, 'p1')

    const out = await submitBuildPlacement('marine', 'tarsonis', 1, { 'res-tarsonis-1': 2 }, ZERO_COST)

    expect(out).toEqual({
      kind: 'error',
      message: "can't build this here right now — no legal build order accepts it",
    })
    expect(submit).not.toHaveBeenCalled()
  })

  // [Iteration 4 follow-up bug fix] Unlike every OTHER early return in this function, this branch
  // is now genuinely reachable in real play (a parked unit is always draggable, so
  // `resolveBuildPlacementTarget` can resolve a target that turns out illegal at submit time — see
  // `buildDrop.ts`). Before the fix, this branch returned its `SubmitOutcome` WITHOUT calling
  // `reportOutcome`, so even a caller that DID reach it got zero feedback: no toast, no notice —
  // the exact symptom reported live. This pins that the toast now actually fires.
  it('REGRESSION: 0 candidates also PUSHES the toast + notice, not just the returned outcome', async () => {
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setProjection(wireViewWithBuildFrame('tarsonis'), indexWithCard())
    useLiveStore.getState().setLegal([], 1, 'p1')

    await submitBuildPlacement('marine', 'tarsonis', 1, { 'res-tarsonis-1': 2 }, ZERO_COST)

    expect(submit).not.toHaveBeenCalled()
    expect(useLiveToastStore.getState().toasts.length).toBeGreaterThan(0)
    expect(useLiveToastStore.getState().toasts[0]!.lines.join(' ')).toContain(
      "can't build this here right now",
    )
    expect(useConsoleStore.getState().notices.length).toBeGreaterThan(0)
  })

  it('with no BuildFrame open there are no candidates at all — the frame gate is the matcher\'s', async () => {
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    // A legal BuildUnit exists, but the top frame is not a BuildFrame on this planet.
    useLiveStore.getState().setProjection({ state: { flow: { stack: [] } } } as unknown as WirePlayerView, indexWithCard())
    useLiveStore
      .getState()
      .setLegal([cmd({ '@type': 'BuildUnit', player: 'p1', unit: 'marine', areaIndex: 1, payment: [] })], 1, 'p1')

    const out = await submitBuildPlacement('marine', 'tarsonis', 1, {}, ZERO_COST)

    expect(out.kind).toBe('error')
    expect(submit).not.toHaveBeenCalled()
  })

  // ── the reported bug: staged EXCEEDS the printed cost ────────────────────────────────────────
  it('1 candidate, staged EXCEEDS cost → sends ONLY the cost, never the whole staged set', async () => {
    const offered = cmd({
      '@type': 'BuildUnit',
      player: 'p1',
      unit: 'marine',
      areaIndex: 1,
      payment: [],
      destroys: [],
    })
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setProjection(wireViewWithBuildFrame('tarsonis'), indexWithCard())
    useLiveStore.getState().setLegal([offered], 1, 'p1')

    // 5 staged, but the unit only costs 2 — this is exactly the live-reported defect.
    const out = await submitBuildPlacement('marine', 'tarsonis', 1, { 'res-tarsonis-1': 5 }, {
      crystal: 2,
      gas: 0,
    })

    expect(out).toEqual({ kind: 'ok', spent: { 'res-tarsonis-1': 2 } })
    expect(submit).toHaveBeenCalledTimes(1)
    expect(submit.mock.calls[0]![0]).toEqual({ ...offered, payment: [{ key: AREA_CARD, value: 2 }] })
    // The deliberate deviation: this gesture does NOT open the console's payment editor.
    expect(useConsoleStore.getState().pendingConfirm).toBeNull()
  })

  it('1 candidate, staged EXACTLY equals cost → the whole staged amount is sent', async () => {
    const offered = cmd({ '@type': 'BuildUnit', player: 'p1', unit: 'marine', areaIndex: 1, payment: [], destroys: [] })
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setProjection(wireViewWithBuildFrame('tarsonis'), indexWithCard())
    useLiveStore.getState().setLegal([offered], 1, 'p1')

    const out = await submitBuildPlacement('marine', 'tarsonis', 1, { 'res-tarsonis-1': 2 }, {
      crystal: 2,
      gas: 0,
    })

    expect(out).toEqual({ kind: 'ok', spent: { 'res-tarsonis-1': 2 } })
    expect(submit.mock.calls[0]![0]).toEqual({ ...offered, payment: [{ key: AREA_CARD, value: 2 }] })
  })

  // ── staged insufficient for cost: reported, never a short payment ──────────────────────────
  it('staged INSUFFICIENT for cost → errors + toasts WITHOUT submitting (no fabricated short payment)', async () => {
    const offered = cmd({ '@type': 'BuildUnit', player: 'p1', unit: 'marine', areaIndex: 1, payment: [], destroys: [] })
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setProjection(wireViewWithBuildFrame('tarsonis'), indexWithCard())
    useLiveStore.getState().setLegal([offered], 1, 'p1')

    const out = await submitBuildPlacement('marine', 'tarsonis', 1, { 'res-tarsonis-1': 1 }, {
      crystal: 3,
      gas: 0,
    })

    expect(out.kind).toBe('error')
    expect(submit).not.toHaveBeenCalled()
    expect(useLiveToastStore.getState().toasts.length).toBeGreaterThan(0)
    expect(useConsoleStore.getState().notices.length).toBeGreaterThan(0)
  })

  it('a rejection is RETURNED to the caller and also toasted', async () => {
    const offered = cmd({ '@type': 'BuildUnit', player: 'p1', unit: 'marine', areaIndex: 1, payment: [] })
    const rejection = { '@kind': 'IncorrectResourcePayment', rule: 'BLD-BG-010' } as unknown as Rejection
    const { session } = recordingSession({ ok: false, rejection } as unknown as SubmitResult)
    setLiveSession(session)
    useLiveStore.getState().setProjection(wireViewWithBuildFrame('tarsonis'), indexWithCard())
    useLiveStore.getState().setLegal([offered], 1, 'p1')

    const out = await submitBuildPlacement('marine', 'tarsonis', 1, { 'res-tarsonis-1': 1 }, {
      crystal: 1,
      gas: 0,
    })

    expect(out.kind).toBe('rejected')
    expect(useLiveToastStore.getState().toasts.length).toBeGreaterThan(0)
    expect(useConsoleStore.getState().notices.length).toBeGreaterThan(0)
  })

  it('an unmapped/empty staging against a zero cost still submits — an empty payment is legitimate', async () => {
    const offered = cmd({ '@type': 'BuildUnit', player: 'p1', unit: 'marine', areaIndex: 1, payment: [] })
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setProjection(wireViewWithBuildFrame('tarsonis'), indexWithCard())
    useLiveStore.getState().setLegal([offered], 1, 'p1')

    await submitBuildPlacement('marine', 'tarsonis', 1, { 'res-nowhere-9': 3 }, ZERO_COST)

    const sent = submit.mock.calls[0]![0] as unknown as { payment: unknown }
    expect(sent.payment).toEqual([])
  })

  it('>1 candidate → the chooser opens, nothing is submitted, and the caller is told to roll back', async () => {
    const a = cmd({ '@type': 'BuildUnit', player: 'p1', unit: 'archon', areaIndex: 1, payment: [], destroys: [] })
    const b = cmd({ '@type': 'BuildUnit', player: 'p1', unit: 'archon', areaIndex: 1, payment: [], destroys: [1] })
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setProjection(wireViewWithBuildFrame('tarsonis'), indexWithCard())
    useLiveStore.getState().setLegal([a, b], 1, 'p1')

    const out = await submitBuildPlacement('archon', 'tarsonis', 1, {}, ZERO_COST)

    expect(out.kind).toBe('error')
    expect(submit).not.toHaveBeenCalled()
    expect(useChooserStore.getState().request?.candidates).toEqual([a, b])
  })

  // ── SPO-BG-060 discount-pair selection (sc-boardgame/ui-browser#9) ─────────────────────────
  //
  // Once a special Build order's discount is unused, `legal` can carry BOTH a full-price
  // (`useSpecialDiscount:false`) and a discounted (`:true`) `BuildUnit` for the SAME unit+area.
  // These pin `selectConstructionPayment`'s rule end-to-end through this submit path: no chooser,
  // the correct candidate submitted, the correct (matching) payment attached.

  const plainMarine = cmd({ '@type': 'BuildUnit', player: 'p1', unit: 'marine', areaIndex: 1, payment: [], destroys: [], useSpecialDiscount: false })
  const discountedMarine = cmd({ '@type': 'BuildUnit', player: 'p1', unit: 'marine', areaIndex: 1, payment: [], destroys: [], useSpecialDiscount: true })

  it('both variants legal, staged pays the FULL cost → submits the NON-discounted candidate, no chooser', async () => {
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setProjection(wireViewWithBuildFrame('tarsonis'), indexWithCard())
    useLiveStore.getState().setLegal([plainMarine, discountedMarine], 1, 'p1')

    const out = await submitBuildPlacement('marine', 'tarsonis', 1, { 'res-tarsonis-1': 2 }, { crystal: 2, gas: 0 })

    expect(out).toEqual({ kind: 'ok', spent: { 'res-tarsonis-1': 2 } })
    expect(submit).toHaveBeenCalledTimes(1)
    expect(submit.mock.calls[0]![0]).toEqual({ ...plainMarine, payment: [{ key: AREA_CARD, value: 2 }] })
    expect(useChooserStore.getState().request).toBeNull()
  })

  it('both variants legal, staged is exactly ONE resource short → submits the DISCOUNTED candidate with the reduced payment', async () => {
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setProjection(wireViewWithBuildFrame('tarsonis'), indexWithCard())
    useLiveStore.getState().setLegal([plainMarine, discountedMarine], 1, 'p1')

    // cost is 2 crystal, only 1 staged — one short, exactly what the discount covers.
    const out = await submitBuildPlacement('marine', 'tarsonis', 1, { 'res-tarsonis-1': 1 }, { crystal: 2, gas: 0 })

    expect(out).toEqual({ kind: 'ok', spent: { 'res-tarsonis-1': 1 } })
    expect(submit).toHaveBeenCalledTimes(1)
    expect(submit.mock.calls[0]![0]).toEqual({ ...discountedMarine, payment: [{ key: AREA_CARD, value: 1 }] })
    expect(useChooserStore.getState().request).toBeNull()
  })

  it('only the discounted variant legal (the discount already claimed elsewhere is not offered again) → still submits it directly', async () => {
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setProjection(wireViewWithBuildFrame('tarsonis'), indexWithCard())
    useLiveStore.getState().setLegal([discountedMarine], 1, 'p1')

    const out = await submitBuildPlacement('marine', 'tarsonis', 1, { 'res-tarsonis-1': 2 }, { crystal: 2, gas: 0 })

    expect(out).toEqual({ kind: 'ok', spent: { 'res-tarsonis-1': 2 } })
    expect(submit.mock.calls[0]![0]).toEqual({ ...discountedMarine, payment: [{ key: AREA_CARD, value: 2 }] })
  })

  // issue #9's OWN reported scenario: a 1-mineral unit (Marine), staged ZERO, made free by the
  // discount. The engine's discounted payment here is a genuinely EMPTY wire array — a valid
  // payment, not a missing/falsy field a client-side heuristic might mistake for "not ready".
  it('issue #9 regression: cost is 1 mineral, staged is ZERO → submits the DISCOUNTED candidate with an EMPTY payment, not blocked', async () => {
    const oneMineralPlain = cmd({ '@type': 'BuildUnit', player: 'p1', unit: 'marine', areaIndex: 1, payment: [], destroys: [], useSpecialDiscount: false })
    const oneMineralDiscounted = cmd({ '@type': 'BuildUnit', player: 'p1', unit: 'marine', areaIndex: 1, payment: [], destroys: [], useSpecialDiscount: true })
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setProjection(wireViewWithBuildFrame('tarsonis'), indexWithCard())
    useLiveStore.getState().setLegal([oneMineralPlain, oneMineralDiscounted], 1, 'p1')

    const out = await submitBuildPlacement('marine', 'tarsonis', 1, {}, { crystal: 1, gas: 0 })

    expect(out).toEqual({ kind: 'ok', spent: {} })
    expect(submit).toHaveBeenCalledTimes(1)
    expect(submit.mock.calls[0]![0]).toEqual({ ...oneMineralDiscounted, payment: [] })
    expect(useChooserStore.getState().request).toBeNull()
  })
})

// ── Iteration 4 follow-up (doc 04 §8): submitBuildWorkersPlacement / submitBuildTransportPlacement
//
// Both gestures reuse `submitBuildPlacement`'s composition/rollback discipline exactly — a
// composed-exact-cost payment, `insufficient` short-circuits with a toast and no submit, a
// rejection is returned AND toasted. Neither routes through `openConfirmFor` (same deliberate
// deviation `submitBuildPlacement`'s header documents), and neither resolves a location itself —
// that's `hud/build/placementDrag.ts`'s job (a DOM-rect check for workers, a route resolve for
// transports).

describe('submitBuildWorkersPlacement (Iteration 4 follow-up, doc 04 §8)', () => {
  beforeEach(() => {
    useChooserStore.getState().close()
    useConsoleStore.setState({ activeSeat: 'p1', mapLive: true, pendingConfirm: null, open: false })
    useLiveStore.getState().clear()
    useLiveToastStore.setState({ toasts: [] })
    setLiveSession(null)
    seedResourceCard()
    useLiveStore.getState().setProjection({} as unknown as WirePlayerView, indexWithCard())
  })

  it('errors without submitting when there is no session', async () => {
    useLiveStore.getState().setLegal([], 1, 'p1')
    const out = await submitBuildWorkersPlacement({}, ZERO_COST)
    expect(out.kind).toBe('error')
  })

  it('0 candidates → error + toast, and NOTHING is submitted', async () => {
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setLegal([], 1, 'p1')

    const out = await submitBuildWorkersPlacement({ 'res-tarsonis-1': 2 }, ZERO_COST)

    expect(out.kind).toBe('error')
    expect(submit).not.toHaveBeenCalled()
    expect(useLiveToastStore.getState().toasts.length).toBeGreaterThan(0)
  })

  it('1 candidate, staged EXACTLY equals cost → submits the offered BuildWorkers verbatim (count untouched)', async () => {
    const offered = cmd({ '@type': 'BuildWorkers', player: 'p1', order: { owner: 'p1', type: 'BUILD', special: false, index: 0 }, count: 1, payment: [] })
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setLegal([offered], 1, 'p1')

    const out = await submitBuildWorkersPlacement({ 'res-tarsonis-1': 2 }, { crystal: 2, gas: 0 })

    expect(out).toEqual({ kind: 'ok', spent: { 'res-tarsonis-1': 2 } })
    expect(submit).toHaveBeenCalledTimes(1)
    expect(submit.mock.calls[0]![0]).toEqual({ ...offered, payment: [{ key: AREA_CARD, value: 2 }] })
    expect(useConsoleStore.getState().pendingConfirm).toBeNull() // no console confirm/editor
  })

  it('staged EXCEEDS cost → sends only the cost, never the whole staged set', async () => {
    const offered = cmd({ '@type': 'BuildWorkers', player: 'p1', order: { owner: 'p1', type: 'BUILD', special: false, index: 0 }, count: 1, payment: [] })
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setLegal([offered], 1, 'p1')

    await submitBuildWorkersPlacement({ 'res-tarsonis-1': 5 }, { crystal: 2, gas: 0 })

    expect(submit.mock.calls[0]![0]).toEqual({ ...offered, payment: [{ key: AREA_CARD, value: 2 }] })
  })

  it('staged INSUFFICIENT for cost → errors + toasts WITHOUT submitting', async () => {
    const offered = cmd({ '@type': 'BuildWorkers', player: 'p1', order: { owner: 'p1', type: 'BUILD', special: false, index: 0 }, count: 1, payment: [] })
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setLegal([offered], 1, 'p1')

    const out = await submitBuildWorkersPlacement({ 'res-tarsonis-1': 1 }, { crystal: 3, gas: 0 })

    expect(out.kind).toBe('error')
    expect(submit).not.toHaveBeenCalled()
    expect(useLiveToastStore.getState().toasts.length).toBeGreaterThan(0)
  })

  it('a rejection is RETURNED to the caller and also toasted', async () => {
    const offered = cmd({ '@type': 'BuildWorkers', player: 'p1', order: { owner: 'p1', type: 'BUILD', special: false, index: 0 }, count: 1, payment: [] })
    const rejection = { '@kind': 'InsufficientWorkers', rule: 'BLD-BG-020' } as unknown as Rejection
    const { session } = recordingSession({ ok: false, rejection } as unknown as SubmitResult)
    setLiveSession(session)
    useLiveStore.getState().setLegal([offered], 1, 'p1')

    const out = await submitBuildWorkersPlacement({ 'res-tarsonis-1': 1 }, { crystal: 1, gas: 0 })

    expect(out.kind).toBe('rejected')
    expect(useLiveToastStore.getState().toasts.length).toBeGreaterThan(0)
  })

  // ── SPO-BG-060 discount-pair selection (sc-boardgame/ui-browser#9) ─────────────────────────
  const plainWorkers = cmd({ '@type': 'BuildWorkers', player: 'p1', order: { owner: 'p1', type: 'BUILD', special: true, index: 0 }, count: 1, payment: [], useSpecialDiscount: false })
  const discountedWorkers = cmd({ '@type': 'BuildWorkers', player: 'p1', order: { owner: 'p1', type: 'BUILD', special: true, index: 0 }, count: 1, payment: [], useSpecialDiscount: true })

  it('both variants legal, staged pays the FULL cost → submits the NON-discounted candidate, no chooser', async () => {
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setLegal([plainWorkers, discountedWorkers], 1, 'p1')

    const out = await submitBuildWorkersPlacement({ 'res-tarsonis-1': 2 }, { crystal: 2, gas: 0 })

    expect(out).toEqual({ kind: 'ok', spent: { 'res-tarsonis-1': 2 } })
    expect(submit.mock.calls[0]![0]).toEqual({ ...plainWorkers, payment: [{ key: AREA_CARD, value: 2 }] })
    expect(useChooserStore.getState().request).toBeNull()
  })

  it('both variants legal, staged is exactly ONE resource short → submits the DISCOUNTED candidate with the reduced payment', async () => {
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setLegal([plainWorkers, discountedWorkers], 1, 'p1')

    const out = await submitBuildWorkersPlacement({ 'res-tarsonis-1': 1 }, { crystal: 2, gas: 0 })

    expect(out).toEqual({ kind: 'ok', spent: { 'res-tarsonis-1': 1 } })
    expect(submit.mock.calls[0]![0]).toEqual({ ...discountedWorkers, payment: [{ key: AREA_CARD, value: 1 }] })
    expect(useChooserStore.getState().request).toBeNull()
  })

  // issue #9's OWN reported scenario: a 1-mineral build, staged ZERO, made free by the discount.
  it('issue #9 regression: cost is 1 mineral, staged is ZERO → submits the DISCOUNTED candidate with an EMPTY payment, not blocked', async () => {
    const oneMineralPlain = cmd({ '@type': 'BuildWorkers', player: 'p1', order: { owner: 'p1', type: 'BUILD', special: true, index: 0 }, count: 1, payment: [], useSpecialDiscount: false })
    const oneMineralDiscounted = cmd({ '@type': 'BuildWorkers', player: 'p1', order: { owner: 'p1', type: 'BUILD', special: true, index: 0 }, count: 1, payment: [], useSpecialDiscount: true })
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setLegal([oneMineralPlain, oneMineralDiscounted], 1, 'p1')

    const out = await submitBuildWorkersPlacement({}, { crystal: 1, gas: 0 })

    expect(out).toEqual({ kind: 'ok', spent: {} })
    expect(submit).toHaveBeenCalledTimes(1)
    expect(submit.mock.calls[0]![0]).toEqual({ ...oneMineralDiscounted, payment: [] })
    expect(useChooserStore.getState().request).toBeNull()
  })
})

describe('submitBuildTransportPlacement (Iteration 4 follow-up, doc 04 §8)', () => {
  function indexWithRoute(): ProjectionIndex {
    return { ...indexWithCard(), routeIdByUiRoute: new Map([['route-tarsonis-braken', 10]]) }
  }

  beforeEach(() => {
    useChooserStore.getState().close()
    useConsoleStore.setState({ activeSeat: 'p1', mapLive: true, pendingConfirm: null, open: false })
    useLiveStore.getState().clear()
    useLiveToastStore.setState({ toasts: [] })
    setLiveSession(null)
    seedResourceCard()
    useLiveStore.getState().setProjection({} as unknown as WirePlayerView, indexWithRoute())
  })

  it('errors without submitting when there is no session', async () => {
    useLiveStore.getState().setLegal([], 1, 'p1')
    const out = await submitBuildTransportPlacement('route-tarsonis-braken', {}, ZERO_COST)
    expect(out.kind).toBe('error')
  })

  it('an unknown ui route id (no entry in routeIdByUiRoute) errors without submitting', async () => {
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setLegal([], 1, 'p1')

    const out = await submitBuildTransportPlacement('route-nowhere', {}, ZERO_COST)

    expect(out.kind).toBe('error')
    expect(submit).not.toHaveBeenCalled()
  })

  it('0 candidates for the resolved route → error + toast, nothing submitted', async () => {
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setLegal([], 1, 'p1')

    const out = await submitBuildTransportPlacement('route-tarsonis-braken', { 'res-tarsonis-1': 2 }, ZERO_COST)

    expect(out.kind).toBe('error')
    expect(submit).not.toHaveBeenCalled()
    expect(useLiveToastStore.getState().toasts.length).toBeGreaterThan(0)
  })

  it('a BuildTransport legal on a DIFFERENT route is not a candidate', async () => {
    const otherRoute = cmd({ '@type': 'BuildTransport', player: 'p1', order: { owner: 'p1', type: 'BUILD', special: false, index: 0 }, route: 11, payment: [] })
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setLegal([otherRoute], 1, 'p1')

    const out = await submitBuildTransportPlacement('route-tarsonis-braken', {}, ZERO_COST)

    expect(out.kind).toBe('error')
    expect(submit).not.toHaveBeenCalled()
  })

  it('1 candidate, staged EXACTLY equals cost → submits the offered BuildTransport verbatim (route untouched)', async () => {
    const offered = cmd({ '@type': 'BuildTransport', player: 'p1', order: { owner: 'p1', type: 'BUILD', special: false, index: 0 }, route: 10, payment: [] })
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setLegal([offered], 1, 'p1')

    const out = await submitBuildTransportPlacement('route-tarsonis-braken', { 'res-tarsonis-1': 3 }, {
      crystal: 3,
      gas: 0,
    })

    expect(out).toEqual({ kind: 'ok', spent: { 'res-tarsonis-1': 3 } })
    expect(submit).toHaveBeenCalledTimes(1)
    expect(submit.mock.calls[0]![0]).toEqual({ ...offered, payment: [{ key: AREA_CARD, value: 3 }] })
    expect(useConsoleStore.getState().pendingConfirm).toBeNull()
  })

  it('staged EXCEEDS cost → sends only the cost', async () => {
    const offered = cmd({ '@type': 'BuildTransport', player: 'p1', order: { owner: 'p1', type: 'BUILD', special: false, index: 0 }, route: 10, payment: [] })
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setLegal([offered], 1, 'p1')

    await submitBuildTransportPlacement('route-tarsonis-braken', { 'res-tarsonis-1': 9 }, { crystal: 3, gas: 0 })

    expect(submit.mock.calls[0]![0]).toEqual({ ...offered, payment: [{ key: AREA_CARD, value: 3 }] })
  })

  it('staged INSUFFICIENT for cost → errors + toasts WITHOUT submitting', async () => {
    const offered = cmd({ '@type': 'BuildTransport', player: 'p1', order: { owner: 'p1', type: 'BUILD', special: false, index: 0 }, route: 10, payment: [] })
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setLegal([offered], 1, 'p1')

    const out = await submitBuildTransportPlacement('route-tarsonis-braken', { 'res-tarsonis-1': 1 }, {
      crystal: 4,
      gas: 0,
    })

    expect(out.kind).toBe('error')
    expect(submit).not.toHaveBeenCalled()
    expect(useLiveToastStore.getState().toasts.length).toBeGreaterThan(0)
  })

  it('a rejection is RETURNED to the caller and also toasted', async () => {
    const offered = cmd({ '@type': 'BuildTransport', player: 'p1', order: { owner: 'p1', type: 'BUILD', special: false, index: 0 }, route: 10, payment: [] })
    const rejection = { '@kind': 'TransportAlreadyOnRoute', rule: 'BLD-BG-030' } as unknown as Rejection
    const { session } = recordingSession({ ok: false, rejection } as unknown as SubmitResult)
    setLiveSession(session)
    useLiveStore.getState().setLegal([offered], 1, 'p1')

    const out = await submitBuildTransportPlacement('route-tarsonis-braken', { 'res-tarsonis-1': 1 }, {
      crystal: 1,
      gas: 0,
    })

    expect(out.kind).toBe('rejected')
    expect(useLiveToastStore.getState().toasts.length).toBeGreaterThan(0)
  })

  // ── SPO-BG-060 discount-pair selection (sc-boardgame/ui-browser#9) ─────────────────────────
  const plainTransport = cmd({ '@type': 'BuildTransport', player: 'p1', order: { owner: 'p1', type: 'BUILD', special: true, index: 0 }, route: 10, payment: [], useSpecialDiscount: false })
  const discountedTransport = cmd({ '@type': 'BuildTransport', player: 'p1', order: { owner: 'p1', type: 'BUILD', special: true, index: 0 }, route: 10, payment: [], useSpecialDiscount: true })

  it('both variants legal, staged pays the FULL cost → submits the NON-discounted candidate, no chooser', async () => {
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setLegal([plainTransport, discountedTransport], 1, 'p1')

    const out = await submitBuildTransportPlacement('route-tarsonis-braken', { 'res-tarsonis-1': 3 }, { crystal: 3, gas: 0 })

    expect(out).toEqual({ kind: 'ok', spent: { 'res-tarsonis-1': 3 } })
    expect(submit.mock.calls[0]![0]).toEqual({ ...plainTransport, payment: [{ key: AREA_CARD, value: 3 }] })
    expect(useChooserStore.getState().request).toBeNull()
  })

  it('both variants legal, staged is exactly ONE resource short → submits the DISCOUNTED candidate with the reduced payment', async () => {
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setLegal([plainTransport, discountedTransport], 1, 'p1')

    const out = await submitBuildTransportPlacement('route-tarsonis-braken', { 'res-tarsonis-1': 2 }, { crystal: 3, gas: 0 })

    expect(out).toEqual({ kind: 'ok', spent: { 'res-tarsonis-1': 2 } })
    expect(submit.mock.calls[0]![0]).toEqual({ ...discountedTransport, payment: [{ key: AREA_CARD, value: 2 }] })
    expect(useChooserStore.getState().request).toBeNull()
  })

  // issue #9's OWN reported scenario: a 1-mineral build, staged ZERO, made free by the discount.
  it('issue #9 regression: cost is 1 mineral, staged is ZERO → submits the DISCOUNTED candidate with an EMPTY payment, not blocked', async () => {
    const oneMineralPlain = cmd({ '@type': 'BuildTransport', player: 'p1', order: { owner: 'p1', type: 'BUILD', special: true, index: 0 }, route: 10, payment: [], useSpecialDiscount: false })
    const oneMineralDiscounted = cmd({ '@type': 'BuildTransport', player: 'p1', order: { owner: 'p1', type: 'BUILD', special: true, index: 0 }, route: 10, payment: [], useSpecialDiscount: true })
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setLegal([oneMineralPlain, oneMineralDiscounted], 1, 'p1')

    const out = await submitBuildTransportPlacement('route-tarsonis-braken', {}, { crystal: 1, gas: 0 })

    expect(out).toEqual({ kind: 'ok', spent: {} })
    expect(submit).toHaveBeenCalledTimes(1)
    expect(submit.mock.calls[0]![0]).toEqual({ ...oneMineralDiscounted, payment: [] })
    expect(useChooserStore.getState().request).toBeNull()
  })
})

/** Flushes both microtasks AND the macrotask queue — needed here because `submitPassBuildStep`'s
 *  fire-and-forget chain (`submitAndReport` → `await submitDirect` → `await session.submit`) is
 *  several `await` hops deep; a single `await Promise.resolve()` doesn't reliably drain it (mirrors
 *  `liveWiring.test.ts`'s own `flushMicrotasks` helper). */
function flushMicrotasks(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0))
}

// ── Iteration 5, doc 09 §2: the Build overlay's Next-step button ─────────────────────────────
describe('submitPassBuildStep', () => {
  const order = { owner: 'p1', type: 'BUILD' as const, special: false, index: 0 }

  beforeEach(() => {
    useChooserStore.getState().close()
    useConsoleStore.setState({ activeSeat: 'p1', mapLive: true, pendingConfirm: null, open: false })
    useLiveStore.getState().clear()
    useLiveToastStore.setState({ toasts: [] })
    setLiveSession(null)
  })

  it('is a no-op (no submit) when there is no legal PassBuildStep', async () => {
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setLegal([], 1, 'p1')

    submitPassBuildStep()
    await Promise.resolve()

    expect(submit).not.toHaveBeenCalled()
  })

  it('submits the offered PassBuildStep VERBATIM — never constructs it', async () => {
    const offered = cmd({ '@type': 'PassBuildStep', player: 'p1', order })
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setLegal([offered], 1, 'p1')

    submitPassBuildStep()
    await Promise.resolve() // submitAndReport's fire-and-forget

    expect(submit).toHaveBeenCalledTimes(1)
    expect(submit.mock.calls[0]![0]).toBe(offered) // same object identity — no reconstruction
  })

  it('a rejection surfaces through the LiveToasts/formatRejection path — page derivation is untouched here', async () => {
    const offered = cmd({ '@type': 'PassBuildStep', player: 'p1', order })
    const rejection = { '@kind': 'NotYourBuildOrder', rule: 'BLD-BG-030' } as unknown as Rejection
    const { session } = recordingSession({ ok: false, rejection } as unknown as SubmitResult)
    setLiveSession(session)
    useLiveStore.getState().setLegal([offered], 1, 'p1')

    submitPassBuildStep()
    await flushMicrotasks()

    expect(useLiveToastStore.getState().toasts.length).toBeGreaterThan(0)
    expect(useConsoleStore.getState().notices.length).toBeGreaterThan(0)
  })

  it('does not throw when there is no session at all (defensive — the button is disabled otherwise)', () => {
    const offered = cmd({ '@type': 'PassBuildStep', player: 'p1', order })
    useLiveStore.getState().setLegal([offered], 1, 'p1')
    expect(() => submitPassBuildStep()).not.toThrow()
  })
})

// ── Iteration 5, Stream 8 part C (doc 09 §3/§5/§6/§7): Buildings/Modules & Base placement ──────
//
// Both gestures reuse `submitBuildWorkersPlacement`'s composition/rollback discipline exactly
// (composed-exact-cost payment, `insufficient` short-circuits, a rejection is returned AND
// toasted) and neither routes through `openConfirmFor` — same deliberate deviation.

const buildOrder = { owner: 'p1', type: 'BUILD' as const, special: false, index: 0 }

describe('submitPurchaseBuildingOrModulePlacement (doc 09 §3/§5/§6/§7)', () => {
  beforeEach(() => {
    useChooserStore.getState().close()
    useConsoleStore.setState({ activeSeat: 'p1', mapLive: true, pendingConfirm: null, open: false })
    useLiveStore.getState().clear()
    useLiveToastStore.setState({ toasts: [] })
    setLiveSession(null)
    seedResourceCard()
    useLiveStore.getState().setProjection({} as unknown as WirePlayerView, indexWithCard())
  })

  it('errors without submitting when there is no session', async () => {
    useLiveStore.getState().setLegal([], 1, 'p1')
    const out = await submitPurchaseBuildingOrModulePlacement(
      { kind: 'building', buildingDefId: 'terran_barracks_2' },
      {},
      ZERO_COST,
    )
    expect(out.kind).toBe('error')
  })

  it('0 candidates → error, toasted, and nothing submitted', async () => {
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setLegal([], 1, 'p1')

    const out = await submitPurchaseBuildingOrModulePlacement(
      { kind: 'building', buildingDefId: 'terran_barracks_2' },
      {},
      ZERO_COST,
    )

    expect(out.kind).toBe('error')
    expect(submit).not.toHaveBeenCalled()
    expect(useLiveToastStore.getState().toasts.length).toBeGreaterThan(0)
  })

  it('a building purchase: 1 candidate, EXACT staged cost → submits the offered command verbatim, substituting only payment', async () => {
    const offered = cmd({
      '@type': 'PurchaseBuildingOrModule',
      player: 'p1',
      order: buildOrder,
      upgrade: { '@kind': 'Building', id: 'terran_barracks_2' },
      payment: [],
      useSpecialDiscount: false,
    })
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setLegal([offered], 1, 'p1')

    const out = await submitPurchaseBuildingOrModulePlacement(
      { kind: 'building', buildingDefId: 'terran_barracks_2' },
      { 'res-tarsonis-1': 2 },
      { crystal: 2, gas: 0 },
    )

    expect(out).toEqual({ kind: 'ok', spent: { 'res-tarsonis-1': 2 } })
    expect(submit).toHaveBeenCalledTimes(1)
    expect(submit.mock.calls[0]![0]).toEqual({ ...offered, payment: [{ key: AREA_CARD, value: 2 }] })
    expect(useConsoleStore.getState().pendingConfirm).toBeNull() // the deliberate deviation
  })

  it('a module purchase converts the UI-side (lowercase) race to the WIRE (uppercase) race before matching', async () => {
    const offered = cmd({
      '@type': 'PurchaseBuildingOrModule',
      player: 'p1',
      order: buildOrder,
      upgrade: { '@kind': 'Module', id: { race: 'TERRAN', type: 'SUPPLY' } },
      payment: [],
      useSpecialDiscount: false,
    })
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setLegal([offered], 1, 'p1')

    const out = await submitPurchaseBuildingOrModulePlacement(
      { kind: 'module', moduleDefId: { race: 'terran', type: 'SUPPLY' } },
      { 'res-tarsonis-1': 1 },
      { crystal: 1, gas: 0 },
    )

    expect(out).toEqual({ kind: 'ok', spent: { 'res-tarsonis-1': 1 } })
    expect(submit).toHaveBeenCalledTimes(1)
  })

  it('staged INSUFFICIENT for cost → errors + toasts WITHOUT submitting', async () => {
    const offered = cmd({
      '@type': 'PurchaseBuildingOrModule',
      player: 'p1',
      order: buildOrder,
      upgrade: { '@kind': 'Building', id: 'terran_barracks_2' },
      payment: [],
      useSpecialDiscount: false,
    })
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setLegal([offered], 1, 'p1')

    const out = await submitPurchaseBuildingOrModulePlacement(
      { kind: 'building', buildingDefId: 'terran_barracks_2' },
      { 'res-tarsonis-1': 1 },
      { crystal: 3, gas: 0 },
    )

    expect(out.kind).toBe('error')
    expect(submit).not.toHaveBeenCalled()
  })

  it('a rejection is RETURNED to the caller and also toasted', async () => {
    const offered = cmd({
      '@type': 'PurchaseBuildingOrModule',
      player: 'p1',
      order: buildOrder,
      upgrade: { '@kind': 'Building', id: 'terran_barracks_2' },
      payment: [],
      useSpecialDiscount: false,
    })
    const rejection = { '@kind': 'BuildingAlreadyPurchasedThisOrder', rule: 'BLD-BG-010' } as unknown as Rejection
    const { session } = recordingSession({ ok: false, rejection } as unknown as SubmitResult)
    setLiveSession(session)
    useLiveStore.getState().setLegal([offered], 1, 'p1')

    const out = await submitPurchaseBuildingOrModulePlacement(
      { kind: 'building', buildingDefId: 'terran_barracks_2' },
      { 'res-tarsonis-1': 2 },
      { crystal: 2, gas: 0 },
    )

    expect(out.kind).toBe('rejected')
    expect(useLiveToastStore.getState().toasts.length).toBeGreaterThan(0)
  })

  // ── SPO-BG-060 discount-pair selection (sc-boardgame/ui-browser#9) ─────────────────────────
  const plainPurchase = cmd({
    '@type': 'PurchaseBuildingOrModule',
    player: 'p1',
    order: buildOrder,
    upgrade: { '@kind': 'Building', id: 'terran_barracks_2' },
    payment: [],
    useSpecialDiscount: false,
  })
  const discountedPurchase = cmd({
    '@type': 'PurchaseBuildingOrModule',
    player: 'p1',
    order: buildOrder,
    upgrade: { '@kind': 'Building', id: 'terran_barracks_2' },
    payment: [],
    useSpecialDiscount: true,
  })

  it('both variants legal, staged pays the FULL cost → submits the NON-discounted candidate, no chooser', async () => {
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setLegal([plainPurchase, discountedPurchase], 1, 'p1')

    const out = await submitPurchaseBuildingOrModulePlacement(
      { kind: 'building', buildingDefId: 'terran_barracks_2' },
      { 'res-tarsonis-1': 2 },
      { crystal: 2, gas: 0 },
    )

    expect(out).toEqual({ kind: 'ok', spent: { 'res-tarsonis-1': 2 } })
    expect(submit.mock.calls[0]![0]).toEqual({ ...plainPurchase, payment: [{ key: AREA_CARD, value: 2 }] })
    expect(useChooserStore.getState().request).toBeNull()
  })

  it('both variants legal, staged is exactly ONE resource short → submits the DISCOUNTED candidate with the reduced payment', async () => {
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setLegal([plainPurchase, discountedPurchase], 1, 'p1')

    const out = await submitPurchaseBuildingOrModulePlacement(
      { kind: 'building', buildingDefId: 'terran_barracks_2' },
      { 'res-tarsonis-1': 1 },
      { crystal: 2, gas: 0 },
    )

    expect(out).toEqual({ kind: 'ok', spent: { 'res-tarsonis-1': 1 } })
    expect(submit.mock.calls[0]![0]).toEqual({ ...discountedPurchase, payment: [{ key: AREA_CARD, value: 1 }] })
    expect(useChooserStore.getState().request).toBeNull()
  })

  // issue #9's OWN reported scenario: a 1-mineral purchase, staged ZERO, made free by the discount.
  it('issue #9 regression: cost is 1 mineral, staged is ZERO → submits the DISCOUNTED candidate with an EMPTY payment, not blocked', async () => {
    const oneMineralPlain = cmd({
      '@type': 'PurchaseBuildingOrModule',
      player: 'p1',
      order: buildOrder,
      upgrade: { '@kind': 'Building', id: 'terran_barracks_2' },
      payment: [],
      useSpecialDiscount: false,
    })
    const oneMineralDiscounted = cmd({
      '@type': 'PurchaseBuildingOrModule',
      player: 'p1',
      order: buildOrder,
      upgrade: { '@kind': 'Building', id: 'terran_barracks_2' },
      payment: [],
      useSpecialDiscount: true,
    })
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setLegal([oneMineralPlain, oneMineralDiscounted], 1, 'p1')

    const out = await submitPurchaseBuildingOrModulePlacement(
      { kind: 'building', buildingDefId: 'terran_barracks_2' },
      {},
      { crystal: 1, gas: 0 },
    )

    expect(out).toEqual({ kind: 'ok', spent: {} })
    expect(submit).toHaveBeenCalledTimes(1)
    expect(submit.mock.calls[0]![0]).toEqual({ ...oneMineralDiscounted, payment: [] })
    expect(useChooserStore.getState().request).toBeNull()
  })
})

describe('submitBuildBasePlacement (doc 09 §4/§5/§7)', () => {
  beforeEach(() => {
    useChooserStore.getState().close()
    useConsoleStore.setState({ activeSeat: 'p1', mapLive: true, pendingConfirm: null, open: false })
    useLiveStore.getState().clear()
    useLiveToastStore.setState({ toasts: [] })
    setLiveSession(null)
    seedResourceCard()
  })

  it('errors without submitting when there is no session', async () => {
    useLiveStore.getState().setProjection(wireViewWithBuildFrame('tarsonis'), indexWithCard())
    useLiveStore.getState().setLegal([], 1, 'p1')
    const out = await submitBuildBasePlacement('tarsonis', 1, {}, ZERO_COST)
    expect(out.kind).toBe('error')
  })

  it('0 candidates → error, toasted, and nothing submitted', async () => {
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setProjection(wireViewWithBuildFrame('tarsonis'), indexWithCard())
    useLiveStore.getState().setLegal([], 1, 'p1')

    const out = await submitBuildBasePlacement('tarsonis', 1, { 'res-tarsonis-1': 2 }, ZERO_COST)

    expect(out.kind).toBe('error')
    expect(submit).not.toHaveBeenCalled()
    expect(useLiveToastStore.getState().toasts.length).toBeGreaterThan(0)
  })

  it('1 candidate, EXACT staged cost → submits the offered BuildBase verbatim, substituting only payment', async () => {
    const offered = cmd({
      '@type': 'BuildBase',
      player: 'p1',
      order: buildOrder,
      areaIndex: 1,
      payment: [],
      useSpecialDiscount: false,
    })
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setProjection(wireViewWithBuildFrame('tarsonis'), indexWithCard())
    useLiveStore.getState().setLegal([offered], 1, 'p1')

    const out = await submitBuildBasePlacement('tarsonis', 1, { 'res-tarsonis-1': 2 }, { crystal: 2, gas: 0 })

    expect(out).toEqual({ kind: 'ok', spent: { 'res-tarsonis-1': 2 } })
    expect(submit.mock.calls[0]![0]).toEqual({ ...offered, payment: [{ key: AREA_CARD, value: 2 }] })
    expect(useConsoleStore.getState().pendingConfirm).toBeNull()
  })

  it('a rejection is RETURNED to the caller and also toasted (e.g. NoFriendlyUnitInArea)', async () => {
    const offered = cmd({
      '@type': 'BuildBase',
      player: 'p1',
      order: buildOrder,
      areaIndex: 1,
      payment: [],
      useSpecialDiscount: false,
    })
    const rejection = { '@kind': 'NoFriendlyUnitInArea', rule: 'STP-BG-010' } as unknown as Rejection
    const { session } = recordingSession({ ok: false, rejection } as unknown as SubmitResult)
    setLiveSession(session)
    useLiveStore.getState().setProjection(wireViewWithBuildFrame('tarsonis'), indexWithCard())
    useLiveStore.getState().setLegal([offered], 1, 'p1')

    const out = await submitBuildBasePlacement('tarsonis', 1, { 'res-tarsonis-1': 2 }, { crystal: 2, gas: 0 })

    expect(out.kind).toBe('rejected')
    expect(useLiveToastStore.getState().toasts.length).toBeGreaterThan(0)
  })

  // ── SPO-BG-060 discount-pair selection (sc-boardgame/ui-browser#9) ─────────────────────────
  const plainBase = cmd({ '@type': 'BuildBase', player: 'p1', order: buildOrder, areaIndex: 1, payment: [], useSpecialDiscount: false })
  const discountedBase = cmd({ '@type': 'BuildBase', player: 'p1', order: buildOrder, areaIndex: 1, payment: [], useSpecialDiscount: true })

  it('both variants legal, staged pays the FULL cost → submits the NON-discounted candidate, no chooser', async () => {
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setProjection(wireViewWithBuildFrame('tarsonis'), indexWithCard())
    useLiveStore.getState().setLegal([plainBase, discountedBase], 1, 'p1')

    const out = await submitBuildBasePlacement('tarsonis', 1, { 'res-tarsonis-1': 2 }, { crystal: 2, gas: 0 })

    expect(out).toEqual({ kind: 'ok', spent: { 'res-tarsonis-1': 2 } })
    expect(submit.mock.calls[0]![0]).toEqual({ ...plainBase, payment: [{ key: AREA_CARD, value: 2 }] })
    expect(useChooserStore.getState().request).toBeNull()
  })

  it('both variants legal, staged is exactly ONE resource short → submits the DISCOUNTED candidate with the reduced payment', async () => {
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setProjection(wireViewWithBuildFrame('tarsonis'), indexWithCard())
    useLiveStore.getState().setLegal([plainBase, discountedBase], 1, 'p1')

    const out = await submitBuildBasePlacement('tarsonis', 1, { 'res-tarsonis-1': 1 }, { crystal: 2, gas: 0 })

    expect(out).toEqual({ kind: 'ok', spent: { 'res-tarsonis-1': 1 } })
    expect(submit.mock.calls[0]![0]).toEqual({ ...discountedBase, payment: [{ key: AREA_CARD, value: 1 }] })
    expect(useChooserStore.getState().request).toBeNull()
  })

  // issue #9's OWN reported scenario: a 1-mineral base, staged ZERO, made free by the discount.
  it('issue #9 regression: cost is 1 mineral, staged is ZERO → submits the DISCOUNTED candidate with an EMPTY payment, not blocked', async () => {
    const oneMineralPlain = cmd({ '@type': 'BuildBase', player: 'p1', order: buildOrder, areaIndex: 1, payment: [], useSpecialDiscount: false })
    const oneMineralDiscounted = cmd({ '@type': 'BuildBase', player: 'p1', order: buildOrder, areaIndex: 1, payment: [], useSpecialDiscount: true })
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setProjection(wireViewWithBuildFrame('tarsonis'), indexWithCard())
    useLiveStore.getState().setLegal([oneMineralPlain, oneMineralDiscounted], 1, 'p1')

    const out = await submitBuildBasePlacement('tarsonis', 1, {}, { crystal: 1, gas: 0 })

    expect(out).toEqual({ kind: 'ok', spent: {} })
    expect(submit).toHaveBeenCalledTimes(1)
    expect(submit.mock.calls[0]![0]).toEqual({ ...oneMineralDiscounted, payment: [] })
    expect(useChooserStore.getState().request).toBeNull()
  })
})

// ── B2 (doc .../iteration5/07), engine commit bf6039b: a per-planet click submits THAT planet's ──
// own RevealOrder directly — no more "every revealable order across every planet" chooser.
describe('handleOrderStackClick — per-planet RevealOrder (B2, bf6039b)', () => {
  beforeEach(() => {
    useConsoleStore.setState({ activeSeat: 'p1', mapLive: true })
    useLiveStore.getState().clear()
    useChooserStore.getState().close()
  })

  // `RevealOrder` now names only the (public) `planet` — no `order`/`OrderId` field at all.
  const reveal = (planet: string): Command => cmd({ '@type': 'RevealOrder', player: 'p1', planet })

  it('a click on planet X submits planet X’s RevealOrder directly, with revealable orders on SEVERAL planets legal', async () => {
    // p1 owns the top token on both braken and pridewater — before bf6039b this would have opened
    // a chooser listing both; now each planet's own click resolves to its own command.
    const wireView = {
      player: 'p1',
      orderStacks: [
        { key: 'braken', value: [{ owner: 'p1' }] },
        { key: 'pridewater', value: [{ owner: 'p1' }] },
      ],
    } as unknown as WirePlayerView
    const brakenReveal = reveal('braken')
    const pridewaterReveal = reveal('pridewater')
    const legal = [brakenReveal, pridewaterReveal]
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setProjection(wireView, index())
    useLiveStore.getState().setLegal(legal, 1, 'p1')

    const acted = handleOrderStackClick('braken')
    expect(acted).toBe(true)
    await Promise.resolve() // submitAndReport's fire-and-forget

    expect(submit).toHaveBeenCalledTimes(1)
    expect(submit).toHaveBeenCalledWith(brakenReveal) // planet X's own command, submitted verbatim
    expect(useChooserStore.getState().request).toBeNull() // no chooser — direct submit
  })

  it('a click on planet X still resolves to X when clicking the OTHER revealable planet first', async () => {
    const wireView = {
      player: 'p1',
      orderStacks: [
        { key: 'braken', value: [{ owner: 'p1' }] },
        { key: 'pridewater', value: [{ owner: 'p1' }] },
      ],
    } as unknown as WirePlayerView
    const pridewaterReveal = reveal('pridewater')
    const legal = [reveal('braken'), pridewaterReveal]
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setProjection(wireView, index())
    useLiveStore.getState().setLegal(legal, 1, 'p1')

    const acted = handleOrderStackClick('pridewater')
    expect(acted).toBe(true)
    await Promise.resolve()

    expect(submit).toHaveBeenCalledTimes(1)
    expect(submit).toHaveBeenCalledWith(pridewaterReveal)
  })

  it('falls back to the chooser (nothing submitted) when a planet has no RevealOrder offer', () => {
    const wireView = {
      player: 'p1',
      orderStacks: [{ key: 'braken', value: [{ owner: 'p2' }] }], // p1 does not own the top token
      state: { flow: { stack: [] } },
    } as unknown as WirePlayerView
    const legal: Command[] = [] // nothing legal at all
    useLiveStore.getState().setProjection(wireView, index())
    useLiveStore.getState().setLegal(legal, 1, 'p1')

    const acted = handleOrderStackClick('braken')

    expect(acted).toBe(false) // orderStackActionable returns null — nothing to do here
    expect(useChooserStore.getState().request).toBeNull()
  })

  it('submits directly with no chooser when exactly one reveal is legal (single revealable planet)', async () => {
    const wireView = {
      player: 'p1',
      orderStacks: [{ key: 'braken', value: [{ owner: 'p1' }] }],
    } as unknown as WirePlayerView
    const legal = [reveal('braken')]
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setProjection(wireView, index())
    useLiveStore.getState().setLegal(legal, 1, 'p1')

    const acted = handleOrderStackClick('braken')
    expect(acted).toBe(true)
    await Promise.resolve() // submitAndReport's fire-and-forget

    expect(submit).toHaveBeenCalledTimes(1)
    expect(useChooserStore.getState().request).toBeNull()
  })

  // PLAN-BG-060: the order's TYPE stays hidden until it flips. Prove the whole click→submit path
  // never surfaces it — the submitted command carries only `@type`/`player`/`planet`.
  it('never surfaces the order’s type anywhere on the reveal path', async () => {
    const wireView = {
      player: 'p1',
      orderStacks: [{ key: 'braken', value: [{ owner: 'p1' }] }],
    } as unknown as WirePlayerView
    const legal = [reveal('braken')]
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setProjection(wireView, index())
    useLiveStore.getState().setLegal(legal, 1, 'p1')

    handleOrderStackClick('braken')
    await Promise.resolve()

    expect(submit).toHaveBeenCalledTimes(1)
    const submitted = submit.mock.calls[0]![0] as unknown as Record<string, unknown>
    expect(Object.keys(submitted).sort()).toEqual(['@type', 'planet', 'player'])
    expect(submitted['order']).toBeUndefined()
    expect(submitted['type']).toBeUndefined()
  })
})

// ── Defect #6 (reported from real play): "after an order has been revealed, clicking it again ──
// should show a dropdown modal with execute or take event card options."
//
// The wire data below is VERBATIM from a running server (schemaVersion 31, engine bf6039b),
// captured immediately after a `RevealOrder` was accepted:
//
//   flow.stack head : {"@kind":"ExecutionFrame","current":"player2",
//                      "revealed":{"owner":"player2","type":"MOBILIZE","special":false,"index":1}}
//   orderStacks     : [{"key":"bhekar_ro","value":[…,{"owner":"player2"}]}]   ← token still there
//   legal-commands  : ExecuteOrder + TakeEventCardOption, both naming that same OrderId
//
// Two facts this pins, both of which the affordance depends on and neither of which is obvious:
//  1. the revealed order's token is NOT popped from `orderStacks` by the reveal, so
//     `viewerOwnsTopOrder` still anchors the follow-up to the planet the player just clicked;
//  2. `RevealOrder` is gone from `legal` once used, so `orderStackActionable` falls through its
//     `reveal` branch to `follow` rather than re-submitting a reveal the engine would refuse.
describe('handleOrderStackClick — the post-reveal follow-up chooser (defect #6)', () => {
  beforeEach(() => {
    useConsoleStore.setState({ activeSeat: 'player2', mapLive: true, pendingConfirm: null })
    useLiveStore.getState().clear()
    useChooserStore.getState().close()
  })

  const REVEALED_ORDER = { owner: 'player2', type: 'MOBILIZE', special: false, index: 1 }

  /** The wire view exactly as the server renders it to the revealing seat, post-reveal. */
  function postRevealView(): WirePlayerView {
    return {
      player: 'player2',
      orderStacks: [
        {
          key: 'bhekar_ro',
          value: [{ owner: 'player1' }, { owner: 'player2' }, { owner: 'player1' }, { owner: 'player2' }],
        },
      ],
      state: {
        flow: {
          stack: [{ '@kind': 'ExecutionFrame', current: 'player2', revealed: REVEALED_ORDER }],
        },
      },
    } as unknown as WirePlayerView
  }

  const EXECUTE = cmd({ '@type': 'ExecuteOrder', player: 'player2', order: REVEALED_ORDER })
  const TAKE_EVENT_CARD = cmd({
    '@type': 'TakeEventCardOption',
    player: 'player2',
    order: REVEALED_ORDER,
  })

  it('offers BOTH execute and take-event-card in the chooser, verbatim', () => {
    useLiveStore.getState().setProjection(postRevealView(), index())
    useLiveStore.getState().setLegal([EXECUTE, TAKE_EVENT_CARD], 1, 'player2')

    const acted = handleOrderStackClick('bhekarro', { x: 120, y: 240 })

    expect(acted).toBe(true)
    const request = useChooserStore.getState().request
    expect(request?.candidates).toEqual([EXECUTE, TAKE_EVENT_CARD])
    // Select, never construct: the very objects the server offered.
    expect(request?.candidates[0]).toBe(EXECUTE)
    expect(request?.candidates[1]).toBe(TAKE_EVENT_CARD)
    expect(request?.screenX).toBe(120)
    expect(request?.screenY).toBe(240)
  })

  it('direct-submits when only ONE follow-up is legal — the same rule the reveal branch uses', async () => {
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setProjection(postRevealView(), index())
    useLiveStore.getState().setLegal([EXECUTE], 1, 'player2')

    const acted = handleOrderStackClick('bhekarro')
    expect(acted).toBe(true)
    await Promise.resolve()

    expect(submit).toHaveBeenCalledTimes(1)
    expect(submit).toHaveBeenCalledWith(EXECUTE)
    expect(useChooserStore.getState().request).toBeNull()
  })

  it('is inert on a planet whose top token the viewer does not own', () => {
    const view = postRevealView() as unknown as { orderStacks: { key: string; value: unknown[] }[] }
    view.orderStacks[0]!.value = [{ owner: 'player1' }] // p1's token on top now
    useLiveStore.getState().setProjection(view as unknown as WirePlayerView, index())
    useLiveStore.getState().setLegal([EXECUTE, TAKE_EVENT_CARD], 1, 'player2')

    expect(handleOrderStackClick('bhekarro')).toBe(false)
    expect(useChooserStore.getState().request).toBeNull()
  })

  it('is inert once the reveal is no longer pending (the frame moved on)', () => {
    const view = postRevealView() as unknown as {
      state: { flow: { stack: Record<string, unknown>[] } }
    }
    // A MobilizeFrame now sits above the ExecutionFrame — the follow-up moment has passed.
    view.state.flow.stack = [
      { '@kind': 'MobilizeFrame', order: REVEALED_ORDER, planet: 'bhekar_ro', recallUsed: false },
      { '@kind': 'ExecutionFrame', current: 'player2', revealed: REVEALED_ORDER },
    ]
    useLiveStore.getState().setProjection(view as unknown as WirePlayerView, index())
    useLiveStore.getState().setLegal([EXECUTE, TAKE_EVENT_CARD], 1, 'player2')

    expect(handleOrderStackClick('bhekarro')).toBe(false)
  })

  it('a still-legal RevealOrder for the SAME planet wins over the follow-up branch', () => {
    // Ordering guard: the reveal branch is checked first on purpose (a planet with an un-revealed
    // top token must still reveal, even while some other order is mid-follow-up).
    const revealHere = cmd({ '@type': 'RevealOrder', player: 'player2', planet: 'bhekar_ro' })
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setProjection(postRevealView(), index())
    useLiveStore.getState().setLegal([revealHere, EXECUTE, TAKE_EVENT_CARD], 1, 'player2')

    expect(handleOrderStackClick('bhekarro')).toBe(true)
    expect(useChooserStore.getState().request).toBeNull()
    expect(submit).toHaveBeenCalledWith(revealHere)
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// liveLabelCtx — the chooser popover's LabelCtx must carry `view`
//
// Live defect (label-verification, iteration 5): the console-core fix (sc-console commit
// `1f6c0ae`) makes `labelCommand` print a unit's CURRENT area — `Zergling #1 a1` — by reading
// `ctx.view.state.units`, never the command's own `destAreaIndex` (that's where the unit is
// GOING, not where it is). But `liveLabelCtx()` here built its `LabelCtx` from `catalog` +
// `routes` only — `wireView` sat right there in `useLiveStore` and was never threaded through as
// `view`, so the fix was silently inert for every `CommandChooser` popover row: the area suffix
// the user asked for never actually rendered in the browser, no matter how correct sc-console's
// own fix was. Verified end-to-end against a real server before this test was written — see
// docs/agents/tasks/iteration5/label-verification.md.
// ─────────────────────────────────────────────────────────────────────────────
describe('liveLabelCtx threads the live view through — unit labels get their `a<N>` area suffix', () => {
  beforeEach(() => {
    useConsoleStore.setState({ activeSeat: 'player1', mapLive: true })
    useLiveStore.getState().clear()
    setLiveSession(null)
  })

  function wireViewWithUnits(): WirePlayerView {
    return {
      state: {
        routes: [],
        units: [
          {
            key: u('zerg_hydralisk', 1),
            value: { id: u('zerg_hydralisk', 1), controller: 'player1', planet: 'braken', areaIndex: 0 },
          },
          {
            key: u('zerg_hydralisk', 2),
            value: { id: u('zerg_hydralisk', 2), controller: 'player1', planet: 'helios', areaIndex: 1 },
          },
        ],
      },
    } as unknown as WirePlayerView
  }

  it('carries the projected wireView as `LabelCtx.view`', () => {
    const wire = wireViewWithUnits()
    useLiveStore.getState().setProjection(wire, index())

    expect(liveLabelCtx().view).toBe(wire)
  })

  it('`view` is `undefined` (not `null`) before any projection lands', () => {
    expect(useLiveStore.getState().wireView).toBeNull()
    expect(liveLabelCtx().view).toBeUndefined()
  })

  it('REGRESSION: labelCommand, given liveLabelCtx(), names the area the unit is CURRENTLY in — never the destination', () => {
    useLiveStore.getState().setProjection(wireViewWithUnits(), index())
    const ctx = liveLabelCtx()

    // hydralisk #1 stands in area 0 right now; this MoveUnit is sending it to area 2. The label
    // must say `a0` (current), never `a2` (destination) and never omit the suffix entirely.
    const move = cmd({ '@type': 'MoveUnit', player: 'player1', unit: u('zerg_hydralisk', 1), destAreaIndex: 2 })
    const label = labelCommand(move, ctx)
    expect(label).toContain('a0')
    expect(label).not.toContain('a2')

    // hydralisk #2 stands in area 1.
    const transport = cmd({
      '@type': 'TransportUnit',
      player: 'player1',
      order: { owner: 'player1', type: 'MOBILIZE', special: false, index: 1 },
      unit: u('zerg_hydralisk', 2),
      route: 0,
      destAreaIndex: 0,
    })
    expect(labelCommand(transport, ctx)).toContain('a1')
  })
})

// ── Iteration 6, Stream E (doc 07 §7): the Commands area's shared submit path ─────────────────
//
// `CommandsArea.tsx`'s buttons call `submitAndReport` directly (now exported for exactly that
// caller — every other caller lives inside this module already). These pin the "submit-exactly-
// once, verbatim" contract the doc's interaction section requires, mirroring
// `submitPassBuildStep`'s own "same object identity — no reconstruction" test above.
describe('submitAndReport (exported for live/hud/CommandsArea.tsx, doc 07 §7)', () => {
  beforeEach(() => {
    useConsoleStore.setState({ activeSeat: 'p1', mapLive: true, pendingConfirm: null, open: false })
    useLiveStore.getState().clear()
    useLiveToastStore.setState({ toasts: [] })
    setLiveSession(null)
  })

  it('submits a no-editable-aspect command exactly once, verbatim (no session round-trip beyond the one call)', async () => {
    const offered = cmd({
      '@type': 'PassMobilizeStep',
      player: 'p1',
      order: { owner: 'p1', type: 'MOBILIZE', special: false, index: 0 },
    })
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)

    await submitAndReport(offered)

    expect(submit).toHaveBeenCalledTimes(1)
    expect(submit.mock.calls[0]![0]).toBe(offered) // same object identity — never reconstructed
  })

  it('an editable-aspect command (e.g. BuildUnit) never touches the session — routes to the confirm mailbox instead, exactly once', async () => {
    const built = cmd({ '@type': 'BuildUnit', player: 'p1', unit: 'marine', areaIndex: 1, payment: [] })
    setLiveSession(null) // proves no session is needed on this branch at all

    await submitAndReport(built)

    expect(useConsoleStore.getState().pendingConfirm).toBe(built)
  })

  it('calling it twice for two different commands submits each exactly once, not the other one twice', async () => {
    const first = cmd({
      '@type': 'PassMobilizeStep',
      player: 'p1',
      order: { owner: 'p1', type: 'MOBILIZE', special: false, index: 0 },
    })
    const second = cmd({
      '@type': 'DeclineEventCards',
      player: 'p1',
    })
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)

    await submitAndReport(first)
    await submitAndReport(second)

    expect(submit).toHaveBeenCalledTimes(2)
    expect(submit.mock.calls[0]![0]).toBe(first)
    expect(submit.mock.calls[1]![0]).toBe(second)
  })
})

// ── Iteration 6, M11 (doc 07 §4(b), README §5 decision 4), NARROWED by the iteration6
//    integration fix (two-surfaces defect — see this function's own doc comment and
//    commandsArea.ts's header CORRECTION): the Strategy-family bend's own submit path — exported
//    for `live/hud/CommandsArea.tsx`'s `StrategyCardSetRow`. Unlike `submitAndReport`, this must
//    NEVER touch `consoleStore.pendingConfirm`/`open`, even though `UseSpecializedStrategy` carries
//    an `editable` aspect — that is the whole point of the bend (doc 07 §1, README §5 decision 5:
//    no gesture in this iteration may open the console panel). `UseIndustrialStrategy` used to be
//    accepted here too (M11); it moved to the overlay's Strategy page
//    (`submitUseIndustrialStrategyPayment`, tested below) and this function now REJECTS it — see
//    the dedicated test for that rejection, deliberately changed from the old "submits it verbatim"
//    expectation.
describe('submitStrategyChoice (M11, doc 07 §4(b), narrowed by the integration fix) — the Strategy-family console-bypass', () => {
  beforeEach(() => {
    useConsoleStore.setState({ activeSeat: 'p1', mapLive: true, pendingConfirm: null, open: false })
    useLiveStore.getState().clear()
    useLiveToastStore.setState({ toasts: [] })
    setLiveSession(null)
  })

  it('submits a narrowed UseSpecializedStrategy (post-menu withCards) verbatim, exactly once, WITHOUT touching the confirm mailbox', async () => {
    const offered = cmd({ '@type': 'UseSpecializedStrategy', player: 'p1', card: 'ec-2', cards: [1] })
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)

    await submitStrategyChoice(offered)

    expect(submit).toHaveBeenCalledTimes(1)
    expect(submit.mock.calls[0]![0]).toBe(offered)
    expect(useConsoleStore.getState().pendingConfirm).toBeNull()
    expect(useConsoleStore.getState().open).toBe(false)
  })

  it('a rejection surfaces through the usual LiveToasts path, same as submitAndReport\'s direct branch', async () => {
    const offered = cmd({ '@type': 'UseSpecializedStrategy', player: 'p1', card: 'ec-2', cards: [1] })
    const rejection = { '@kind': 'InvalidCardSet', rule: 'RGP-BG-020' } as unknown as Rejection
    const { session } = recordingSession({ ok: false, rejection } as unknown as SubmitResult)
    setLiveSession(session)

    await submitStrategyChoice(offered)

    expect(useLiveToastStore.getState().toasts.length).toBeGreaterThan(0)
    expect(useConsoleStore.getState().notices.length).toBeGreaterThan(0)
    expect(useConsoleStore.getState().pendingConfirm).toBeNull() // still never the console
  })

  it('is a no-op (no throw, no submit) when there is no session at all', async () => {
    const offered = cmd({ '@type': 'UseSpecializedStrategy', player: 'p1', card: 'ec-2', cards: [1] })
    await expect(submitStrategyChoice(offered)).resolves.toBeUndefined()
  })

  // [integration fix] Deliberately changed from the M11 version of this test, which named
  // `UseIndustrialStrategy` as one of TWO accepted exceptions and asserted it submitted verbatim
  // (see the first `it` above, before this edit). `UseIndustrialStrategy` now belongs to the
  // overlay's Strategy page (`submitUseIndustrialStrategyPayment`) — offering it a second submit
  // path here was exactly the two-independent-paths half of the defect this fix closes. This
  // function must now REJECT it just like any other non-`UseSpecializedStrategy` type.
  it('throws for UseIndustrialStrategy — it moved to the overlay Strategy page (integration fix)', async () => {
    const offered = cmd({ '@type': 'UseIndustrialStrategy', player: 'p1', card: 'ec-1', payment: [] })
    await expect(submitStrategyChoice(offered)).rejects.toThrow(/UseIndustrialStrategy/)
  })

  // Deliberately narrow (doc 07 §4(b) bends the rule for the Strategy family ONLY, and now for
  // UseSpecializedStrategy alone within that family): this must refuse any other command type, so
  // a future caller can't casually reuse it to bypass the console confirm flow for an unrelated
  // editable command — DiscardCombatCards above all, which README §5 decision 4 names explicitly
  // as the one that stays out.
  it('throws for any command type outside the one named Strategy-bend exception', async () => {
    const discard = cmd({ '@type': 'DiscardCombatCards', player: 'p1', cards: [1] })
    await expect(submitStrategyChoice(discard)).rejects.toThrow(/DiscardCombatCards/)

    const built = cmd({ '@type': 'BuildUnit', player: 'p1', unit: 'marine', areaIndex: 1, payment: [] })
    await expect(submitStrategyChoice(built)).rejects.toThrow(/BuildUnit/)
  })
})

// ── Iteration 6, Stream I-a (doc `.../iteration6/11-strategy-payment.md` §2–§4/§6): Industrial
//    Strategy payment ──────────────────────────────────────────────────────────────────────────
//
// Same composition/rollback discipline as `submitBuildWorkersPlacement` (composed-EXACT-cost
// payment, `insufficient` short-circuits with a toast and no submit, a rejection is returned AND
// toasted) but with NO `selectConstructionPayment` discount-pair resolution — Industrial Strategy
// never carries a `useSpecialDiscount` pair (doc 11 §2, point 2), and at most one candidate is
// ever legal (point 1).

describe('submitUseIndustrialStrategyPayment (Iteration 6, Stream I-a)', () => {
  beforeEach(() => {
    useChooserStore.getState().close()
    useConsoleStore.setState({ activeSeat: 'p1', mapLive: true, pendingConfirm: null, open: false })
    useLiveStore.getState().clear()
    useLiveToastStore.setState({ toasts: [] })
    setLiveSession(null)
    seedResourceCard()
    useLiveStore.getState().setProjection({} as unknown as WirePlayerView, indexWithCard())
  })

  it('errors without submitting when there is no session', async () => {
    useLiveStore.getState().setLegal([], 1, 'p1')
    const out = await submitUseIndustrialStrategyPayment({}, ZERO_COST)
    expect(out.kind).toBe('error')
  })

  it('0 candidates -> error + toast, and NOTHING is submitted (no Strategy choice owed)', async () => {
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setLegal([], 1, 'p1')

    const out = await submitUseIndustrialStrategyPayment({ 'res-tarsonis-1': 2 }, { crystal: 1, gas: 1 })

    expect(out.kind).toBe('error')
    expect(submit).not.toHaveBeenCalled()
    expect(useLiveToastStore.getState().toasts.length).toBeGreaterThan(0)
  })

  it('1 candidate, staged EXACTLY equals cost -> submits the offered UseIndustrialStrategy with ONLY payment substituted', async () => {
    const offered = cmd({ '@type': 'UseIndustrialStrategy', player: 'p1', card: 5, payment: [] })
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setLegal([offered], 1, 'p1')

    const out = await submitUseIndustrialStrategyPayment({ 'res-tarsonis-1': 1 }, { crystal: 1, gas: 0 })

    expect(out).toEqual({ kind: 'ok', spent: { 'res-tarsonis-1': 1 } })
    expect(submit).toHaveBeenCalledTimes(1)
    expect(submit.mock.calls[0]![0]).toEqual({ ...offered, payment: [{ key: AREA_CARD, value: 1 }] })
    // card + every other field is untouched — only `payment` was substituted.
    expect((submit.mock.calls[0]![0] as { card: number }).card).toBe(5)
    expect(useConsoleStore.getState().pendingConfirm).toBeNull() // no console confirm/editor, despite editable:['payment']
  })

  it('staged EXCEEDS cost -> sends only the printed cost, never the whole staged set (no discount, must match exactly)', async () => {
    const offered = cmd({ '@type': 'UseIndustrialStrategy', player: 'p1', card: 5, payment: [] })
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setLegal([offered], 1, 'p1')

    await submitUseIndustrialStrategyPayment({ 'res-tarsonis-1': 5 }, { crystal: 1, gas: 0 })

    expect(submit.mock.calls[0]![0]).toEqual({ ...offered, payment: [{ key: AREA_CARD, value: 1 }] })
  })

  it('staged INSUFFICIENT for cost -> errors + toasts WITHOUT submitting', async () => {
    const offered = cmd({ '@type': 'UseIndustrialStrategy', player: 'p1', card: 5, payment: [] })
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setLegal([offered], 1, 'p1')

    const out = await submitUseIndustrialStrategyPayment({ 'res-tarsonis-1': 0 }, { crystal: 1, gas: 0 })

    expect(out.kind).toBe('error')
    expect(submit).not.toHaveBeenCalled()
    expect(useLiveToastStore.getState().toasts.length).toBeGreaterThan(0)
  })

  it('a rejection is RETURNED to the caller and also toasted', async () => {
    const offered = cmd({ '@type': 'UseIndustrialStrategy', player: 'p1', card: 5, payment: [] })
    const rejection = { '@kind': 'IncorrectResourcePayment', rule: 'SOME-RULE' } as unknown as Rejection
    const { session } = recordingSession({ ok: false, rejection } as unknown as SubmitResult)
    setLiveSession(session)
    useLiveStore.getState().setLegal([offered], 1, 'p1')

    const out = await submitUseIndustrialStrategyPayment({ 'res-tarsonis-1': 1 }, { crystal: 1, gas: 0 })

    expect(out.kind).toBe('rejected')
    expect(useLiveToastStore.getState().toasts.length).toBeGreaterThan(0)
  })
})

describe('submitDeclineStrategyChoice (Iteration 6, Stream I-a)', () => {
  beforeEach(() => {
    useChooserStore.getState().close()
    useConsoleStore.setState({ activeSeat: 'p1', mapLive: true, pendingConfirm: null, open: false })
    useLiveStore.getState().clear()
    useLiveToastStore.setState({ toasts: [] })
    setLiveSession(null)
  })

  it('is a no-op (no submit) when there is no legal DeclineStrategyChoice', async () => {
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setLegal([], 1, 'p1')

    submitDeclineStrategyChoice()
    await Promise.resolve()

    expect(submit).not.toHaveBeenCalled()
  })

  it('submits the offered DeclineStrategyChoice VERBATIM — exactly one command, never constructed', async () => {
    const offered = cmd({ '@type': 'DeclineStrategyChoice', player: 'p1', card: 5 })
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setLegal([offered], 1, 'p1')

    submitDeclineStrategyChoice()
    await Promise.resolve() // submitAndReport's fire-and-forget

    expect(submit).toHaveBeenCalledTimes(1)
    expect(submit.mock.calls[0]![0]).toBe(offered) // same object identity — no reconstruction
  })

  it('does not go through the console confirm/editor (DeclineStrategyChoice has no editable aspect)', async () => {
    const offered = cmd({ '@type': 'DeclineStrategyChoice', player: 'p1', card: 5 })
    const { session } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setLegal([offered], 1, 'p1')

    submitDeclineStrategyChoice()
    await Promise.resolve()

    expect(useConsoleStore.getState().pendingConfirm).toBeNull()
  })

  it('does not throw when there is no session at all (defensive — the button is disabled otherwise)', () => {
    const offered = cmd({ '@type': 'DeclineStrategyChoice', player: 'p1', card: 5 })
    useLiveStore.getState().setLegal([offered], 1, 'p1')
    expect(() => submitDeclineStrategyChoice()).not.toThrow()
  })
})


// ── Iteration 6, Stream H2 (doc `.../iteration6/10-technology-purchase.md` §6/§7) ───────────────

const researchOrder = { owner: 'p1', type: 'RESEARCH' as const, special: false, index: 0 }

const offeredTech = (techName: string) =>
  cmd({ '@type': 'PurchaseTechnology', player: 'p1', order: researchOrder, techName, payment: [] })

describe('submitPurchaseTechnologyPlacement (doc 10 §6)', () => {
  beforeEach(() => {
    useChooserStore.getState().close()
    useConsoleStore.setState({ activeSeat: 'p1', mapLive: true, pendingConfirm: null, open: false, notices: [] })
    useLiveStore.getState().clear()
    useLiveToastStore.setState({ toasts: [] })
    setLiveSession(null)
    seedResourceCard()
    useLiveStore.getState().setProjection({} as unknown as WirePlayerView, indexWithCard())
  })

  it('errors without submitting when there is no session', async () => {
    useLiveStore.getState().setLegal([], 1, 'p1')
    const out = await submitPurchaseTechnologyPlacement('Stim Packs', {}, ZERO_COST)
    expect(out.kind).toBe('error')
  })

  it('0 candidates → an honest toast, and NOTHING submitted', async () => {
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setLegal([offeredTech('Siege Mode')], 1, 'p1')

    const out = await submitPurchaseTechnologyPlacement('Stim Packs', {}, ZERO_COST)

    expect(out.kind).toBe('error')
    expect(submit).not.toHaveBeenCalled()
    expect(useLiveToastStore.getState().toasts.length).toBeGreaterThan(0)
    // Says WHAT, never WHY — no rule the server didn't give.
    const message = useLiveToastStore.getState().toasts[0]!.lines.join(' ').toLowerCase()
    expect(message).not.toMatch(/afford|prerequisite|already|turn/)
  })

  it('1 candidate, EXACT staged cost → submits the offered command verbatim, substituting only payment', async () => {
    const offered = offeredTech('Stim Packs')
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setLegal([offered], 1, 'p1')

    const out = await submitPurchaseTechnologyPlacement('Stim Packs', { 'res-tarsonis-1': 2 }, { crystal: 2, gas: 0 })

    expect(out).toEqual({ kind: 'ok', spent: { 'res-tarsonis-1': 2 } })
    expect(submit).toHaveBeenCalledTimes(1)
    expect(submit.mock.calls[0]![0]).toEqual({ ...offered, payment: [{ key: AREA_CARD, value: 2 }] })
    // The deliberate deviation (doc 10 §6): `PurchaseTechnology` HAS an editable payment aspect,
    // yet this gesture never hands it to the console panel — the resource modal is its editor.
    expect(useConsoleStore.getState().pendingConfirm).toBeNull()
  })

  /**
   * Doc 05 §4 step 19's second half, and an acceptance line: too few staged workers must produce an
   * honest toast and leave the item recoverable — **not** a server round-trip. Proven here by the
   * session never being touched.
   */
  it('UNDER-staged → honest toast, no submit, no round-trip (the acceptance line for step 19)', async () => {
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setLegal([offeredTech('Stim Packs')], 1, 'p1')

    const out = await submitPurchaseTechnologyPlacement('Stim Packs', { 'res-tarsonis-1': 1 }, { crystal: 3, gas: 0 })

    expect(out.kind).toBe('error')
    expect(submit).not.toHaveBeenCalled()
    expect(useLiveToastStore.getState().toasts.length).toBeGreaterThan(0)
    expect(useConsoleStore.getState().notices.length).toBeGreaterThan(0)
  })

  it('a rejection is RETURNED to the caller (so the cart can roll the item back) and also toasted', async () => {
    const rejection = { '@kind': 'IncorrectResourcePayment', rule: 'RES-BG-020' } as unknown as Rejection
    const { session } = recordingSession({ ok: false, rejection } as unknown as SubmitResult)
    setLiveSession(session)
    useLiveStore.getState().setLegal([offeredTech('Stim Packs')], 1, 'p1')

    const out = await submitPurchaseTechnologyPlacement('Stim Packs', {}, ZERO_COST)

    expect(out.kind).toBe('rejected')
    expect(useLiveToastStore.getState().toasts.length).toBeGreaterThan(0)
  })

  // Doc 10 §5.0: there is no discounted/non-discounted pair to choose between, so a genuine
  // multiplicity is a real ambiguity — the shared chooser, never a silent pick.
  it('>1 candidate for one name → the chooser, and nothing submitted', async () => {
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setLegal([offeredTech('Stim Packs'), offeredTech('Stim Packs')], 1, 'p1')

    const out = await submitPurchaseTechnologyPlacement('Stim Packs', {}, ZERO_COST)

    expect(out.kind).toBe('error')
    expect(submit).not.toHaveBeenCalled()
    expect(useChooserStore.getState().request).not.toBeNull()
  })

  // Doc 10 §5.0: nothing on this path may subtract from the cost. A 1-mineral technology with
  // nothing staged is INSUFFICIENT here — unlike a special Build order, where the discount branch
  // would compose an empty payment for exactly this shape.
  it('never claims a discount: a 1-mineral technology with nothing staged is insufficient, not free', async () => {
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setLegal([offeredTech('Stim Packs')], 1, 'p1')

    const out = await submitPurchaseTechnologyPlacement('Stim Packs', {}, { crystal: 1, gas: 0 })

    expect(out.kind).toBe('error')
    expect(submit).not.toHaveBeenCalled()
  })
})

describe('submitPassResearchStep (doc 10 §7)', () => {
  beforeEach(() => {
    useChooserStore.getState().close()
    useConsoleStore.setState({ activeSeat: 'p1', mapLive: true, pendingConfirm: null, open: false })
    useLiveStore.getState().clear()
    useLiveToastStore.setState({ toasts: [] })
    setLiveSession(null)
  })

  it('is a no-op (no submit) when there is no legal PassResearchStep', async () => {
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setLegal([], 1, 'p1')

    submitPassResearchStep()
    await Promise.resolve()

    expect(submit).not.toHaveBeenCalled()
  })

  it('submits the offered PassResearchStep VERBATIM — never constructs it', async () => {
    const offered = cmd({ '@type': 'PassResearchStep', player: 'p1', order: researchOrder })
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setLegal([offered], 1, 'p1')

    submitPassResearchStep()
    await Promise.resolve()

    expect(submit).toHaveBeenCalledTimes(1)
    expect(submit.mock.calls[0]![0]).toBe(offered)
    // No editable aspect → the direct-submit branch, never the console confirm panel.
    expect(useConsoleStore.getState().pendingConfirm).toBeNull()
  })

  // The two pass commands are not interchangeable — each submit function must ignore the other's.
  it('does not submit a PassBuildStep, and submitPassBuildStep does not submit a PassResearchStep', async () => {
    const passBuild = cmd({ '@type': 'PassBuildStep', player: 'p1', order: buildOrder })
    const passResearch = cmd({ '@type': 'PassResearchStep', player: 'p1', order: researchOrder })

    const a = recordingSession({ ok: true, events: [] })
    setLiveSession(a.session)
    useLiveStore.getState().setLegal([passBuild], 1, 'p1')
    submitPassResearchStep()
    await Promise.resolve()
    expect(a.submit).not.toHaveBeenCalled()

    const b = recordingSession({ ok: true, events: [] })
    setLiveSession(b.session)
    useLiveStore.getState().setLegal([passResearch], 2, 'p1')
    submitPassBuildStep()
    await Promise.resolve()
    expect(b.submit).not.toHaveBeenCalled()
  })
})

// ── Iteration 6, Stream I-b: the CARD-FUNDED technology purchase (doc 11 §5) ────────────────────

/** One `PlayEventCard` offering to fund `techName`. `addOneToHand: false` — the branch a
 *  drag-out-of-Staging gesture names. */
const fundedTech = (card: number, techName: string, payment: unknown[] = [], addOneToHand = false) =>
  cmd({
    '@type': 'PlayEventCard',
    player: 'p1',
    cards: [card],
    resolutions: [{ key: card, value: { '@kind': 'PurchaseTechnologyChoice', techName, payment, addOneToHand } }],
  })

describe('submitCardFundedTechnologyPurchase (doc 11 §5)', () => {
  beforeEach(() => {
    useChooserStore.getState().close()
    useConsoleStore.setState({ activeSeat: 'p1', mapLive: true, pendingConfirm: null, open: false, notices: [] })
    useLiveStore.getState().clear()
    useLiveToastStore.setState({ toasts: [] })
    setLiveSession(null)
    seedResourceCard()
    useLiveStore.getState().setProjection({} as unknown as WirePlayerView, indexWithCard())
  })

  it('errors without submitting when there is no session', async () => {
    useLiveStore.getState().setLegal([], 1, 'p1')
    expect((await submitCardFundedTechnologyPurchase('Stim Packs', {}, ZERO_COST)).kind).toBe('error')
  })

  it('0 candidates → an honest toast, and NOTHING submitted', async () => {
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setLegal([fundedTech(7, 'Siege Mode')], 1, 'p1')

    const out = await submitCardFundedTechnologyPurchase('Stim Packs', {}, ZERO_COST)

    expect(out.kind).toBe('error')
    expect(submit).not.toHaveBeenCalled()
    // Says WHAT, never WHY — no rule the server didn't give.
    const message = useLiveToastStore.getState().toasts[0]!.lines.join(' ').toLowerCase()
    expect(message).not.toMatch(/afford|prerequisite|already|discount|turn/)
  })

  /**
   * The submit shape, and the whole nesting difference from M13's: `PlayEventCard` has no
   * top-level `payment`, so the substitution reaches INSIDE the matched resolution entry. Every
   * other field of the offered command — `cards`, `techName`, `addOneToHand` — survives verbatim.
   */
  it('submits the offered PlayEventCard with only the resolution payment substituted', async () => {
    const offered = fundedTech(7, 'Stim Packs', [{ key: AREA_CARD, value: 9 }])
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setLegal([offered], 1, 'p1')

    const out = await submitCardFundedTechnologyPurchase('Stim Packs', { 'res-tarsonis-1': 2 }, { crystal: 2, gas: 0 })

    expect(out).toEqual({ kind: 'ok', spent: { 'res-tarsonis-1': 2 } })
    expect(submit).toHaveBeenCalledTimes(1)
    expect(submit.mock.calls[0]![0]).toEqual({
      '@type': 'PlayEventCard',
      player: 'p1',
      cards: [7],
      resolutions: [
        {
          key: 7,
          value: {
            '@kind': 'PurchaseTechnologyChoice',
            techName: 'Stim Packs',
            payment: [{ key: AREA_CARD, value: 2 }],
            addOneToHand: false,
          },
        },
      ],
    })
  })

  /**
   * README §5 decision 5, at its sharpest. `PlayEventCard` declares `editable:
   * ['eventCardResolution']`, so the ordinary `submitAndReport` path would hand this to the
   * console's `ResolutionEditor` — the very surface this milestone exists so the player no longer
   * has to reach for.
   */
  it('never routes through the console confirm/editor despite the editable resolution aspect', async () => {
    expect(commandTypeNeedsConfirm('PlayEventCard')).toBe(true)
    const { session } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setLegal([fundedTech(7, 'Stim Packs')], 1, 'p1')

    await submitCardFundedTechnologyPurchase('Stim Packs', { 'res-tarsonis-1': 1 }, { crystal: 1, gas: 0 })

    expect(useConsoleStore.getState().pendingConfirm).toBeNull()
  })

  /**
   * **The specific trap this milestone was warned about.** The offered payment may legitimately be
   * one resource short of the printed cost (the discount is implicit and the server pre-fills it),
   * so the price must be the one the CALLER captured at drag-start — never re-read off the offered
   * command here. Proven by handing over a price that disagrees with the offered payment in both
   * directions and watching the submitted payment follow the ARGUMENT every time.
   */
  it('pays the price passed IN, never a price re-read from the offered payment', async () => {
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    // The offer names 5 minerals; the caller captured 2. The submitted payment must be 2.
    useLiveStore.getState().setLegal([fundedTech(7, 'Ghost', [{ key: AREA_CARD, value: 5 }])], 1, 'p1')

    await submitCardFundedTechnologyPurchase('Ghost', { 'res-tarsonis-1': 4 }, { crystal: 2, gas: 0 })

    const sent = submit.mock.calls[0]![0] as { resolutions: { value: { payment: unknown } }[] }
    expect(sent.resolutions[0]!.value.payment).toEqual([{ key: AREA_CARD, value: 2 }])
  })

  it('a free grant (price {0,0}) submits an EMPTY payment and consumes nothing', async () => {
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setLegal([fundedTech(7, 'Ghost', [])], 1, 'p1')

    const out = await submitCardFundedTechnologyPurchase('Ghost', { 'res-tarsonis-1': 3 }, ZERO_COST)

    expect(out).toEqual({ kind: 'ok', spent: {} })
    const sent = submit.mock.calls[0]![0] as { resolutions: { value: { payment: unknown } }[] }
    expect(sent.resolutions[0]!.value.payment).toEqual([])
  })

  it('UNDER-staged → honest toast, no submit, no round-trip', async () => {
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setLegal([fundedTech(7, 'Ghost')], 1, 'p1')

    const out = await submitCardFundedTechnologyPurchase('Ghost', { 'res-tarsonis-1': 1 }, { crystal: 3, gas: 0 })

    expect(out.kind).toBe('error')
    expect(submit).not.toHaveBeenCalled()
    expect(useLiveToastStore.getState().toasts.length).toBeGreaterThan(0)
  })

  /**
   * Nothing on this path claims the card's discount on the player's behalf: a price of 1 mineral
   * with nothing staged is INSUFFICIENT, not free. Claiming it would mean computing a reduced
   * price client-side, which is exactly what this repo does not do — the server already expressed
   * whatever discount it is granting in the payment it offered.
   */
  it('never claims the discount itself: price 1 mineral with nothing staged is insufficient', async () => {
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setLegal([fundedTech(7, 'Ghost')], 1, 'p1')

    expect((await submitCardFundedTechnologyPurchase('Ghost', {}, { crystal: 1, gas: 0 })).kind).toBe('error')
    expect(submit).not.toHaveBeenCalled()
  })

  it('a rejection is RETURNED to the caller (so the cart can roll back) and also toasted', async () => {
    const rejection = { '@kind': 'IncorrectResourcePayment', rule: 'RES-BG-020' } as unknown as Rejection
    const { session } = recordingSession({ ok: false, rejection } as unknown as SubmitResult)
    setLiveSession(session)
    useLiveStore.getState().setLegal([fundedTech(7, 'Ghost')], 1, 'p1')

    expect((await submitCardFundedTechnologyPurchase('Ghost', {}, ZERO_COST)).kind).toBe('rejected')
    expect(useLiveToastStore.getState().toasts.length).toBeGreaterThan(0)
  })

  it('>1 funding batch → the chooser, and nothing submitted', async () => {
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setLegal([fundedTech(7, 'Ghost'), fundedTech(9, 'Ghost')], 1, 'p1')

    const out = await submitCardFundedTechnologyPurchase('Ghost', {}, ZERO_COST)

    expect(out.kind).toBe('error')
    expect(submit).not.toHaveBeenCalled()
    expect(useChooserStore.getState().request).not.toBeNull()
  })

  /**
   * The two submits are disjoint by command `@type` in BOTH directions — the property that keeps
   * M13's plain-purchase path byte-identical. Neither can see, select, or submit the other's
   * command even when both are in the same legal set.
   */
  it('is disjoint from submitPurchaseTechnologyPlacement in both directions', async () => {
    const plain = offeredTech('Ghost')
    const funded = fundedTech(7, 'Ghost')
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setLegal([plain, funded], 1, 'p1')

    await submitCardFundedTechnologyPurchase('Ghost', { 'res-tarsonis-1': 1 }, { crystal: 1, gas: 0 })
    expect((submit.mock.calls[0]![0] as { '@type': string })['@type']).toBe('PlayEventCard')

    await submitPurchaseTechnologyPlacement('Ghost', { 'res-tarsonis-1': 1 }, { crystal: 1, gas: 0 })
    expect((submit.mock.calls[1]![0] as { '@type': string })['@type']).toBe('PurchaseTechnology')
  })

  /**
   * The regression guard doc 10 §10 asks for in one line: with ONLY a card-funded offer present,
   * M13's plain submit still finds nothing and still submits nothing.
   */
  it('a card-funded offer alone never makes the PLAIN purchase submittable', async () => {
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setLegal([fundedTech(7, 'Ghost')], 1, 'p1')

    expect((await submitPurchaseTechnologyPlacement('Ghost', {}, ZERO_COST)).kind).toBe('error')
    expect(submit).not.toHaveBeenCalled()
  })

  it('does not match the addOneToHand: true branch (the gesture never means "…and add to hand")', async () => {
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setLegal([fundedTech(7, 'Ghost', [], true)], 1, 'p1')

    expect((await submitCardFundedTechnologyPurchase('Ghost', {}, ZERO_COST)).kind).toBe('error')
    expect(submit).not.toHaveBeenCalled()
  })
})

// ── Iteration 11, M6b: the CARD-FUNDED building/module purchase (doc `.../iteration11/
//    03-resolution-kinds/09-purchaseBuildingOrModule.md`) ──────────────────────────────────────
//
// `submitCardFundedTechnologyPurchase`'s exact test shape, one command over: Base Construction /
// Brilliant Engineering fund a `PurchaseBuildingOrModuleChoice` instead of a
// `PurchaseTechnologyChoice`.

/** One `PlayEventCard` offering to fund `upgrade`. */
const fundedUpgrade = (card: number, upgrade: unknown, payment: unknown[] = []) =>
  cmd({
    '@type': 'PlayEventCard',
    player: 'p1',
    cards: [card],
    resolutions: [{ key: card, value: { '@kind': 'PurchaseBuildingOrModuleChoice', upgrade, payment } }],
  })

const BUILDING_UPGRADE = { '@kind': 'Building', id: 'terran_barracks_2' }
const MODULE_UPGRADE = { '@kind': 'Module', id: { race: 'TERRAN', type: 'SUPPLY' } }

describe('submitCardFundedBuildingOrModulePurchase (Iteration 11, M6b)', () => {
  beforeEach(() => {
    useChooserStore.getState().close()
    useConsoleStore.setState({ activeSeat: 'p1', mapLive: true, pendingConfirm: null, open: false, notices: [] })
    useLiveStore.getState().clear()
    useLiveToastStore.setState({ toasts: [] })
    setLiveSession(null)
    seedResourceCard()
    useLiveStore.getState().setProjection({} as unknown as WirePlayerView, indexWithCard())
  })

  it('errors without submitting when there is no session', async () => {
    useLiveStore.getState().setLegal([], 1, 'p1')
    const out = await submitCardFundedBuildingOrModulePurchase(
      { kind: 'building', buildingDefId: 'terran_barracks_2' },
      {},
      ZERO_COST,
    )
    expect(out.kind).toBe('error')
  })

  it('0 candidates → an honest toast, and NOTHING submitted', async () => {
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setLegal([fundedUpgrade(7, { '@kind': 'Building', id: 'terran_shipyard' })], 1, 'p1')

    const out = await submitCardFundedBuildingOrModulePurchase(
      { kind: 'building', buildingDefId: 'terran_barracks_2' },
      {},
      ZERO_COST,
    )

    expect(out.kind).toBe('error')
    expect(submit).not.toHaveBeenCalled()
  })

  it('a building purchase: submits the offered PlayEventCard with only the resolution payment substituted', async () => {
    const offered = fundedUpgrade(7, BUILDING_UPGRADE)
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setLegal([offered], 1, 'p1')

    const out = await submitCardFundedBuildingOrModulePurchase(
      { kind: 'building', buildingDefId: 'terran_barracks_2' },
      { 'res-tarsonis-1': 2 },
      { crystal: 2, gas: 0 },
    )

    expect(out).toEqual({ kind: 'ok', spent: { 'res-tarsonis-1': 2 } })
    expect(submit).toHaveBeenCalledTimes(1)
    expect(submit.mock.calls[0]![0]).toEqual({
      '@type': 'PlayEventCard',
      player: 'p1',
      cards: [7],
      resolutions: [
        {
          key: 7,
          value: {
            '@kind': 'PurchaseBuildingOrModuleChoice',
            upgrade: BUILDING_UPGRADE,
            payment: [{ key: AREA_CARD, value: 2 }],
          },
        },
      ],
    })
  })

  it('a module purchase converts the UI-side (lowercase) race to the WIRE (uppercase) race before matching', async () => {
    const offered = fundedUpgrade(7, MODULE_UPGRADE)
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setLegal([offered], 1, 'p1')

    const out = await submitCardFundedBuildingOrModulePurchase(
      { kind: 'module', moduleDefId: { race: 'terran', type: 'SUPPLY' } },
      { 'res-tarsonis-1': 1 },
      { crystal: 1, gas: 0 },
    )

    expect(out).toEqual({ kind: 'ok', spent: { 'res-tarsonis-1': 1 } })
    expect(submit).toHaveBeenCalledTimes(1)
  })

  it('never routes through the console confirm/editor despite the editable resolution aspect', async () => {
    expect(commandTypeNeedsConfirm('PlayEventCard')).toBe(true)
    const { session } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setLegal([fundedUpgrade(7, BUILDING_UPGRADE)], 1, 'p1')

    await submitCardFundedBuildingOrModulePurchase(
      { kind: 'building', buildingDefId: 'terran_barracks_2' },
      { 'res-tarsonis-1': 1 },
      { crystal: 1, gas: 0 },
    )

    expect(useConsoleStore.getState().pendingConfirm).toBeNull()
  })

  it('pays the price passed IN, never a price re-read from the offered payment', async () => {
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    // The offer names 5 minerals; the caller captured 2. The submitted payment must be 2.
    useLiveStore
      .getState()
      .setLegal([fundedUpgrade(7, BUILDING_UPGRADE, [{ key: AREA_CARD, value: 5 }])], 1, 'p1')

    await submitCardFundedBuildingOrModulePurchase(
      { kind: 'building', buildingDefId: 'terran_barracks_2' },
      { 'res-tarsonis-1': 4 },
      { crystal: 2, gas: 0 },
    )

    const sent = submit.mock.calls[0]![0] as { resolutions: { value: { payment: unknown } }[] }
    expect(sent.resolutions[0]!.value.payment).toEqual([{ key: AREA_CARD, value: 2 }])
  })

  /**
   * Brilliant Engineering, at its sharpest: an empty offered payment (the server's own `free`
   * grant) submits an EMPTY payment, with no `free`-flag branch anywhere in this function.
   */
  it('Brilliant Engineering — a free grant (price {0,0}) submits an EMPTY payment and consumes nothing', async () => {
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setLegal([fundedUpgrade(7, BUILDING_UPGRADE, [])], 1, 'p1')

    const out = await submitCardFundedBuildingOrModulePurchase(
      { kind: 'building', buildingDefId: 'terran_barracks_2' },
      { 'res-tarsonis-1': 3 },
      ZERO_COST,
    )

    expect(out).toEqual({ kind: 'ok', spent: {} })
    const sent = submit.mock.calls[0]![0] as { resolutions: { value: { payment: unknown } }[] }
    expect(sent.resolutions[0]!.value.payment).toEqual([])
  })

  it('UNDER-staged → honest toast, no submit, no round-trip', async () => {
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setLegal([fundedUpgrade(7, BUILDING_UPGRADE)], 1, 'p1')

    const out = await submitCardFundedBuildingOrModulePurchase(
      { kind: 'building', buildingDefId: 'terran_barracks_2' },
      { 'res-tarsonis-1': 1 },
      { crystal: 3, gas: 0 },
    )

    expect(out.kind).toBe('error')
    expect(submit).not.toHaveBeenCalled()
    expect(useLiveToastStore.getState().toasts.length).toBeGreaterThan(0)
  })

  it('a rejection is RETURNED to the caller (so the cart can roll back) and also toasted', async () => {
    const rejection = { '@kind': 'IncorrectResourcePayment', rule: 'RES-BG-020' } as unknown as Rejection
    const { session } = recordingSession({ ok: false, rejection } as unknown as SubmitResult)
    setLiveSession(session)
    useLiveStore.getState().setLegal([fundedUpgrade(7, BUILDING_UPGRADE)], 1, 'p1')

    expect(
      (
        await submitCardFundedBuildingOrModulePurchase(
          { kind: 'building', buildingDefId: 'terran_barracks_2' },
          {},
          ZERO_COST,
        )
      ).kind,
    ).toBe('rejected')
    expect(useLiveToastStore.getState().toasts.length).toBeGreaterThan(0)
  })

  it('>1 funding batch → the chooser, and nothing submitted', async () => {
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore
      .getState()
      .setLegal([fundedUpgrade(7, BUILDING_UPGRADE), fundedUpgrade(9, BUILDING_UPGRADE)], 1, 'p1')

    const out = await submitCardFundedBuildingOrModulePurchase(
      { kind: 'building', buildingDefId: 'terran_barracks_2' },
      {},
      ZERO_COST,
    )

    expect(out.kind).toBe('error')
    expect(submit).not.toHaveBeenCalled()
    expect(useChooserStore.getState().request).not.toBeNull()
  })

  /**
   * §2.6's first disjointness pair, exercised through the submit path: the two are disjoint by
   * command `@type` in BOTH directions, with both commands in one legal set.
   */
  it('is disjoint from submitPurchaseBuildingOrModulePlacement in both directions', async () => {
    const plain = cmd({
      '@type': 'PurchaseBuildingOrModule',
      player: 'p1',
      order: buildOrder,
      upgrade: BUILDING_UPGRADE,
      payment: [],
      useSpecialDiscount: false,
    })
    const funded = fundedUpgrade(7, BUILDING_UPGRADE)
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setLegal([plain, funded], 1, 'p1')

    await submitCardFundedBuildingOrModulePurchase(
      { kind: 'building', buildingDefId: 'terran_barracks_2' },
      { 'res-tarsonis-1': 1 },
      { crystal: 1, gas: 0 },
    )
    expect((submit.mock.calls[0]![0] as { '@type': string })['@type']).toBe('PlayEventCard')

    await submitPurchaseBuildingOrModulePlacement(
      { kind: 'building', buildingDefId: 'terran_barracks_2' },
      { 'res-tarsonis-1': 1 },
      { crystal: 1, gas: 0 },
    )
    expect((submit.mock.calls[1]![0] as { '@type': string })['@type']).toBe('PurchaseBuildingOrModule')
  })

  it('a card-funded offer alone never makes the PLAIN purchase submittable', async () => {
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setLegal([fundedUpgrade(7, BUILDING_UPGRADE)], 1, 'p1')

    expect(
      (
        await submitPurchaseBuildingOrModulePlacement(
          { kind: 'building', buildingDefId: 'terran_barracks_2' },
          {},
          ZERO_COST,
        )
      ).kind,
    ).toBe('error')
    expect(submit).not.toHaveBeenCalled()
  })
})

// ── Iteration 7, Stream A: handleFactionCardClick (doc 02 §6) ───────────────────────────────
describe('handleFactionCardClick', () => {
  const chooseRaynor = cmd({ '@type': 'ChooseFaction', player: 'p1', faction: 'RAYNOR' })

  beforeEach(() => {
    useConsoleStore.setState({ activeSeat: null, mapLive: true })
    useLiveStore.getState().clear()
    setLiveSession(null)
  })

  it('mock mode: returns false and never touches the session (byte-identical regression proof)', () => {
    useLiveStore.getState().setLegal([chooseRaynor], 1, 'p1')
    expect(handleFactionCardClick('RAYNOR')).toBe(false)
  })

  it('live mode: submits the offered ChooseFaction VERBATIM and returns true', async () => {
    useConsoleStore.setState({ activeSeat: 'p1' })
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setLegal([chooseRaynor], 1, 'p1')

    expect(handleFactionCardClick('RAYNOR')).toBe(true)
    await Promise.resolve() // submitAndReport's fire-and-forget
    expect(submit).toHaveBeenCalledTimes(1)
    expect(submit).toHaveBeenCalledWith(chooseRaynor)
  })

  it('a faction with no legal ChooseFaction (taken, or not this seat\'s turn) returns false, submits nothing', () => {
    useConsoleStore.setState({ activeSeat: 'p1' })
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setLegal([chooseRaynor], 1, 'p1')

    expect(handleFactionCardClick('KERRIGAN')).toBe(false)
    expect(submit).not.toHaveBeenCalled()
  })
})

// ── Iteration 7, Stream B: the Setup staging → map placement gesture (doc 03 §4-§6, B.5/B.6) ──
//
// These cases pin the three properties doc 03 §7 names for this file: a drop on a ghost submits
// THAT candidate verbatim; zero candidates sends nothing and reports an honest miss; and a
// `'setupBase'` payload never reaches the planet path. They run the gesture end to end through the
// REAL machinery — a real camera controller (`cameraRegistry`), real registered `uiStore` drop
// targets, and the real `resolveSceneDropTarget` search — so a mistake in how the release finds
// its target shows up here rather than only in a browser.

/** A camera whose ground hit is the client position, 1:1 — so a test can name a world point. */
function identityCamera() {
  return { groundHitFromClient: (x: number, y: number) => ({ x, z: y }) }
}
/** A camera that reports every position as off-map. */
const offMapCamera = { groundHitFromClient: () => null }

function setupIndexWithLayout(): ProjectionIndex {
  // A real two-planet galaxy, so the ghost derivation has a real `PlanetPlacement` to step from.
  const routes = [
    {
      '@kind': 'NormalRoute',
      id: 1,
      a: { planet: 'tarsonis', side: 'NORTH' },
      b: { planet: 'braken', side: 'SOUTH' },
    },
  ] as unknown as Parameters<typeof deriveGalaxyLayout>[0]
  return index({ layout: deriveGalaxyLayout(routes, ['tarsonis', 'braken']) })
}

const placePlanetOn = (existingSide: string, newSide: string) =>
  cmd({
    '@type': 'PlacePlanet',
    player: 'p1',
    planet: 'halcyon',
    attachment: {
      existingPlanet: 'braken',
      existingPlanetPrintedSide: existingSide,
      newPlanetPrintedSide: newSide,
    },
  })

const firstPlanet = cmd({ '@type': 'PlacePlanet', player: 'p1', planet: 'halcyon', attachment: null })

/** Register the ghost drop targets the way `SetupPlacementLayer` does, at the ghosts' own world
 *  cells, and return the ids so a test can clean up. `onDrop` mirrors the production ghost's own —
 *  submit whatever `hoveredIndex` currently names, falling back to this literal ghost — so a test
 *  exercising `handleSetupPlacementWheel` through a real release sees the same behaviour a browser
 *  would (see `SetupPlacementLayer.tsx`'s `SetupGhost` for why this indirection exists: several
 *  ghosts can share one `worldAnchor`, and the nearest-target search always resolves ties to the
 *  same one of them). */
function registerGhostTargets(uiPlanetId: string): string[] {
  const ids: string[] = []
  for (const ghost of useSetupPlacementStore.getState().candidates) {
    const id = setupGhostTargetId(ghost.key)
    ids.push(id)
    useUiStore.getState().registerDropTarget({
      id,
      kind: 'slot',
      worldAnchor: { x: ghost.grid.x * GRID_SPACING, y: 0, z: ghost.grid.z * GRID_SPACING },
      accepts: (p) => p.kind === 'setupPlanet' && p.id === uiPlanetId,
      onDrop: () => {
        const store = useSetupPlacementStore.getState()
        const selected = store.hoveredIndex !== null ? store.candidates[store.hoveredIndex] : undefined
        submitSetupPlanetGhost(selected?.key ?? ghost.key)
      },
    })
  }
  return ids
}

describe('Setup planet placement — begin/track/release (Iteration 7, doc 03 §4/§5)', () => {
  beforeEach(() => {
    useChooserStore.getState().close()
    useConsoleStore.setState({ activeSeat: 'p1', mapLive: true, pendingConfirm: null, open: false })
    useLiveStore.getState().clear()
    useLiveToastStore.setState({ toasts: [] })
    useSetupPlacementStore.getState().endDrag()
    useSetupPlacementStore.getState().setProvisional(null)
    for (const id of Object.keys(useUiStore.getState().dropTargets)) {
      useUiStore.getState().unregisterDropTarget(id)
    }
    setLiveCameraController(null)
    setLiveSession(null)
  })

  it('lights up one ghost per offered candidate the moment the drag starts', () => {
    useLiveStore.getState().setProjection({} as WirePlayerView, setupIndexWithLayout())
    useLiveStore.getState().setLegal([placePlanetOn('NORTH', 'SOUTH'), placePlanetOn('EAST', 'WEST')], 1, 'p1')

    beginSetupPlanetDrag('halcyon')

    const { dragging, candidates, boardWideDrop } = useSetupPlacementStore.getState()
    expect(dragging).toEqual({ kind: 'setupPlanet', id: 'halcyon' })
    expect(candidates).toHaveLength(2)
    expect(candidates.map((g) => g.commandIndex)).toEqual([0, 1])
    expect(boardWideDrop).toBe(false)
  })

  it('a drop on a ghost submits THAT candidate verbatim, and never the console mailbox', async () => {
    const { session, submit } = recordingSession({ ok: true } as SubmitResult)
    setLiveSession(session)
    setLiveCameraController(identityCamera())
    useLiveStore.getState().setProjection({} as WirePlayerView, setupIndexWithLayout())
    const offered = [placePlanetOn('NORTH', 'SOUTH'), placePlanetOn('EAST', 'WEST')]
    useLiveStore.getState().setLegal(offered, 1, 'p1')

    beginSetupPlanetDrag('halcyon')
    registerGhostTargets('halcyon')
    // Release exactly on the SECOND ghost's world cell.
    const target = useSetupPlacementStore.getState().candidates[1]!
    releaseSetupPlacementDrag(target.grid.x * GRID_SPACING, target.grid.z * GRID_SPACING)
    await Promise.resolve()
    await Promise.resolve()

    expect(submit).toHaveBeenCalledTimes(1)
    // VERBATIM: the very object the server offered, not a reconstruction of it.
    expect(submit.mock.calls[0]![0]).toBe(offered[1])
    expect(useConsoleStore.getState().pendingConfirm).toBeNull()
    // The drag is over and left no residue.
    expect(useSetupPlacementStore.getState().dragging).toBeNull()
    expect(useSetupPlacementStore.getState().candidates).toEqual([])
  })

  it('holds the chosen ghost as a provisional planet only until the submit RESOLVES (decision D6)', async () => {
    let resolveSubmit: ((r: SubmitResult) => void) | undefined
    const session = {
      submit: vi.fn(() => new Promise<SubmitResult>((res) => { resolveSubmit = res })),
    } as never
    setLiveSession(session)
    setLiveCameraController(identityCamera())
    useLiveStore.getState().setProjection({} as WirePlayerView, setupIndexWithLayout())
    useLiveStore.getState().setLegal([placePlanetOn('NORTH', 'SOUTH')], 1, 'p1')

    beginSetupPlanetDrag('halcyon')
    registerGhostTargets('halcyon')
    const ghost = useSetupPlacementStore.getState().candidates[0]!
    releaseSetupPlacementDrag(ghost.grid.x * GRID_SPACING, ghost.grid.z * GRID_SPACING)
    await Promise.resolve()

    // In flight: a solid provisional planet at the ghost's own cell and rotation.
    expect(useSetupPlacementStore.getState().provisional).toEqual({
      uiPlanetId: 'halcyon',
      grid: ghost.grid,
      quarterTurns: ghost.quarterTurns,
      rotationY: ghost.rotationY,
    })

    resolveSubmit!({ ok: true } as SubmitResult)
    await Promise.resolve()
    await Promise.resolve()

    // Cleared when the SUBMIT resolves — not when a re-seed is observed.
    expect(useSetupPlacementStore.getState().provisional).toBeNull()
  })

  it('clears the provisional and toasts on a rejection, leaving nothing local to roll back', async () => {
    const rejection = { '@kind': 'NotYourTurn' } as unknown as Rejection
    const { session } = recordingSession({ ok: false, rejection } as SubmitResult)
    setLiveSession(session)
    setLiveCameraController(identityCamera())
    useLiveStore.getState().setProjection({} as WirePlayerView, setupIndexWithLayout())
    useLiveStore.getState().setLegal([placePlanetOn('NORTH', 'SOUTH')], 1, 'p1')

    beginSetupPlanetDrag('halcyon')
    registerGhostTargets('halcyon')
    const ghost = useSetupPlacementStore.getState().candidates[0]!
    releaseSetupPlacementDrag(ghost.grid.x * GRID_SPACING, ghost.grid.z * GRID_SPACING)
    await Promise.resolve()
    await Promise.resolve()
    await Promise.resolve()

    expect(useSetupPlacementStore.getState().provisional).toBeNull()
    expect(useLiveToastStore.getState().toasts.length).toBeGreaterThan(0)
  })

  it('zero candidates: sends nothing and reports an honest miss, never a silent snap-back', () => {
    const { session, submit } = recordingSession({ ok: true } as SubmitResult)
    setLiveSession(session)
    setLiveCameraController(identityCamera())
    useLiveStore.getState().setProjection({} as WirePlayerView, setupIndexWithLayout())
    useLiveStore.getState().setLegal([], 1, 'p1') // not my turn / no legal placement

    beginSetupPlanetDrag('halcyon')
    expect(useSetupPlacementStore.getState().candidates).toEqual([])
    releaseSetupPlacementDrag(0, 0)

    expect(submit).not.toHaveBeenCalled()
    expect(useLiveToastStore.getState().toasts.length).toBeGreaterThan(0)
  })

  it('a release far from every ghost misses — the highlight can never promise what the drop refuses', () => {
    const { session, submit } = recordingSession({ ok: true } as SubmitResult)
    setLiveSession(session)
    setLiveCameraController(identityCamera())
    useLiveStore.getState().setProjection({} as WirePlayerView, setupIndexWithLayout())
    useLiveStore.getState().setLegal([placePlanetOn('NORTH', 'SOUTH')], 1, 'p1')

    beginSetupPlanetDrag('halcyon')
    registerGhostTargets('halcyon')
    releaseSetupPlacementDrag(9999, 9999)

    expect(submit).not.toHaveBeenCalled()
    expect(useLiveToastStore.getState().toasts.length).toBeGreaterThan(0)
  })

  it('hoveredIndex is resolved by the SAME search the drop uses', () => {
    setLiveCameraController(identityCamera())
    useLiveStore.getState().setProjection({} as WirePlayerView, setupIndexWithLayout())
    useLiveStore.getState().setLegal([placePlanetOn('NORTH', 'SOUTH'), placePlanetOn('EAST', 'WEST')], 1, 'p1')

    beginSetupPlanetDrag('halcyon')
    registerGhostTargets('halcyon')

    const second = useSetupPlacementStore.getState().candidates[1]!
    trackSetupPlacementPointer(second.grid.x * GRID_SPACING, second.grid.z * GRID_SPACING)
    expect(useSetupPlacementStore.getState().hoveredIndex).toBe(1)

    trackSetupPlacementPointer(9999, 9999)
    expect(useSetupPlacementStore.getState().hoveredIndex).toBeNull()
  })

  it('empty map: a drop ANYWHERE submits the single attachment:null candidate, with no provisional', async () => {
    const { session, submit } = recordingSession({ ok: true } as SubmitResult)
    setLiveSession(session)
    setLiveCameraController(identityCamera())
    useLiveStore.getState().setProjection({} as WirePlayerView, index())
    useLiveStore.getState().setLegal([firstPlanet], 1, 'p1')

    beginSetupPlanetDrag('halcyon')
    expect(useSetupPlacementStore.getState().candidates).toEqual([]) // nothing to highlight
    expect(useSetupPlacementStore.getState().boardWideDrop).toBe(true)

    // The board-wide target, registered exactly as `SetupPlacementLayer` registers it.
    useUiStore.getState().registerDropTarget({
      id: SETUP_FIRST_PLANET_TARGET_ID,
      kind: 'slot',
      worldAnchor: { x: 0, y: 0, z: 0 },
      accepts: (p) => p.kind === 'setupPlanet' && p.id === 'halcyon',
      onDrop: () => submitSetupFirstPlanet(),
    })
    // Far outside SCENE_DROP_RADIUS — "anywhere on the board" really means anywhere.
    releaseSetupPlacementDrag(400, -250)
    await Promise.resolve()
    await Promise.resolve()

    expect(submit).toHaveBeenCalledTimes(1)
    expect(submit.mock.calls[0]![0]).toBe(firstPlanet)
    // The ENGINE centres the first planet; the client draws no provisional it would have to guess.
    expect(useSetupPlacementStore.getState().provisional).toBeNull()
  })

  it('empty map: a release OFF the map still misses rather than placing blind', () => {
    const { session, submit } = recordingSession({ ok: true } as SubmitResult)
    setLiveSession(session)
    setLiveCameraController(offMapCamera)
    useLiveStore.getState().setProjection({} as WirePlayerView, index())
    useLiveStore.getState().setLegal([firstPlanet], 1, 'p1')

    beginSetupPlanetDrag('halcyon')
    useUiStore.getState().registerDropTarget({
      id: SETUP_FIRST_PLANET_TARGET_ID,
      kind: 'slot',
      worldAnchor: { x: 0, y: 0, z: 0 },
      accepts: (p) => p.kind === 'setupPlanet' && p.id === 'halcyon',
      onDrop: () => submitSetupFirstPlanet(),
    })
    releaseSetupPlacementDrag(10, 10)

    expect(submit).not.toHaveBeenCalled()
    expect(useLiveToastStore.getState().toasts.length).toBeGreaterThan(0)
  })

  it('a setupBase payload never reaches the planet path — a ghost refuses it', () => {
    setLiveCameraController(identityCamera())
    useLiveStore.getState().setProjection({} as WirePlayerView, setupIndexWithLayout())
    useLiveStore.getState().setLegal([placePlanetOn('NORTH', 'SOUTH')], 1, 'p1')

    beginSetupPlanetDrag('halcyon')
    const ids = registerGhostTargets('halcyon')
    const ghostTarget = useUiStore.getState().dropTargets[ids[0]!]!

    expect(ghostTarget.accepts({ kind: 'setupBase', id: 'base' })).toBe(false)
    expect(ghostTarget.accepts({ kind: 'setupPlanet', id: 'tarsonis' })).toBe(false) // another hand planet
    expect(ghostTarget.accepts({ kind: 'setupPlanet', id: 'halcyon' })).toBe(true)
  })

  it('is inert outside live mode — no candidates, no submit, no toast', () => {
    const { session, submit } = recordingSession({ ok: true } as SubmitResult)
    setLiveSession(session)
    setLiveCameraController(identityCamera())
    useConsoleStore.setState({ activeSeat: 'p1', mapLive: false })
    useLiveStore.getState().setProjection({} as WirePlayerView, setupIndexWithLayout())
    useLiveStore.getState().setLegal([placePlanetOn('NORTH', 'SOUTH')], 1, 'p1')

    beginSetupPlanetDrag('halcyon')
    expect(useSetupPlacementStore.getState().candidates).toEqual([])
    releaseSetupPlacementDrag(0, 0)

    expect(submit).not.toHaveBeenCalled()
    expect(useLiveToastStore.getState().toasts).toEqual([])
  })

  it('cancelSetupPlacementDrag abandons the gesture without sending or reporting anything', () => {
    const { session, submit } = recordingSession({ ok: true } as SubmitResult)
    setLiveSession(session)
    useLiveStore.getState().setProjection({} as WirePlayerView, setupIndexWithLayout())
    useLiveStore.getState().setLegal([placePlanetOn('NORTH', 'SOUTH')], 1, 'p1')

    beginSetupPlanetDrag('halcyon')
    cancelSetupPlacementDrag()

    expect(useSetupPlacementStore.getState().dragging).toBeNull()
    expect(submit).not.toHaveBeenCalled()
    expect(useLiveToastStore.getState().toasts).toEqual([])
  })
})

// ── Mousewheel-rotate (Iteration 7 follow-up, requested after a live playtest) ─────────────────
//
// `placePlanetOn('NORTH', X)` for two different `X`s attaches to braken from the SAME existing
// side, so — per `placeNeighbour`'s own arithmetic (only the EXISTING side picks the grid cell; the
// NEW side only picks `quarterTurns`) — both resolve to the SAME grid cell and are a genuine
// same-attachment-point group. `placePlanetOn('EAST', ...)` attaches from a different existing
// side and lands on a different cell, giving these tests one distinct-cell candidate to prove the
// wheel and `trackSetupPlacementPointer` never bleed across cells.
describe('Setup planet mousewheel-rotate (Iteration 7 follow-up)', () => {
  beforeEach(() => {
    useChooserStore.getState().close()
    useConsoleStore.setState({ activeSeat: 'p1', mapLive: true, pendingConfirm: null, open: false })
    useLiveStore.getState().clear()
    useLiveToastStore.setState({ toasts: [] })
    useSetupPlacementStore.getState().endDrag()
    useSetupPlacementStore.getState().setProvisional(null)
    for (const id of Object.keys(useUiStore.getState().dropTargets)) {
      useUiStore.getState().unregisterDropTarget(id)
    }
    setLiveCameraController(null)
    setLiveSession(null)
  })

  it('cycles hoveredIndex among candidates sharing the hovered ghost\'s grid cell, and wraps', () => {
    setLiveCameraController(identityCamera())
    useLiveStore.getState().setProjection({} as WirePlayerView, setupIndexWithLayout())
    const offered = [
      placePlanetOn('NORTH', 'SOUTH'),
      placePlanetOn('NORTH', 'EAST'),
      placePlanetOn('NORTH', 'WEST'),
    ]
    useLiveStore.getState().setLegal(offered, 1, 'p1')

    beginSetupPlanetDrag('halcyon')
    registerGhostTargets('halcyon')
    const [g0, g1, g2] = useSetupPlacementStore.getState().candidates
    expect(g0!.grid).toEqual(g1!.grid) // all three really do share a cell
    expect(g0!.grid).toEqual(g2!.grid)

    trackSetupPlacementPointer(g0!.grid.x * GRID_SPACING, g0!.grid.z * GRID_SPACING)
    expect(useSetupPlacementStore.getState().hoveredIndex).toBe(0)

    expect(handleSetupPlacementWheel(1)).toBe(true) // consumed
    expect(useSetupPlacementStore.getState().hoveredIndex).toBe(1)
    expect(handleSetupPlacementWheel(1)).toBe(true)
    expect(useSetupPlacementStore.getState().hoveredIndex).toBe(2)
    expect(handleSetupPlacementWheel(1)).toBe(true) // wraps
    expect(useSetupPlacementStore.getState().hoveredIndex).toBe(0)
  })

  it('scrolling the other way steps the opposite direction', () => {
    // A 3-way group so forward vs. backward from the SAME starting index provably diverge — with
    // only two candidates, "the other one" is unavoidably the same regardless of direction.
    setLiveCameraController(identityCamera())
    useLiveStore.getState().setProjection({} as WirePlayerView, setupIndexWithLayout())
    useLiveStore.getState().setLegal(
      [placePlanetOn('NORTH', 'SOUTH'), placePlanetOn('NORTH', 'EAST'), placePlanetOn('NORTH', 'WEST')],
      1,
      'p1',
    )

    beginSetupPlanetDrag('halcyon')
    registerGhostTargets('halcyon')
    const g0 = useSetupPlacementStore.getState().candidates[0]!
    trackSetupPlacementPointer(g0.grid.x * GRID_SPACING, g0.grid.z * GRID_SPACING)

    handleSetupPlacementWheel(-1) // "up"
    const afterUp = useSetupPlacementStore.getState().hoveredIndex
    useSetupPlacementStore.getState().setHoveredIndex(0)
    handleSetupPlacementWheel(1) // "down"
    const afterDown = useSetupPlacementStore.getState().hoveredIndex

    expect(afterUp).not.toBe(afterDown)
    expect(afterUp).toBe(2)
    expect(afterDown).toBe(1)
  })

  it('a lone candidate (no sibling at its cell) is a no-op, but the notch is still consumed', () => {
    setLiveCameraController(identityCamera())
    useLiveStore.getState().setProjection({} as WirePlayerView, setupIndexWithLayout())
    useLiveStore.getState().setLegal([placePlanetOn('NORTH', 'SOUTH')], 1, 'p1')

    beginSetupPlanetDrag('halcyon')
    registerGhostTargets('halcyon')
    const g0 = useSetupPlacementStore.getState().candidates[0]!
    trackSetupPlacementPointer(g0.grid.x * GRID_SPACING, g0.grid.z * GRID_SPACING)
    expect(useSetupPlacementStore.getState().hoveredIndex).toBe(0)

    expect(handleSetupPlacementWheel(1)).toBe(true)
    expect(useSetupPlacementStore.getState().hoveredIndex).toBe(0) // unchanged
  })

  it('nothing hovered: the wheel is still consumed (no zoom), but there is nothing to cycle', () => {
    setLiveCameraController(identityCamera())
    useLiveStore.getState().setProjection({} as WirePlayerView, setupIndexWithLayout())
    useLiveStore.getState().setLegal([placePlanetOn('NORTH', 'SOUTH')], 1, 'p1')

    beginSetupPlanetDrag('halcyon')
    expect(useSetupPlacementStore.getState().hoveredIndex).toBeNull()

    expect(handleSetupPlacementWheel(1)).toBe(true)
    expect(useSetupPlacementStore.getState().hoveredIndex).toBeNull()
  })

  it('the empty-map first-planet case has nothing to cycle, and the wheel is still consumed', () => {
    setLiveCameraController(identityCamera())
    useLiveStore.getState().setProjection({} as WirePlayerView, index())
    useLiveStore.getState().setLegal([firstPlanet], 1, 'p1')

    beginSetupPlanetDrag('halcyon')
    expect(useSetupPlacementStore.getState().candidates).toEqual([])
    expect(useSetupPlacementStore.getState().boardWideDrop).toBe(true)

    expect(handleSetupPlacementWheel(1)).toBe(true) // consumed — zoom must not fire either
    expect(useSetupPlacementStore.getState().hoveredIndex).toBeNull()
  })

  it('is a no-op (returns false) when no setupPlanet drag is running — zoom proceeds normally', () => {
    expect(handleSetupPlacementWheel(1)).toBe(false)
  })

  it('is a no-op for a setupBase drag — only a planet drag repurposes the wheel', () => {
    useSetupPlacementStore.getState().beginDrag({ kind: 'setupBase', id: 'base' }, [], false)
    expect(handleSetupPlacementWheel(1)).toBe(false)
  })

  it('is unreachable outside live mode, mirroring every other Setup gesture entry point', () => {
    useConsoleStore.setState({ activeSeat: 'p1', mapLive: false })
    useSetupPlacementStore.getState().beginDrag(
      { kind: 'setupPlanet', id: 'halcyon' },
      [
        {
          key: 'a',
          grid: { x: 0, z: 0 },
          quarterTurns: 0,
          rotationY: 0,
          commandIndex: 0,
        },
      ],
      false,
    )
    useSetupPlacementStore.getState().setHoveredIndex(0)
    expect(handleSetupPlacementWheel(1)).toBe(false)
    expect(useSetupPlacementStore.getState().hoveredIndex).toBe(0) // untouched
  })

  it('trackSetupPlacementPointer keeps a wheel-selected sibling across a small pointer move within the same cell', () => {
    setLiveCameraController(identityCamera())
    useLiveStore.getState().setProjection({} as WirePlayerView, setupIndexWithLayout())
    useLiveStore.getState().setLegal(
      [placePlanetOn('NORTH', 'SOUTH'), placePlanetOn('NORTH', 'EAST')],
      1,
      'p1',
    )

    beginSetupPlanetDrag('halcyon')
    registerGhostTargets('halcyon')
    const g0 = useSetupPlacementStore.getState().candidates[0]!
    trackSetupPlacementPointer(g0.grid.x * GRID_SPACING, g0.grid.z * GRID_SPACING)
    expect(useSetupPlacementStore.getState().hoveredIndex).toBe(0)

    handleSetupPlacementWheel(1)
    expect(useSetupPlacementStore.getState().hoveredIndex).toBe(1) // wheel-selected sibling

    // A pointermove that still resolves to the SAME (tied) target must not snap the selection
    // back to index 0 — both registered ghosts sit at the identical world cell, so the search
    // returns the same one regardless of exact cursor position within the snap radius.
    trackSetupPlacementPointer(
      g0.grid.x * GRID_SPACING + 0.1,
      g0.grid.z * GRID_SPACING + 0.1,
    )
    expect(useSetupPlacementStore.getState().hoveredIndex).toBe(1)
  })

  it('trackSetupPlacementPointer DOES reset the selection when the pointer moves to a different cell', () => {
    setLiveCameraController(identityCamera())
    useLiveStore.getState().setProjection({} as WirePlayerView, setupIndexWithLayout())
    useLiveStore.getState().setLegal(
      [placePlanetOn('NORTH', 'SOUTH'), placePlanetOn('NORTH', 'EAST'), placePlanetOn('EAST', 'WEST')],
      1,
      'p1',
    )

    beginSetupPlanetDrag('halcyon')
    registerGhostTargets('halcyon')
    const [g0, , g2] = useSetupPlacementStore.getState().candidates
    expect(g0!.grid).not.toEqual(g2!.grid) // g2 is the distinct-cell candidate

    trackSetupPlacementPointer(g0!.grid.x * GRID_SPACING, g0!.grid.z * GRID_SPACING)
    handleSetupPlacementWheel(1)
    expect(useSetupPlacementStore.getState().hoveredIndex).toBe(1)

    trackSetupPlacementPointer(g2!.grid.x * GRID_SPACING, g2!.grid.z * GRID_SPACING)
    expect(useSetupPlacementStore.getState().hoveredIndex).toBe(2) // reset to the new cell
  })

  it('a drop submits the WHEEL-selected candidate, verbatim, even though the search always resolves the tied cell to candidate 0', async () => {
    const { session, submit } = recordingSession({ ok: true } as SubmitResult)
    setLiveSession(session)
    setLiveCameraController(identityCamera())
    useLiveStore.getState().setProjection({} as WirePlayerView, setupIndexWithLayout())
    const offered = [placePlanetOn('NORTH', 'SOUTH'), placePlanetOn('NORTH', 'EAST')]
    useLiveStore.getState().setLegal(offered, 1, 'p1')

    beginSetupPlanetDrag('halcyon')
    registerGhostTargets('halcyon')
    const g0 = useSetupPlacementStore.getState().candidates[0]!
    trackSetupPlacementPointer(g0.grid.x * GRID_SPACING, g0.grid.z * GRID_SPACING)
    handleSetupPlacementWheel(1) // select the sibling (candidate 1)
    expect(useSetupPlacementStore.getState().hoveredIndex).toBe(1)

    // Release at the SAME world cell — resolveSceneDropTarget's tie-break would, on its own,
    // resolve to whichever ghost registered first (candidate 0). The submit must still be
    // candidate 1's command: the one the wheel selected.
    releaseSetupPlacementDrag(g0.grid.x * GRID_SPACING, g0.grid.z * GRID_SPACING)
    await Promise.resolve()
    await Promise.resolve()

    expect(submit).toHaveBeenCalledTimes(1)
    expect(submit.mock.calls[0]![0]).toBe(offered[1])
  })
})

describe('Setup base drag (Iteration 7, doc 03 §6) — additive to the shipped click path', () => {
  const placeBase = (areaIndex: number) =>
    cmd({ '@type': 'PlaceBase', player: 'p1', planet: 'tarsonis', areaIndex })

  beforeEach(() => {
    useChooserStore.getState().close()
    useConsoleStore.setState({ activeSeat: 'p1', mapLive: true, pendingConfirm: null, open: false })
    useLiveStore.getState().clear()
    useLiveToastStore.setState({ toasts: [] })
    useSetupPlacementStore.getState().endDrag()
    setLiveSession(null)
  })

  it('accepts only areas the cached legal set offers a PlaceBase for', () => {
    useLiveStore.getState().setProjection({} as WirePlayerView, index())
    useLiveStore.getState().setLegal([placeBase(1)], 1, 'p1')

    expect(liveAcceptsSetupBaseDrop('tarsonis', 1)).toBe(true)
    expect(liveAcceptsSetupBaseDrop('tarsonis', 0)).toBe(false)
    expect(liveAcceptsSetupBaseDrop('braken', 1)).toBe(false)
  })

  it('rejects outside live mode and with an empty cache', () => {
    expect(liveAcceptsSetupBaseDrop('tarsonis', 1)).toBe(false)
    useConsoleStore.setState({ activeSeat: 'p1', mapLive: false })
    useLiveStore.getState().setProjection({} as WirePlayerView, index())
    useLiveStore.getState().setLegal([placeBase(1)], 1, 'p1')
    expect(liveAcceptsSetupBaseDrop('tarsonis', 1)).toBe(false)
  })

  it('submits the matching PlaceBase verbatim and NEVER offers Decline on the drag path (R6)', async () => {
    const { session, submit } = recordingSession({ ok: true } as SubmitResult)
    setLiveSession(session)
    useLiveStore.getState().setProjection({} as WirePlayerView, index())
    const offered = placeBase(1)
    useLiveStore
      .getState()
      .setLegal([offered, cmd({ '@type': 'DeclineBasePlacement', player: 'p1' })], 1, 'p1')

    submitSetupBaseDrop('tarsonis', 1)
    await Promise.resolve()

    expect(submit).toHaveBeenCalledTimes(1)
    expect(submit.mock.calls[0]![0]).toBe(offered)
    // Decline stays where it already lives — the Commands bar. Exactly one Decline surface.
    expect(useChooserStore.getState().request).toBeNull()
  })

  it('is a no-op when no PlaceBase names that area', () => {
    useLiveStore.getState().setProjection({} as WirePlayerView, index())
    useLiveStore.getState().setLegal([], 1, 'p1')
    submitSetupBaseDrop('tarsonis', 1)
    expect(useChooserStore.getState().request).toBeNull()
  })

  it('the pre-existing area CLICK path is unchanged — it still offers PlaceBase + Decline together', () => {
    useLiveStore.getState().setProjection({} as WirePlayerView, index())
    useLiveStore
      .getState()
      .setLegal([placeBase(1), cmd({ '@type': 'DeclineBasePlacement', player: 'p1' })], 1, 'p1')

    expect(handleSetupAreaClick('tarsonis', 1)).toBe(true)
    expect(useChooserStore.getState().request?.candidates).toHaveLength(2)
  })
})

// ── submitStartingForces (Iteration 7, Stream C, doc 05 §5/§7) ───────────────────────────────

describe('submitStartingForces — the gesture-owned starting-forces Confirm submit', () => {
  const psf = (unitAreaIndexes: number[], transportRoute: number) =>
    cmd({ '@type': 'PlaceStartingForces', player: 'p1', unitAreaIndexes, transportRoute })

  beforeEach(() => {
    useConsoleStore.setState({ activeSeat: 'p1', mapLive: true, pendingConfirm: null, open: false })
    useLiveStore.getState().clear()
    useLiveToastStore.setState({ toasts: [] })
    useStartingForcesStore.getState().clear()
    setLiveSession(null)
  })

  it('submits verbatim (never the draft) exactly once, and does NOT open the console confirm', async () => {
    const offered = psf([0, 1, 2], 7)
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setLegal([offered], 1, 'p1')
    useStartingForcesStore.getState().seed(offered as never)

    submitStartingForces()
    await Promise.resolve()
    await Promise.resolve() // the async IIFE inside submitStartingForces

    expect(submit).toHaveBeenCalledTimes(1)
    expect(submit.mock.calls[0]![0]).toBe(offered) // same object identity as the offered candidate
    expect(useConsoleStore.getState().pendingConfirm).toBeNull()
    expect(useConsoleStore.getState().open).toBe(false)
  })

  it('clears startingForcesStore on a successful submit', async () => {
    const offered = psf([0, 1, 2], 7)
    const { session } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setLegal([offered], 1, 'p1')
    useStartingForcesStore.getState().seed(offered as never)
    useStartingForcesStore.getState().assign(0, 0)

    submitStartingForces()
    await Promise.resolve()
    await Promise.resolve()

    expect(useStartingForcesStore.getState().draft).toBeNull()
    expect(useStartingForcesStore.getState().placed.size).toBe(0)
  })

  it('a rejection leaves startingForcesStore untouched (doc 05 §6 — the player keeps their work)', async () => {
    const offered = psf([0, 1, 2], 7)
    const rejection = { '@kind': 'AreaUnitLimitExceeded', rule: 'GAL-BG-160' } as unknown as Rejection
    const { session } = recordingSession({ ok: false, rejection } as unknown as SubmitResult)
    setLiveSession(session)
    useLiveStore.getState().setLegal([offered], 1, 'p1')
    useStartingForcesStore.getState().seed(offered as never)
    useStartingForcesStore.getState().assign(0, 0)

    submitStartingForces()
    await Promise.resolve()
    await Promise.resolve()

    expect(useStartingForcesStore.getState().draft).not.toBeNull()
    expect(useStartingForcesStore.getState().placed.size).toBe(1)
    expect(useLiveToastStore.getState().toasts.length).toBeGreaterThan(0)
  })

  it('is a no-op when the draft does not match exactly one legal candidate (belt-and-braces — the row is disabled)', async () => {
    const legalCandidate = psf([0, 1, 2], 7)
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setLegal([legalCandidate], 1, 'p1')
    // Seed from a DIFFERENT candidate than what's currently legal (simulating a partial/mismatched
    // draft) — matchStartingForces finds nothing.
    useStartingForcesStore.getState().seed(psf([1, 0, 2], 7) as never)

    submitStartingForces()
    await Promise.resolve()

    expect(submit).not.toHaveBeenCalled()
  })

  it('is a no-op when there is no draft at all', async () => {
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setLegal([psf([0, 1, 2], 7)], 1, 'p1')

    submitStartingForces()
    await Promise.resolve()

    expect(submit).not.toHaveBeenCalled()
  })
})

// ── Iteration 7, Stream B: the z-axis route — two placements, one command (doc 04, B.7) ────────
//
// Doc 04 §6's four required assertions, run end to end through the real machinery (a real camera,
// real registered `uiStore` drop targets, the real `resolveSceneDropTarget` search) exactly like
// the planet-drag suite above: a two-drop sequence submits exactly one command, verbatim; a single
// drop submits nothing; the half-placed state clears on a setup-step change; and clearing
// mid-gesture (Escape / re-clicking the tile) returns to the major-end highlight set.

/** `PlaceZAxisRoute`, in ENGINE ids (the wire's own frame) — see `setupZAxis.test.ts`'s identical
 *  helper for why tarsonis/braken/vyctor_v (-> vyctorv on the ui side). */
const pzr = (majorPlanet: string, majorSide: string, minorPlanet: string, minorSide: string) =>
  cmd({
    '@type': 'PlaceZAxisRoute',
    player: 'p1',
    majorEnd: { planet: majorPlanet, side: majorSide },
    minorEnd: { planet: minorPlanet, side: minorSide },
  })

/** Register one `DropTarget` per CURRENT `zAxisEndpoints` entry, at a distinct world position (so
 *  an `identityCamera()` release at `(i * 10, 0)` lands unambiguously on the i-th one), with
 *  `onDrop` wired exactly as `SetupPlacementLayer.tsx` wires it: `resolveSetupZAxisDrop(endpoint)`,
 *  closed over that ONE endpoint. */
function registerZAxisTargets(): string[] {
  // Clear whatever a PRIOR call registered first — `SetupPlacementLayer.tsx` re-renders its
  // targets from the CURRENT `zAxisEndpoints` on every drag, so a stale major-endpoint target
  // must not still answer the second drag's minor-endpoint search.
  for (const id of Object.keys(useUiStore.getState().dropTargets)) {
    useUiStore.getState().unregisterDropTarget(id)
  }
  const ids: string[] = []
  useSetupPlacementStore.getState().zAxisEndpoints.forEach((e, i) => {
    const id = zAxisSnapId(e.uiPlanetId, e.direction)
    ids.push(id)
    useUiStore.getState().registerDropTarget({
      id,
      kind: 'slot',
      worldAnchor: { x: i * 10, y: 0, z: 0 },
      accepts: (p) => p.kind === 'setupZAxis',
      onDrop: () => resolveSetupZAxisDrop(e),
    })
  })
  return ids
}

describe('Setup z-axis placement — begin/track/release (Iteration 7, doc 04)', () => {
  beforeEach(() => {
    useChooserStore.getState().close()
    useConsoleStore.setState({ activeSeat: 'p1', mapLive: true, pendingConfirm: null, open: false })
    useLiveStore.getState().clear()
    useLiveToastStore.setState({ toasts: [] })
    useSetupPlacementStore.getState().endDrag()
    useSetupPlacementStore.getState().setZAxisMajorEnd(null)
    for (const id of Object.keys(useUiStore.getState().dropTargets)) {
      useUiStore.getState().unregisterDropTarget(id)
    }
    setLiveCameraController(identityCamera())
    setLiveSession(null)
  })

  it('lights up every distinct MAJOR endpoint the moment the drag starts', () => {
    useLiveStore.getState().setProjection({} as WirePlayerView, index())
    useLiveStore.getState().setLegal(
      [pzr('tarsonis', 'SOUTH', 'vyctor_v', 'EAST'), pzr('tarsonis', 'SOUTH', 'braken', 'WEST')],
      1,
      'p1',
    )

    beginSetupZAxisDrag()

    const { dragging, zAxisEndpoints, zAxisMajorEnd } = useSetupPlacementStore.getState()
    expect(dragging).toEqual({ kind: 'setupZAxis', id: 'zaxis' })
    expect(zAxisEndpoints).toEqual([{ uiPlanetId: 'tarsonis', direction: 'D' }]) // deduped
    expect(zAxisMajorEnd).toBeNull()
  })

  it('the FIRST drop records the major end locally, sends nothing, and clears the drag', async () => {
    const { submit } = recordingSession({ ok: true } as SubmitResult)
    useLiveStore.getState().setProjection({} as WirePlayerView, index())
    useLiveStore.getState().setLegal(
      [pzr('tarsonis', 'SOUTH', 'vyctor_v', 'EAST'), pzr('tarsonis', 'SOUTH', 'braken', 'WEST')],
      1,
      'p1',
    )

    beginSetupZAxisDrag()
    registerZAxisTargets()
    releaseSetupZAxisDrag(0, 0) // the (only) major endpoint's world anchor
    await Promise.resolve()

    expect(submit).not.toHaveBeenCalled()
    expect(useSetupPlacementStore.getState().zAxisMajorEnd).toEqual({
      uiPlanetId: 'tarsonis',
      direction: 'D',
    })
    // The drag itself is over — a NEW drag must be started for the second drop.
    expect(useSetupPlacementStore.getState().dragging).toBeNull()
  })

  it('a fresh drag after the major end is chosen highlights MINOR endpoints, never the major one again', () => {
    useLiveStore.getState().setProjection({} as WirePlayerView, index())
    useLiveStore.getState().setLegal(
      [pzr('tarsonis', 'SOUTH', 'vyctor_v', 'EAST'), pzr('tarsonis', 'SOUTH', 'braken', 'WEST')],
      1,
      'p1',
    )
    beginSetupZAxisDrag()
    registerZAxisTargets()
    releaseSetupZAxisDrag(0, 0)

    beginSetupZAxisDrag() // the second drag
    expect(useSetupPlacementStore.getState().zAxisEndpoints).toEqual([
      { uiPlanetId: 'vyctorv', direction: 'R' },
      { uiPlanetId: 'braken', direction: 'L' },
    ])
  })

  it('the SECOND drop resolves to exactly one candidate and submits it verbatim', async () => {
    const { session, submit } = recordingSession({ ok: true } as SubmitResult)
    setLiveSession(session)
    useLiveStore.getState().setProjection({} as WirePlayerView, index())
    const offered = pzr('tarsonis', 'SOUTH', 'vyctor_v', 'EAST')
    const decoy = pzr('tarsonis', 'SOUTH', 'braken', 'WEST')
    useLiveStore.getState().setLegal([offered, decoy], 1, 'p1')

    beginSetupZAxisDrag()
    registerZAxisTargets()
    releaseSetupZAxisDrag(0, 0) // major: tarsonis/D

    beginSetupZAxisDrag()
    registerZAxisTargets()
    // The two minor endpoints land at x=0 (vyctorv) and x=10 (braken) — release on the first.
    releaseSetupZAxisDrag(0, 0)
    await Promise.resolve()
    await Promise.resolve()

    expect(submit).toHaveBeenCalledTimes(1)
    expect(submit.mock.calls[0]![0]).toBe(offered) // VERBATIM
    // Cleared once the submit RESOLVES (decision D6's lifecycle rule, mirrored).
    expect(useSetupPlacementStore.getState().zAxisMajorEnd).toBeNull()
  })

  it('a single drop (major only) submits nothing — the doc 04 §6 baseline', () => {
    const { submit } = recordingSession({ ok: true } as SubmitResult)
    useLiveStore.getState().setProjection({} as WirePlayerView, index())
    useLiveStore.getState().setLegal([pzr('tarsonis', 'SOUTH', 'vyctor_v', 'EAST')], 1, 'p1')

    beginSetupZAxisDrag()
    registerZAxisTargets()
    releaseSetupZAxisDrag(0, 0)

    expect(submit).not.toHaveBeenCalled()
  })

  it('more than one surviving candidate opens the shared chooser rather than picking arbitrarily', async () => {
    const { session, submit } = recordingSession({ ok: true } as SubmitResult)
    setLiveSession(session)
    useLiveStore.getState().setProjection({} as WirePlayerView, index())
    // Two structurally-identical candidates for the same (major, minor) pair — "shouldn't happen"
    // server-side (doc 04 §3) but the client must not pick arbitrarily if it ever does.
    const dupA = pzr('tarsonis', 'SOUTH', 'vyctor_v', 'EAST')
    const dupB = pzr('tarsonis', 'SOUTH', 'vyctor_v', 'EAST')
    useLiveStore.getState().setLegal([dupA, dupB], 1, 'p1')

    beginSetupZAxisDrag()
    registerZAxisTargets()
    releaseSetupZAxisDrag(0, 0) // major

    beginSetupZAxisDrag()
    registerZAxisTargets()
    releaseSetupZAxisDrag(0, 0) // minor -> 2 candidates

    expect(submit).not.toHaveBeenCalled()
    expect(useChooserStore.getState().request?.candidates).toHaveLength(2)
    // The half-placed state is retired the moment the chooser takes over.
    expect(useSetupPlacementStore.getState().zAxisMajorEnd).toBeNull()
  })

  it('zero candidates: sends nothing and reports an honest miss, never a silent snap-back', () => {
    const { submit } = recordingSession({ ok: true } as SubmitResult)
    useLiveStore.getState().setProjection({} as WirePlayerView, index())
    useLiveStore.getState().setLegal([], 1, 'p1') // not my turn / GAL-BG-120

    beginSetupZAxisDrag()
    expect(useSetupPlacementStore.getState().zAxisEndpoints).toEqual([])
    releaseSetupZAxisDrag(0, 0)

    expect(submit).not.toHaveBeenCalled()
    expect(useLiveToastStore.getState().toasts.length).toBeGreaterThan(0)
  })

  it('a release far from every endpoint misses — the highlight can never promise what the drop refuses', () => {
    const { submit } = recordingSession({ ok: true } as SubmitResult)
    useLiveStore.getState().setProjection({} as WirePlayerView, index())
    useLiveStore.getState().setLegal([pzr('tarsonis', 'SOUTH', 'vyctor_v', 'EAST')], 1, 'p1')

    beginSetupZAxisDrag()
    registerZAxisTargets()
    releaseSetupZAxisDrag(9999, 9999)

    expect(submit).not.toHaveBeenCalled()
    expect(useLiveToastStore.getState().toasts.length).toBeGreaterThan(0)
  })

  it('hoveredIndex is resolved by the SAME search the drop uses', () => {
    useLiveStore.getState().setProjection({} as WirePlayerView, index())
    useLiveStore.getState().setLegal(
      [pzr('tarsonis', 'SOUTH', 'vyctor_v', 'EAST'), pzr('braken', 'NORTH', 'halcyon', 'SOUTH')],
      1,
      'p1',
    )

    beginSetupZAxisDrag()
    registerZAxisTargets()

    trackSetupZAxisPointer(10, 0) // the second endpoint's world anchor
    expect(useSetupPlacementStore.getState().hoveredIndex).toBe(1)

    trackSetupZAxisPointer(9999, 9999)
    expect(useSetupPlacementStore.getState().hoveredIndex).toBeNull()
  })

  it('Escape / re-clicking the tile (cancelSetupZAxisChoice) clears the half-placed state and returns to the major-end highlight', () => {
    useLiveStore.getState().setProjection({} as WirePlayerView, index())
    useLiveStore.getState().setLegal(
      [pzr('tarsonis', 'SOUTH', 'vyctor_v', 'EAST'), pzr('tarsonis', 'SOUTH', 'braken', 'WEST')],
      1,
      'p1',
    )
    beginSetupZAxisDrag()
    registerZAxisTargets()
    releaseSetupZAxisDrag(0, 0) // major chosen
    expect(useSetupPlacementStore.getState().zAxisMajorEnd).not.toBeNull()

    cancelSetupZAxisChoice()
    expect(useSetupPlacementStore.getState().zAxisMajorEnd).toBeNull()

    // The NEXT drag highlights major endpoints again — "returns to step 2" (doc 04 §2 step 5).
    beginSetupZAxisDrag()
    expect(useSetupPlacementStore.getState().zAxisEndpoints).toEqual([
      { uiPlanetId: 'tarsonis', direction: 'D' },
    ])
  })

  it('cancelSetupZAxisChoice is a no-op when nothing is chosen yet', () => {
    cancelSetupZAxisChoice()
    expect(useSetupPlacementStore.getState().zAxisMajorEnd).toBeNull()
  })

  it('noteSetupStep clears a stale major end on a setup-step change, and leaves it alone otherwise', () => {
    useSetupPlacementStore.getState().setZAxisMajorEnd({ uiPlanetId: 'tarsonis', direction: 'D' })

    // Seed the "last observed step" — mirrors the very first render's own observation, which can
    // never itself look like a change.
    noteSetupStep('PLACE_Z_AXIS_ROUTES')
    expect(useSetupPlacementStore.getState().zAxisMajorEnd).not.toBeNull()

    // Same step again: no-op.
    noteSetupStep('PLACE_Z_AXIS_ROUTES')
    expect(useSetupPlacementStore.getState().zAxisMajorEnd).not.toBeNull()

    // The step actually moved on (the happy path, or GAL-BG-120's "route returned to the box"):
    // the half-placed state is now stale and must clear.
    noteSetupStep('PLACE_STARTING_FORCES')
    expect(useSetupPlacementStore.getState().zAxisMajorEnd).toBeNull()
  })

  it('noteSetupStep does nothing when no major end is chosen', () => {
    useSetupPlacementStore.getState().setZAxisMajorEnd(null)
    noteSetupStep('PLACE_Z_AXIS_ROUTES')
    noteSetupStep('PLACE_STARTING_FORCES')
    expect(useSetupPlacementStore.getState().zAxisMajorEnd).toBeNull()
  })

  it('cancelSetupZAxisDrag abandons the gesture without sending or reporting anything, and leaves a chosen major end alone', () => {
    const { submit } = recordingSession({ ok: true } as SubmitResult)
    useLiveStore.getState().setProjection({} as WirePlayerView, index())
    useLiveStore.getState().setLegal([pzr('tarsonis', 'SOUTH', 'vyctor_v', 'EAST')], 1, 'p1')

    beginSetupZAxisDrag()
    registerZAxisTargets()
    releaseSetupZAxisDrag(0, 0) // major chosen

    beginSetupZAxisDrag() // second drag starts...
    cancelSetupZAxisDrag() // ...but is abandoned (e.g. the staging area unmounted mid-drag)

    expect(useSetupPlacementStore.getState().dragging).toBeNull()
    expect(submit).not.toHaveBeenCalled()
    expect(useLiveToastStore.getState().toasts).toEqual([])
    // The CHOICE survives a cancelled drag — only the drag itself is abandoned.
    expect(useSetupPlacementStore.getState().zAxisMajorEnd).not.toBeNull()
  })

  it('is inert outside live mode — no endpoints, no submit, no toast', () => {
    const { submit } = recordingSession({ ok: true } as SubmitResult)
    useConsoleStore.setState({ activeSeat: 'p1', mapLive: false })
    useLiveStore.getState().setProjection({} as WirePlayerView, index())
    useLiveStore.getState().setLegal([pzr('tarsonis', 'SOUTH', 'vyctor_v', 'EAST')], 1, 'p1')

    beginSetupZAxisDrag()
    expect(useSetupPlacementStore.getState().zAxisEndpoints).toEqual([])
    releaseSetupZAxisDrag(0, 0)

    expect(submit).not.toHaveBeenCalled()
    expect(useLiveToastStore.getState().toasts).toEqual([])
  })

  it('a setupPlanet payload never reaches the z-axis endpoint targets', () => {
    useLiveStore.getState().setProjection({} as WirePlayerView, index())
    useLiveStore.getState().setLegal([pzr('tarsonis', 'SOUTH', 'vyctor_v', 'EAST')], 1, 'p1')

    beginSetupZAxisDrag()
    const ids = registerZAxisTargets()
    const target = useUiStore.getState().dropTargets[ids[0]!]!

    expect(target.accepts({ kind: 'setupPlanet', id: 'tarsonis' })).toBe(false)
    expect(target.accepts({ kind: 'setupBase', id: 'base' })).toBe(false)
    expect(target.accepts({ kind: 'setupZAxis', id: 'zaxis' })).toBe(true)
  })
})

// ── Setup starting-forces unit/transport DOM→scene drops (Iteration 7, Stream C, doc 05 §4) ────
//
// [Closing pass — iteration7 integration audit] The audit found this section (the wrapper
// functions `hud/setup/SetupStaging.tsx`'s `onUp` calls directly) shipped with zero tests, even
// though the pure matchers it delegates to (`areaAcceptsRosterUnit`/`routeAcceptsTransport`/
// `basePlanetUiId`, `setupForces.test.ts`) and the store it mutates
// (`state/startingForcesStore.test.ts`) are both already fully covered. What's untested is the
// GLUE: the live-mode gate, the base-planet gate, `currentUnitPartial`'s exclude-self behaviour,
// and that `commitSetup*Drop`/`unassignSetup*` call through to the store correctly. The auditor
// exercised all of this in throwaway scratch tests and found it correct; this is that coverage,
// written properly.

describe('liveAcceptsSetupUnitDrop / commitSetupUnitDrop / unassignSetupUnit (doc 05 §4)', () => {
  const psf = (unitAreaIndexes: number[], transportRoute: number) =>
    cmd({ '@type': 'PlaceStartingForces', player: 'p1', unitAreaIndexes, transportRoute })

  /** A wire view with the viewer's own base on `tarsonis` — the shape `basePlanetUiId` reads. */
  function wireViewWithOwnBase(planet: string): WirePlayerView {
    return {
      player: 'p1',
      state: {
        bases: [{ value: { id: { owner: 'p1', index: 0 }, planet, areaIndex: 0 } }],
      },
    } as unknown as WirePlayerView
  }

  beforeEach(() => {
    useConsoleStore.setState({ activeSeat: 'p1', mapLive: true })
    useLiveStore.getState().clear()
    useStartingForcesStore.getState().clear()
  })

  it('base-planet gate: refuses a drop on a planet that is not the viewer\'s own base, even when the area/index would otherwise match', () => {
    const legal = [psf([0, 1, 2], 10)]
    useLiveStore.getState().setProjection(wireViewWithOwnBase('tarsonis'), index())
    useLiveStore.getState().setLegal(legal, 1, 'p1')
    useStartingForcesStore.getState().seed(legal[0] as never)

    expect(liveAcceptsSetupUnitDrop(0, 'tarsonis', 0)).toBe(true)
    // Same roster index/area, but named on a DIFFERENT planet — `PlaceStartingForces` carries no
    // planet at all, so nothing else would catch this (doc 05 §2's own note).
    expect(liveAcceptsSetupUnitDrop(0, 'braken', 0)).toBe(false)
  })

  it('partial-consistency narrowing: delegates through currentUnitPartial as roster indexes get placed', () => {
    const legal = [psf([0, 1, 2], 10), psf([0, 2, 1], 10)]
    useLiveStore.getState().setProjection(wireViewWithOwnBase('tarsonis'), index())
    useLiveStore.getState().setLegal(legal, 1, 'p1')
    useStartingForcesStore.getState().seed(legal[0] as never)
    // Roster index 1 placed at area 2 — only the second candidate agrees for index 2.
    useStartingForcesStore.getState().assign(1, 2)

    expect(liveAcceptsSetupUnitDrop(2, 'tarsonis', 1)).toBe(true)
    expect(liveAcceptsSetupUnitDrop(2, 'tarsonis', 0)).toBe(false)
  })

  it('excludes the dragged roster index itself from the partial check (re-dragging an already-placed unit)', () => {
    const legal = [psf([0, 1, 2], 10)]
    useLiveStore.getState().setProjection(wireViewWithOwnBase('tarsonis'), index())
    useLiveStore.getState().setLegal(legal, 1, 'p1')
    useStartingForcesStore.getState().seed(legal[0] as never)
    // Roster index 0 is already placed at area 0 (stale/self) — re-dragging IT to the SAME area
    // must not be blocked by its own prior placement.
    useStartingForcesStore.getState().assign(0, 0)

    expect(liveAcceptsSetupUnitDrop(0, 'tarsonis', 0)).toBe(true)
  })

  it('mock refusal: false outside live mode on an otherwise-accepting state', () => {
    const legal = [psf([0, 1, 2], 10)]
    useLiveStore.getState().setProjection(wireViewWithOwnBase('tarsonis'), index())
    useLiveStore.getState().setLegal(legal, 1, 'p1')
    useStartingForcesStore.getState().seed(legal[0] as never)
    expect(liveAcceptsSetupUnitDrop(0, 'tarsonis', 0)).toBe(true) // sanity: live mode accepts

    useConsoleStore.setState({ mapLive: false })
    expect(liveAcceptsSetupUnitDrop(0, 'tarsonis', 0)).toBe(false)
  })

  it('false with no draft seeded yet, even on an otherwise-legal state', () => {
    useLiveStore.getState().setProjection(wireViewWithOwnBase('tarsonis'), index())
    useLiveStore.getState().setLegal([psf([0, 1, 2], 10)], 1, 'p1')
    expect(liveAcceptsSetupUnitDrop(0, 'tarsonis', 0)).toBe(false)
  })

  it('commitSetupUnitDrop assigns only when accepted, and re-checks acceptance itself (never trusts the caller)', () => {
    const legal = [psf([0, 1, 2], 10)]
    useLiveStore.getState().setProjection(wireViewWithOwnBase('tarsonis'), index())
    useLiveStore.getState().setLegal(legal, 1, 'p1')
    useStartingForcesStore.getState().seed(legal[0] as never)

    commitSetupUnitDrop(0, 'braken', 0) // wrong planet — refused
    expect(useStartingForcesStore.getState().placed.has(0)).toBe(false)

    commitSetupUnitDrop(0, 'tarsonis', 0) // accepted
    expect(useStartingForcesStore.getState().placed.has(0)).toBe(true)
  })

  it('unassignSetupUnit returns a placed index to staging, and is a harmless no-op on one never placed', () => {
    const legal = [psf([0, 1, 2], 10)]
    useLiveStore.getState().setProjection(wireViewWithOwnBase('tarsonis'), index())
    useLiveStore.getState().setLegal(legal, 1, 'p1')
    useStartingForcesStore.getState().seed(legal[0] as never)
    useStartingForcesStore.getState().assign(0, 0)

    unassignSetupUnit(1) // never placed — no-op
    expect(useStartingForcesStore.getState().placed.has(0)).toBe(true)

    unassignSetupUnit(0)
    expect(useStartingForcesStore.getState().placed.has(0)).toBe(false)
  })
})

describe('liveAcceptsSetupTransportDrop / commitSetupTransportDrop / unassignSetupTransport (doc 05 §4)', () => {
  const psf = (unitAreaIndexes: number[], transportRoute: number) =>
    cmd({ '@type': 'PlaceStartingForces', player: 'p1', unitAreaIndexes, transportRoute })

  function indexWithRoute(): ProjectionIndex {
    return index({ routeIdByUiRoute: new Map([['route-tarsonis-braken', 10]]) })
  }

  beforeEach(() => {
    useConsoleStore.setState({ activeSeat: 'p1', mapLive: true })
    useLiveStore.getState().clear()
    useStartingForcesStore.getState().clear()
  })

  it('no planet gate needed: accepts a route legal for the seeded draft — a route not connected to the base planet simply never appears as a candidate', () => {
    const legal = [psf([0, 1, 2], 10)]
    useLiveStore.getState().setProjection({} as WirePlayerView, indexWithRoute())
    useLiveStore.getState().setLegal(legal, 1, 'p1')
    useStartingForcesStore.getState().seed(legal[0] as never)

    expect(liveAcceptsSetupTransportDrop('route-tarsonis-braken')).toBe(true)
    expect(liveAcceptsSetupTransportDrop('route-unknown-unknown')).toBe(false)
  })

  it('partial-consistency narrowing: disagrees once the partial unit assignment rules out every candidate on this route', () => {
    const legal = [psf([0, 1, 2], 10)]
    useLiveStore.getState().setProjection({} as WirePlayerView, indexWithRoute())
    useLiveStore.getState().setLegal(legal, 1, 'p1')
    useStartingForcesStore.getState().seed(legal[0] as never)
    useStartingForcesStore.getState().assign(0, 2) // disagrees with the only candidate on this route

    expect(liveAcceptsSetupTransportDrop('route-tarsonis-braken')).toBe(false)
  })

  it('mock refusal: false outside live mode on an otherwise-accepting state', () => {
    const legal = [psf([0, 1, 2], 10)]
    useLiveStore.getState().setProjection({} as WirePlayerView, indexWithRoute())
    useLiveStore.getState().setLegal(legal, 1, 'p1')
    useStartingForcesStore.getState().seed(legal[0] as never)
    expect(liveAcceptsSetupTransportDrop('route-tarsonis-braken')).toBe(true) // sanity

    useConsoleStore.setState({ mapLive: false })
    expect(liveAcceptsSetupTransportDrop('route-tarsonis-braken')).toBe(false)
  })

  it('false with no draft seeded yet, even on an otherwise-legal state', () => {
    useLiveStore.getState().setProjection({} as WirePlayerView, indexWithRoute())
    useLiveStore.getState().setLegal([psf([0, 1, 2], 10)], 1, 'p1')
    expect(liveAcceptsSetupTransportDrop('route-tarsonis-braken')).toBe(false)
  })

  it('commitSetupTransportDrop resolves the wire RouteId via the index and records both halves, only when accepted', () => {
    const legal = [psf([0, 1, 2], 10)]
    useLiveStore.getState().setProjection({} as WirePlayerView, indexWithRoute())
    useLiveStore.getState().setLegal(legal, 1, 'p1')
    useStartingForcesStore.getState().seed(legal[0] as never)

    commitSetupTransportDrop('route-unknown-unknown') // not offered — refused
    expect(useStartingForcesStore.getState().transportUiRoute).toBeNull()

    commitSetupTransportDrop('route-tarsonis-braken')
    expect(useStartingForcesStore.getState().transportUiRoute).toBe('route-tarsonis-braken')
  })

  it('unassignSetupTransport clears the chosen route unconditionally, and is a harmless no-op when none is chosen', () => {
    unassignSetupTransport() // never chosen — no-op
    expect(useStartingForcesStore.getState().transportUiRoute).toBeNull()

    const legal = [psf([0, 1, 2], 10)]
    useLiveStore.getState().setProjection({} as WirePlayerView, indexWithRoute())
    useLiveStore.getState().setLegal(legal, 1, 'p1')
    useStartingForcesStore.getState().seed(legal[0] as never)
    commitSetupTransportDrop('route-tarsonis-braken')
    expect(useStartingForcesStore.getState().transportUiRoute).not.toBeNull()

    unassignSetupTransport()
    expect(useStartingForcesStore.getState().transportUiRoute).toBeNull()
  })
})

// ── Combat: the two gates + the eight submits (Iteration 9, milestone A.4, doc 01 §B/§C) ──────
// APPEND-ONLY section — own import block, own describe blocks, nothing above this line touched.

import {
  combatAcceptsResolveSkirmish,
  combatAcceptsUnitDrag,
  combatAcceptsUnitDrop,
  combatConfirmCandidate,
  combatFrontLineRowOf,
  combatReseedEpoch,
  noteCombatReseed,
  subscribeCombatReseed,
  submitCombatAssignSupport,
  submitCombatConfirm,
  submitCombatPairSkirmish,
  submitCombatPlaceCard,
  submitCombatResolveSkirmish,
  submitCombatUnassignSupport,
  submitCombatUnpairSkirmish,
  submitCombatUnplaceCard,
} from './liveGestures'
import { combatUnitId } from './projection/projectBattle'
import { useCombatStore, EMPTY_COMBAT_STATE } from '../state/combatStore'
import { cardId } from '../engine/types'

const ATTACKER_UNIT: UnitId = { owner: 'p1', type: 'terran_marine', index: 1 }
const DEFENDER_UNIT: UnitId = { owner: 'p2', type: 'zerg_zergling', index: 2 }
const SUPPORTER_UNIT: UnitId = { owner: 'p1', type: 'terran_ghost', index: 3 }
const STRANGER_UNIT: UnitId = { owner: 'p2', type: 'zerg_hydralisk', index: 4 }

const ATTACKER_ID = combatUnitId(ATTACKER_UNIT)
const DEFENDER_ID = combatUnitId(DEFENDER_UNIT)
const SUPPORTER_ID = combatUnitId(SUPPORTER_UNIT)
const STRANGER_ID = combatUnitId(STRANGER_UNIT)

/** The `ProjectionIndex` with the `battle` reverse lookup A.1 populates — the one bridge from an
 *  opaque `CombatUnit.id` back to the wire `UnitId` every battle command names (doc 01 §A.9). */
function battleIndex(): ProjectionIndex {
  return index({
    battle: {
      unitIdByCombatUnitId: new Map<string, UnitId>([
        [ATTACKER_ID, ATTACKER_UNIT],
        [DEFENDER_ID, DEFENDER_UNIT],
        [SUPPORTER_ID, SUPPORTER_UNIT],
        [STRANGER_ID, STRANGER_UNIT],
      ]),
    },
  })
}

/** A wire view whose TOP frame is a `BattleFrame`. Row 0 is a real, paired skirmish; row 1 is a
 *  second real row with a different pair, so a row-keyed answer can never pass by accident. */
function battleWire(rows: { attackerUnit: UnitId | null; defenderUnit: UnitId | null }[] = [
  { attackerUnit: ATTACKER_UNIT, defenderUnit: DEFENDER_UNIT },
]): WirePlayerView {
  const frame = {
    '@kind': 'BattleFrame',
    step: 'ESTABLISH_SKIRMISHES',
    awaiting: null,
    order: { owner: 'p1', type: 'MOBILIZE', special: false, index: 0 },
    planet: 'tarsonis',
    areaIndex: 0,
    attacker: 'p1',
    defender: 'p2',
    skirmishes: rows.map((r) => ({ ...r, supportingUnits: [], splashTriggeredBy: [] })),
    pending: null,
    battleWideDetector: [],
    triggeredSplash: [],
    battleWideBonus: [],
    mustPlayCardsFirstFaceUp: null,
    pendingAdaptiveDraw: null,
  }
  return { player: 'p1', state: { flow: { stack: [frame] }, routes: [] } } as unknown as WirePlayerView
}

const pairSkirmish = cmd({
  '@type': 'PairSkirmish',
  player: 'p1',
  order: 'o1',
  attackerUnit: ATTACKER_UNIT,
  defenderUnit: DEFENDER_UNIT,
})
const unpairSkirmish = cmd({ '@type': 'UnpairSkirmish', player: 'p1', order: 'o1', skirmishIndex: 0 })
const assignSupport = cmd({
  '@type': 'AssignSupport',
  player: 'p1',
  order: 'o1',
  supportingUnit: SUPPORTER_UNIT,
  skirmishIndex: 1,
})
const unassignSupport = cmd({
  '@type': 'UnassignSupport',
  player: 'p1',
  order: 'o1',
  supportingUnit: SUPPORTER_UNIT,
})
const confirmArrangement = cmd({ '@type': 'ConfirmArrangement', player: 'p1', order: 'o1' })
const placeStandard = cmd({
  '@type': 'PlaceStandardCard',
  player: 'p1',
  order: 'o1',
  skirmishIndex: 1,
  card: 42,
})
const unplaceCard = cmd({
  '@type': 'UnplaceCombatCard',
  player: 'p1',
  order: 'o1',
  skirmishIndex: 1,
  slot: 'REINFORCEMENT',
})
const resolveSkirmish = cmd({ '@type': 'ResolveSkirmish', player: 'p1', order: 'o1', skirmishIndex: 1 })

const ALL_BATTLE_LEGAL = [
  pairSkirmish,
  unpairSkirmish,
  assignSupport,
  unassignSupport,
  confirmArrangement,
  placeStandard,
  unplaceCard,
  resolveSkirmish,
]

/** Live mode + a battle projection + a legal set. */
function seedBattle(legal: Command[] = ALL_BATTLE_LEGAL, wire: WirePlayerView = battleWire()): void {
  useConsoleStore.setState({ activeSeat: 'p1', mapLive: true, notices: [] })
  useLiveStore.getState().setProjection(wire, battleIndex())
  useLiveStore.getState().setLegal(legal, 1, 'p1')
}

function resetCombatGestureState(): void {
  useConsoleStore.setState({ activeSeat: null, mapLive: true, notices: [] })
  useLiveStore.getState().clear()
  useLiveToastStore.setState({ toasts: [] })
  useChooserStore.getState().close()
  useCombatStore.setState(EMPTY_COMBAT_STATE)
  setLiveSession(null)
}

const frontline = (row: number) => ({ row, kind: 'frontline' })
const support = (row: number) => ({ row, kind: 'support' })

describe('combatAcceptsUnitDrop — SYNCHRONOUS by contract (A.4 acceptance, hookup guide §3.4)', () => {
  beforeEach(resetCombatGestureState)

  it('is a plain Function, not an AsyncFunction — it can never return a promise', () => {
    expect(combatAcceptsUnitDrop.constructor.name).toBe('Function')
    expect(combatAcceptsUnitDrop.constructor.name).not.toBe('AsyncFunction')
  })

  it('its own source contains no `await` and no `async`', () => {
    const source = combatAcceptsUnitDrop.toString()
    expect(source).not.toMatch(/\bawait\b/)
    expect(source).not.toMatch(/\basync\b/)
  })

  it('returns a boolean synchronously — never a thenable', () => {
    seedBattle()
    const answer: unknown = combatAcceptsUnitDrop(ATTACKER_ID, frontline(0))
    expect(typeof answer).toBe('boolean')
    expect(answer).not.toHaveProperty('then')
  })

  it('is callable from a hot path: 5000 calls, no session touched, no microtask queued', () => {
    seedBattle()
    setLiveSession(explodingSession as never) // any session access throws
    let trues = 0
    for (let i = 0; i < 5000; i++) {
      if (combatAcceptsUnitDrop(ATTACKER_ID, frontline(i % 4))) trues++
    }
    expect(trues).toBe(5000)
  })
})

describe('combatAcceptsUnitDrop — the legal-backed drop gate (doc 01 §C.3)', () => {
  beforeEach(resetCombatGestureState)

  it('a support slot accepts only the (unit, row) pair a legal AssignSupport actually names', () => {
    seedBattle()
    expect(combatAcceptsUnitDrop(SUPPORTER_ID, support(1))).toBe(true)
    expect(combatAcceptsUnitDrop(SUPPORTER_ID, support(0))).toBe(false) // wrong row
    expect(combatAcceptsUnitDrop(ATTACKER_ID, support(1))).toBe(false) // wrong unit
  })

  it('a front-line slot is ROW-INDEPENDENT — PairSkirmish carries no skirmishIndex (doc 01 §A.4)', () => {
    seedBattle()
    // Every padded presentational row answers the same way, because the question the wire can
    // answer is "may this unit be paired at all", not "into row N".
    expect(combatAcceptsUnitDrop(ATTACKER_ID, frontline(0))).toBe(true)
    expect(combatAcceptsUnitDrop(ATTACKER_ID, frontline(7))).toBe(true)
    // …and it answers for BOTH halves of the offered pairing, not just the attacker's.
    expect(combatAcceptsUnitDrop(DEFENDER_ID, frontline(0))).toBe(true)
    // A unit no PairSkirmish names is refused, at every row.
    expect(combatAcceptsUnitDrop(STRANGER_ID, frontline(0))).toBe(false)
  })

  it('a card slot is never a unit drop target', () => {
    seedBattle()
    expect(combatAcceptsUnitDrop(ATTACKER_ID, { row: 0, kind: 'standardCard' })).toBe(false)
    expect(combatAcceptsUnitDrop(ATTACKER_ID, { row: 0, kind: 'reinforcementCard' })).toBe(false)
  })

  it('an unknown/dangling unit id degrades to false, never a throw', () => {
    seedBattle()
    expect(() => combatAcceptsUnitDrop('bu-nobody|nothing|0', frontline(0))).not.toThrow()
    expect(combatAcceptsUnitDrop('bu-nobody|nothing|0', frontline(0))).toBe(false)
  })

  it('an empty legal set makes every slot inert (decision D1 — no candidates == not your turn)', () => {
    seedBattle([])
    expect(combatAcceptsUnitDrop(ATTACKER_ID, frontline(0))).toBe(false)
    expect(combatAcceptsUnitDrop(SUPPORTER_ID, support(1))).toBe(false)
  })

  it('is false in MOCK mode on the identical store state that answers true in live', () => {
    seedBattle()
    expect(combatAcceptsUnitDrop(ATTACKER_ID, frontline(0))).toBe(true)
    useConsoleStore.setState({ mapLive: false })
    expect(combatAcceptsUnitDrop(ATTACKER_ID, frontline(0))).toBe(false)
  })
})

describe('combatAcceptsUnitDrag — the legal-backed drag-source gate (doc 01 §C.3)', () => {
  beforeEach(resetCombatGestureState)

  it('true for a unit a PairSkirmish names (either half)', () => {
    seedBattle([pairSkirmish])
    expect(combatAcceptsUnitDrag(ATTACKER_ID)).toBe(true)
    expect(combatAcceptsUnitDrag(DEFENDER_ID)).toBe(true)
    expect(combatAcceptsUnitDrag(SUPPORTER_ID)).toBe(false)
  })

  it('true for a placed front-line unit whose ROW has a legal UnpairSkirmish', () => {
    // No PairSkirmish at all — the only thing offered is the row-0 unpair, and the two units on
    // that row must still be draggable (turn 1's drag-out).
    seedBattle([unpairSkirmish])
    expect(combatAcceptsUnitDrag(ATTACKER_ID)).toBe(true)
    expect(combatAcceptsUnitDrag(DEFENDER_ID)).toBe(true)
    expect(combatAcceptsUnitDrag(SUPPORTER_ID)).toBe(false) // not on any row
  })

  it('true for AssignSupport and for UnassignSupport, independently', () => {
    seedBattle([assignSupport])
    expect(combatAcceptsUnitDrag(SUPPORTER_ID)).toBe(true)
    seedBattle([unassignSupport])
    expect(combatAcceptsUnitDrag(SUPPORTER_ID)).toBe(true)
  })

  it('false for every unit with an empty legal set, and false in mock mode', () => {
    seedBattle([])
    expect(combatAcceptsUnitDrag(ATTACKER_ID)).toBe(false)
    seedBattle()
    expect(combatAcceptsUnitDrag(ATTACKER_ID)).toBe(true)
    useConsoleStore.setState({ mapLive: false })
    expect(combatAcceptsUnitDrag(ATTACKER_ID)).toBe(false)
  })
})

describe("combatFrontLineRowOf — the SERVER's row index, never the padded viewport's", () => {
  beforeEach(resetCombatGestureState)

  it('finds a unit on either half of any wire row', () => {
    seedBattle(ALL_BATTLE_LEGAL, battleWire([
      { attackerUnit: SUPPORTER_UNIT, defenderUnit: STRANGER_UNIT },
      { attackerUnit: ATTACKER_UNIT, defenderUnit: DEFENDER_UNIT },
    ]))
    expect(combatFrontLineRowOf(SUPPORTER_ID)).toBe(0)
    expect(combatFrontLineRowOf(STRANGER_ID)).toBe(0)
    expect(combatFrontLineRowOf(ATTACKER_ID)).toBe(1)
    expect(combatFrontLineRowOf(DEFENDER_ID)).toBe(1)
  })

  it('null for a unit on no row, for an unknown id, and with no battle frame at all', () => {
    seedBattle()
    expect(combatFrontLineRowOf(SUPPORTER_ID)).toBeNull()
    expect(combatFrontLineRowOf('bu-nobody|nothing|0')).toBeNull()
    useLiveStore.getState().setProjection(WIRE_VIEW_STUB, battleIndex())
    expect(combatFrontLineRowOf(ATTACKER_ID)).toBeNull()
  })
})

describe('the combat submits — SELECT from legal, submit verbatim, and NEVER touch combatStore', () => {
  beforeEach(resetCombatGestureState)

  /** Every submit path, with the arguments that make it resolve to exactly one candidate. */
  const paths: [string, () => void, Command][] = [
    ['PairSkirmish', () => submitCombatPairSkirmish(ATTACKER_ID, DEFENDER_ID), pairSkirmish],
    ['UnpairSkirmish', () => submitCombatUnpairSkirmish(0), unpairSkirmish],
    ['AssignSupport', () => submitCombatAssignSupport(SUPPORTER_ID, 1), assignSupport],
    ['UnassignSupport', () => submitCombatUnassignSupport(SUPPORTER_ID), unassignSupport],
    ['PlaceStandardCard', () => submitCombatPlaceCard(1, cardId(42), 'standard'), placeStandard],
    ['UnplaceCombatCard', () => submitCombatUnplaceCard(1, 'reinforcement'), unplaceCard],
    ['ConfirmArrangement', () => submitCombatConfirm('ESTABLISH_SKIRMISHES'), confirmArrangement],
    ['ResolveSkirmish', () => submitCombatResolveSkirmish(1), resolveSkirmish],
  ]

  it.each(paths)('%s submits the exact object sitting in `legal` — selected, never constructed', async (
    _name,
    act,
    expected,
  ) => {
    const { session, submit } = recordingSession({ ok: true, events: [] })
    seedBattle()
    setLiveSession(session)
    act()
    await Promise.resolve()
    await Promise.resolve()
    expect(submit).toHaveBeenCalledTimes(1)
    // `toBe`, not `toEqual`: a constructed lookalike would pass a deep-equality check.
    expect(submit.mock.calls[0]![0]).toBe(expected)
  })

  it.each(paths)('%s mutates NOTHING in combatStore — the reseed is the only writer (README E2)', async (
    _name,
    act,
  ) => {
    const { session } = recordingSession({ ok: true, events: [] })
    seedBattle()
    setLiveSession(session)
    const before = useCombatStore.getState()
    act()
    await Promise.resolve()
    await Promise.resolve()
    // Referential identity: every `combatStore` action `set()`s a fresh state object, so an
    // optimistic write of ANY kind would break this.
    expect(useCombatStore.getState()).toBe(before)
  })

  it.each(paths)('%s sends nothing at all in mock mode (the entry-point gate)', async (_name, act) => {
    const { session, submit } = recordingSession({ ok: true, events: [] })
    seedBattle()
    useConsoleStore.setState({ mapLive: false })
    setLiveSession(session)
    act()
    await Promise.resolve()
    await Promise.resolve()
    expect(submit).not.toHaveBeenCalled()
  })
})

describe('the combat submits — zero candidates', () => {
  beforeEach(resetCombatGestureState)

  it('an impossible pairing produces an HONEST TOAST, never a silent snap-back (doc 01 §B.3)', () => {
    seedBattle([]) // the server offers no pairing for these two
    submitCombatPairSkirmish(ATTACKER_ID, DEFENDER_ID)
    expect(useLiveToastStore.getState().toasts).toHaveLength(1)
    const message = useLiveToastStore.getState().toasts[0]!.lines.join(' ').toLowerCase()
    // Says WHAT, never WHY — no rule is guessed at (hookup guide §3.1).
    expect(message).toContain('pair')
    expect(message).not.toMatch(/turn|assist|already|front line/)
  })

  it('the gate-pre-checked gestures degrade SILENTLY — no toast, nothing sent', async () => {
    const { session, submit } = recordingSession({ ok: true, events: [] })
    seedBattle([])
    setLiveSession(session)
    submitCombatAssignSupport(SUPPORTER_ID, 1)
    submitCombatUnassignSupport(SUPPORTER_ID)
    submitCombatUnpairSkirmish(0)
    submitCombatUnplaceCard(1, 'reinforcement')
    submitCombatPlaceCard(1, cardId(42), 'standard')
    submitCombatConfirm('ESTABLISH_SKIRMISHES')
    submitCombatResolveSkirmish(1)
    await Promise.resolve()
    expect(submit).not.toHaveBeenCalled()
    expect(useLiveToastStore.getState().toasts).toEqual([])
  })
})

describe('combatConfirmCandidate / combatAcceptsResolveSkirmish — presence checks (doc 01 §C.2/§C.5)', () => {
  beforeEach(resetCombatGestureState)

  it('the Confirm candidate is the offered command itself, and null when absent from legal', () => {
    seedBattle()
    expect(combatConfirmCandidate('ESTABLISH_SKIRMISHES')).toBe(confirmArrangement)
    // The very same, complete-looking battle with no ConfirmArrangement offered: still null. This
    // is the whole of B.7's `disabled` contract — no completeness predicate anywhere.
    seedBattle(ALL_BATTLE_LEGAL.filter((c) => c !== confirmArrangement))
    expect(combatConfirmCandidate('ESTABLISH_SKIRMISHES')).toBeNull()
    // A step whose Confirm is a different command type never picks up a neighbour's.
    seedBattle()
    expect(combatConfirmCandidate('ASSIGN_SUPPORT')).toBeNull()
    expect(combatConfirmCandidate('PLACE_COMBAT_CARDS')).toBeNull()
  })

  it('a row is resolvable iff a ResolveSkirmish names it — a pending decision needs no branch', () => {
    seedBattle()
    expect(combatAcceptsResolveSkirmish(1)).toBe(true)
    expect(combatAcceptsResolveSkirmish(0)).toBe(false)
    // §C.5's stall: the server simply stops offering the command while a decision is pending.
    seedBattle(ALL_BATTLE_LEGAL.filter((c) => c !== resolveSkirmish))
    expect(combatAcceptsResolveSkirmish(1)).toBe(false)
  })

  it('both are inert in mock mode', () => {
    seedBattle()
    useConsoleStore.setState({ mapLive: false })
    expect(combatConfirmCandidate('ESTABLISH_SKIRMISHES')).toBeNull()
    expect(combatAcceptsResolveSkirmish(1)).toBe(false)
  })
})

describe('the reseed epoch — doc 02 §E.2s clear()-on-every-reseed rule, relocated', () => {
  it('bumps once per note and notifies every subscriber', () => {
    const before = combatReseedEpoch()
    let notifications = 0
    const unsubscribe = subscribeCombatReseed(() => {
      notifications++
    })
    noteCombatReseed()
    noteCombatReseed()
    expect(combatReseedEpoch()).toBe(before + 2)
    expect(notifications).toBe(2)
    unsubscribe()
    noteCombatReseed()
    expect(notifications).toBe(2) // unsubscribed
    expect(combatReseedEpoch()).toBe(before + 3)
  })
})

// ── Combat: step 2's Pass, and the stall report (Iteration 10, milestones S.3/S.4) ─────────────
// APPEND-ONLY section — own import block, own describe blocks, nothing above this line touched.

import {
  combatBattlePassCandidate,
  combatStalledOn,
  submitCombatBattlePass,
} from './liveGestures'

const passStartOfBattle = cmd({ '@type': 'PassStartOfBattleAbilities', player: 'p1', order: 'o1' })
const chooseSplash = cmd({ '@type': 'ChooseSplashCasualty', player: 'p1', order: 'o1', target: DEFENDER_UNIT })

describe('combatBattlePassCandidate / submitCombatBattlePass — step 2 (S.4)', () => {
  beforeEach(resetCombatGestureState)

  it('the candidate is the offered command itself — selected, never constructed', () => {
    seedBattle([...ALL_BATTLE_LEGAL, passStartOfBattle])
    expect(combatBattlePassCandidate()).toBe(passStartOfBattle)
  })

  it('submits that exact object, verbatim', async () => {
    const { session, submit } = recordingSession({ ok: true, events: [] })
    seedBattle([passStartOfBattle])
    setLiveSession(session)
    submitCombatBattlePass()
    await Promise.resolve()
    await Promise.resolve()
    expect(submit).toHaveBeenCalledTimes(1)
    // `toBe`, not `toEqual` — the A.2/A.4 discipline.
    expect(submit.mock.calls[0]![0]).toBe(passStartOfBattle)
  })

  it('mutates NOTHING in combatStore — the reseed is the only writer (README E2)', async () => {
    const { session } = recordingSession({ ok: true, events: [] })
    seedBattle([passStartOfBattle])
    setLiveSession(session)
    const before = useCombatStore.getState()
    submitCombatBattlePass()
    await Promise.resolve()
    await Promise.resolve()
    expect(useCombatStore.getState()).toBe(before)
  })

  // The sequencing the engine actually imposes: `battleInitEvents` (BattleDecider.java:99-112)
  // awaits the ATTACKER; `closeStartOfBattleTurn` (:394-405) hands to the DEFENDER on the
  // attacker's act and only then draws. `legalPassStartOfBattleAbilities`
  // (LegalCommandGenerator.java:1011) offers the command only to the awaited seat, so the
  // NOT-awaited seat's whole affordance is "no candidate" — no client-side turn logic anywhere.
  it("the non-awaited seat simply has no candidate, and nothing is sent", async () => {
    const { session, submit } = recordingSession({ ok: true, events: [] })
    seedBattle(ALL_BATTLE_LEGAL) // no PassStartOfBattleAbilities offered to this seat
    setLiveSession(session)
    expect(combatBattlePassCandidate()).toBeNull()
    submitCombatBattlePass()
    await Promise.resolve()
    expect(submit).not.toHaveBeenCalled()
    // Silent, like every other gate-pre-checked combat gesture — no toast.
    expect(useLiveToastStore.getState().toasts).toEqual([])
  })

  it('is inert in mock mode (the entry-point gate)', async () => {
    const { session, submit } = recordingSession({ ok: true, events: [] })
    seedBattle([passStartOfBattle])
    useConsoleStore.setState({ mapLive: false })
    setLiveSession(session)
    expect(combatBattlePassCandidate()).toBeNull()
    submitCombatBattlePass()
    await Promise.resolve()
    expect(submit).not.toHaveBeenCalled()
  })
})

describe('combatStalledOn — the stall report reads `legal`, never `pending` (S.2/S.3)', () => {
  beforeEach(resetCombatGestureState)

  it('reports a legal ChooseSplashCasualty this viewport cannot issue', () => {
    seedBattle([chooseSplash])
    expect(combatStalledOn().map((r) => r.type)).toEqual(['ChooseSplashCasualty'])
  })

  // ⚠ H17 — the defect this exists to prevent. `battleWire()`'s frame carries `pending: null` and
  // a stale `awaiting`, exactly as a real step-8 frame does (`autoTransitionSplash` returns no
  // events and waits, BattleDecider.java:528-539). A `pending`-keyed banner reads "nothing
  // pending" here; this one still reports the stall, because it never looks at the frame at all.
  it('still reports it when the frame’s `pending` is null — the step-8 case', () => {
    const wire = battleWire()
    // Belt and braces: the fixture really does have a null `pending`.
    expect((wire.state.flow.stack[0] as unknown as { pending: unknown }).pending).toBeNull()
    seedBattle([chooseSplash], wire)
    expect(combatStalledOn()).toHaveLength(1)
  })

  it('reports nothing while every legal battle command has a gesture here', () => {
    seedBattle([...ALL_BATTLE_LEGAL, passStartOfBattle])
    expect(combatStalledOn()).toEqual([])
  })

  it('is empty in mock mode and with no legal set', () => {
    seedBattle([chooseSplash])
    useConsoleStore.setState({ mapLive: false })
    expect(combatStalledOn()).toEqual([])
    resetCombatGestureState()
    expect(combatStalledOn()).toEqual([])
  })
})

// ── Combat: the step-7/8 unit choosers (Iteration 10, milestones C.2/C.3) ──────────────────────
// APPEND-ONLY section — own import block, own describe blocks, nothing above this line touched.
// Reuses the module-level battle fixtures above (`battleIndex()`'s four units, `seedBattle`,
// `recordingSession`, `resetCombatGestureState`) rather than restating them, exactly as the
// S.3/S.4 section does.

import { combatChoiceCandidates, submitCombatChoice } from './liveGestures'

const chooseTargetSupporter = cmd({
  '@type': 'ChooseSkirmishTarget',
  player: 'p1',
  order: 'o1',
  skirmishIndex: 0,
  target: SUPPORTER_UNIT,
})
const chooseEndOfDestroyDefender = cmd({
  '@type': 'ChooseEndOfDestroyUnitsCasualty',
  player: 'p1',
  order: 'o1',
  skirmishIndex: 0,
  target: DEFENDER_UNIT,
})
/** A splash candidate that is in NO skirmish — the battle-scoped case (`ChooseSplashCasualty`
 *  carries no `skirmishIndex`). */
const chooseSplashStranger = cmd({
  '@type': 'ChooseSplashCasualty',
  player: 'p1',
  order: 'o1',
  target: STRANGER_UNIT,
})

/** A step-8 frame: `RESOLVE_SPLASH_DAMAGE`, `pending === null`, a non-empty splash queue — the
 *  stall `autoTransitionSplash` produces by returning `List.of()` (BattleDecider.java:528-539). */
function splashStallWire(): WirePlayerView {
  const wire = battleWire()
  const frame = wire.state.flow.stack[0] as unknown as Record<string, unknown>
  frame.step = 'RESOLVE_SPLASH_DAMAGE'
  frame.triggeredSplash = [{ '@kind': 'ExtraCasualty', side: 'ATTACKER' }]
  return wire
}

describe('combatChoiceCandidates — the chooser set comes from `legal`, never from `pending` (C.2/C.3)', () => {
  beforeEach(resetCombatGestureState)

  it('is exactly the units the server enumerated, by opaque CombatUnit.id', () => {
    seedBattle([chooseTargetSupporter])
    expect([...combatChoiceCandidates()]).toEqual([SUPPORTER_ID])
  })

  // ⚠⚠ H17 / doc 01 §A.2 row 3: `frame.pending` is null throughout the step-8 splash stall, so a
  // pending-keyed chooser would offer nothing during the exact stall it exists to unblock.
  it('drives a step-8 splash stall, where `pending` is null and `awaiting` is stale', () => {
    const wire = splashStallWire()
    const frame = wire.state.flow.stack[0] as unknown as { pending: unknown; step: string }
    expect(frame.pending).toBeNull() // belt and braces: the fixture really is the silent-stall shape
    expect(frame.step).toBe('RESOLVE_SPLASH_DAMAGE')
    seedBattle([chooseSplashStranger], wire)
    // A unit in no skirmish at all — the battle-scoped candidate set (doc 01 §B.3).
    expect([...combatChoiceCandidates()]).toEqual([STRANGER_ID])
  })

  // ⚠⚠ The concurrency case (`PendingBattleDecision.java:14-22`): one `decide` call can leave two
  // facets outstanding on the same skirmish, and this seat can owe both.
  it('TWO facets live at once both appear, and each submits ITS OWN command', async () => {
    const { session, submit } = recordingSession({ ok: true, events: [] })
    seedBattle([chooseTargetSupporter, chooseEndOfDestroyDefender])
    setLiveSession(session)
    expect([...combatChoiceCandidates()].sort()).toEqual([SUPPORTER_ID, DEFENDER_ID].sort())

    submitCombatChoice(SUPPORTER_ID)
    await Promise.resolve()
    await Promise.resolve()
    expect(submit.mock.calls[0]![0]).toBe(chooseTargetSupporter)

    submitCombatChoice(DEFENDER_ID)
    await Promise.resolve()
    await Promise.resolve()
    expect(submit.mock.calls[1]![0]).toBe(chooseEndOfDestroyDefender)
  })

  it('a unit the server did NOT offer is not a candidate, and submitting it sends nothing', async () => {
    const { session, submit } = recordingSession({ ok: true, events: [] })
    seedBattle([chooseTargetSupporter])
    setLiveSession(session)
    expect(combatChoiceCandidates().has(ATTACKER_ID)).toBe(false)
    submitCombatChoice(ATTACKER_ID)
    await Promise.resolve()
    expect(submit).not.toHaveBeenCalled()
  })

  it('is empty in mock mode, with no legal, and with no projection index', () => {
    seedBattle([chooseTargetSupporter])
    useConsoleStore.setState({ mapLive: false })
    expect([...combatChoiceCandidates()]).toEqual([])
    resetCombatGestureState()
    expect([...combatChoiceCandidates()]).toEqual([])
  })

  it('an empty result is a STABLE identity — a caller memoising on it never churns', () => {
    resetCombatGestureState()
    expect(combatChoiceCandidates()).toBe(combatChoiceCandidates())
  })
})

describe('submitCombatChoice — select from legal, submit verbatim, touch no store (C.3)', () => {
  beforeEach(resetCombatGestureState)

  it.each([
    ['ChooseSkirmishTarget', SUPPORTER_ID, chooseTargetSupporter],
    ['ChooseEndOfDestroyUnitsCasualty', DEFENDER_ID, chooseEndOfDestroyDefender],
    ['ChooseSplashCasualty', STRANGER_ID, chooseSplashStranger],
  ] as [string, string, Command][])(
    '%s submits the exact object sitting in `legal` — selected, never constructed',
    async (_name, unitId, expected) => {
      const { session, submit } = recordingSession({ ok: true, events: [] })
      seedBattle([chooseTargetSupporter, chooseEndOfDestroyDefender, chooseSplashStranger])
      setLiveSession(session)
      submitCombatChoice(unitId)
      await Promise.resolve()
      await Promise.resolve()
      expect(submit).toHaveBeenCalledTimes(1)
      // `toBe`, not `toEqual`: a constructed lookalike would pass a deep-equality check.
      expect(submit.mock.calls[0]![0]).toBe(expected)
    },
  )

  it('mutates NOTHING in combatStore — the reseed is the only writer (README E2)', async () => {
    const { session } = recordingSession({ ok: true, events: [] })
    seedBattle([chooseTargetSupporter])
    setLiveSession(session)
    const before = useCombatStore.getState()
    submitCombatChoice(SUPPORTER_ID)
    await Promise.resolve()
    await Promise.resolve()
    // Referential identity: every `combatStore` action `set()`s a fresh state object, so an
    // optimistic write of ANY kind would break this.
    expect(useCombatStore.getState()).toBe(before)
  })

  it('sends nothing at all in mock mode (the entry-point gate)', async () => {
    const { session, submit } = recordingSession({ ok: true, events: [] })
    seedBattle([chooseTargetSupporter])
    useConsoleStore.setState({ mapLive: false })
    setLiveSession(session)
    submitCombatChoice(SUPPORTER_ID)
    await Promise.resolve()
    expect(submit).not.toHaveBeenCalled()
  })

  // C.3's acceptance line: an over-stale pick is a REAL user-visible outcome here (the highlight is
  // drawn from one `legal` snapshot and clicked against a later one), so it must be reported.
  it('an over-stale pick produces an HONEST TOAST, never a silent no-op', () => {
    seedBattle([]) // the decision resolved between render and click
    submitCombatChoice(SUPPORTER_ID)
    expect(useLiveToastStore.getState().toasts).toHaveLength(1)
    const message = useLiveToastStore.getState().toasts[0]!.lines.join(' ').toLowerCase()
    // Says WHAT is true, never WHY — the cause is the server's to know (hookup guide §3.1).
    expect(message).toContain('no longer a legal choice')
    expect(message).not.toMatch(/turn|pending|destroyed|splash|already chosen/)
  })

  it('one unit named by TWO concurrent facets opens the shared chooser, submits nothing yet', async () => {
    const bothA = cmd({
      '@type': 'ChooseSkirmishTarget',
      player: 'p1',
      order: 'o1',
      skirmishIndex: 0,
      target: SUPPORTER_UNIT,
    })
    const bothB = cmd({
      '@type': 'ChooseEndOfDestroyUnitsCasualty',
      player: 'p1',
      order: 'o1',
      skirmishIndex: 0,
      target: SUPPORTER_UNIT,
    })
    const { session, submit } = recordingSession({ ok: true, events: [] })
    seedBattle([bothA, bothB])
    setLiveSession(session)
    submitCombatChoice(SUPPORTER_ID)
    await Promise.resolve()
    // Ambiguity is real and the click does not resolve it — ask, never guess (doc 01 §A.1).
    expect(submit).not.toHaveBeenCalled()
    const request = useChooserStore.getState().request
    expect(request).not.toBeNull()
    expect(request!.candidates).toHaveLength(2)
    // Both offered rows are the objects out of `legal` — the chooser selects too, never constructs.
    expect(request!.candidates[0]).toBe(bothA)
    expect(request!.candidates[1]).toBe(bothB)
  })
})

// ── Combat step 9: the retreat handoff (Iteration 10, milestone R.1) ───────────────────────────
// APPEND-ONLY section — own import block, own describe blocks, nothing above this line touched.
// Reuses the module-level battle fixtures above (`seedBattle`, `recordingSession`,
// `resetCombatGestureState`), exactly as the S.3/S.4 and C.2/C.3 sections do.

import { combatRetreatDestinations, submitCombatRetreat } from './liveGestures'
// `useRetreatPickerStore` is already imported at the top of this file (the Iteration 6 map-drag
// tests use it); re-importing it here would redeclare the binding, so this section reads that one.

const RETREAT_UNIT_A: UnitId = { owner: 'p1', type: 'marine', index: 0 }
const RETREAT_UNIT_B: UnitId = { owner: 'p1', type: 'marine', index: 1 }

const retreatCmd = (units: UnitId[], route: number | null, destAreaIndex: number): Command =>
  cmd({ '@type': 'Retreat', player: 'p1', order: 'o1', units, route, destAreaIndex })

/** The shape `legalRetreats` really emits: every unit combination × every destination. */
const retreatAtoArea1 = retreatCmd([RETREAT_UNIT_A], null, 1)
const retreatBtoArea1 = retreatCmd([RETREAT_UNIT_B], null, 1)
const retreatAtoArea3 = retreatCmd([RETREAT_UNIT_A], null, 3)
const retreatBtoArea3 = retreatCmd([RETREAT_UNIT_B], null, 3)
const ALL_RETREATS = [retreatAtoArea1, retreatBtoArea1, retreatAtoArea3, retreatBtoArea3]

function resetRetreatState(): void {
  resetCombatGestureState()
  useRetreatPickerStore.getState().close()
}

describe('combatRetreatDestinations — the destination offer comes from `legal` (R.1)', () => {
  beforeEach(resetRetreatState)

  it('offers one representative per destination, referentially FROM `legal`', () => {
    seedBattle(ALL_RETREATS)
    const offered = combatRetreatDestinations()
    expect(offered.length).toBe(2)
    expect(offered[0]).toBe(retreatAtoArea1) // `toBe` — never a constructed lookalike
    expect(offered[1]).toBe(retreatAtoArea3)
  })

  it('is empty when the server offers no Retreat — that IS the "no retreat owed" answer', () => {
    // `legalRetreats` (`LegalCommandGenerator.java:1547-1551`) returns `List.of()` to any player
    // who is not the side `frame.pendingRetreat()` names. So the OTHER seat, and a seat mid-battle,
    // both see exactly this — with no `pending.side` comparison and no `actingBattleSide` anywhere.
    seedBattle([])
    expect(combatRetreatDestinations()).toEqual([])
  })

  it('is empty in mock mode and with no legal set', () => {
    seedBattle(ALL_RETREATS)
    useConsoleStore.setState({ mapLive: false })
    expect(combatRetreatDestinations()).toEqual([])
    resetRetreatState()
    expect(combatRetreatDestinations()).toEqual([])
  })

  it('reads no `pending`, no step and no side — the fixture frame carries `pending: null` throughout', () => {
    // The H17 guard in its R.1 form: `battleWire()`'s frame has a null `pending` and a step that is
    // not RESOLVE_RETREATS, and the offer still stands, because the ONLY input is `legal`.
    const wire = battleWire()
    expect((wire.state.flow.stack[0] as unknown as { pending: unknown }).pending).toBeNull()
    seedBattle(ALL_RETREATS, wire)
    expect(combatRetreatDestinations().length).toBe(2)
  })
})

describe('submitCombatRetreat — hands off to the SHIPPED picker, never to the wire (R.1)', () => {
  beforeEach(resetRetreatState)

  it('one destination ⇒ opens `RetreatPicker` with that exact `legal` object, and sends NOTHING yet', async () => {
    // ⭐ The reuse, asserted rather than claimed. `submitAndReport`'s `Retreat` interception hands
    // the command to `live/hud/RetreatPicker.tsx`'s own store — the shipped checkbox list + tally,
    // driving core's `retreatUnitChoices`/`withRetreatUnits`. Nothing is submitted until the
    // player confirms there, exactly as on the map-drag path.
    const { session, submit } = recordingSession({ ok: true, events: [] })
    seedBattle([retreatAtoArea1, retreatBtoArea1]) // one destination, two unit sets
    setLiveSession(session)
    submitCombatRetreat()
    await Promise.resolve()
    await Promise.resolve()
    expect(submit).not.toHaveBeenCalled()
    expect(useRetreatPickerStore.getState().pending).toBe(retreatAtoArea1)
  })

  it('several destinations ⇒ the SHARED chooser, one row per destination, whose pick reaches the picker', async () => {
    const { session, submit } = recordingSession({ ok: true, events: [] })
    seedBattle(ALL_RETREATS)
    setLiveSession(session)
    submitCombatRetreat()
    const request = useChooserStore.getState().request
    expect(request?.candidates).toEqual([retreatAtoArea1, retreatAtoArea3])
    // The chooser row's own handler — the shipped `submitChosen`, which routes back through
    // `submitAndReport` and therefore through the SAME `Retreat` interception.
    submitChosen(request!.candidates[1]!)
    await Promise.resolve()
    await Promise.resolve()
    expect(submit).not.toHaveBeenCalled()
    expect(useRetreatPickerStore.getState().pending).toBe(retreatAtoArea3)
  })

  it('END TO END: destination → the picker → the wire, with the server’s own command object', async () => {
    // The full acceptance line, driven: the object that reaches `submitDirect` is the one `legal`
    // held, with only its `units` field replaced by core's `withRetreatUnits` (which returns the
    // same object when the selection is unchanged from the server's preselection).
    const { session, submit } = recordingSession({ ok: true, events: [] })
    seedBattle([retreatAtoArea1])
    setLiveSession(session)
    submitCombatRetreat()
    const pending = useRetreatPickerStore.getState().pending!
    expect(pending).toBe(retreatAtoArea1)
    // What `RetreatPicker`'s Confirm does, with the picker's own pure function.
    await submitRetreatFromPicker(pending)
    expect(submit).toHaveBeenCalledTimes(1)
    const sent = submit.mock.calls[0]![0] as { '@type': string; destAreaIndex: number; route: unknown }
    expect(sent['@type']).toBe('Retreat')
    expect(sent.destAreaIndex).toBe(1) // the server's own destination, carried through verbatim
    expect(sent.route).toBe(null)
  })

  it('zero candidates ⇒ an honest toast, never a silent no-op', () => {
    // A real outcome: the button is drawn from one `legal` snapshot and clicked against a later
    // one, and a retreat CONCLUDES the battle (`decideRetreat` → `concludeBattle`,
    // BattleDecider.java:2430), so the gap can genuinely contain the reseed that ended it.
    seedBattle([])
    submitCombatRetreat()
    expect(useLiveToastStore.getState().toasts.length).toBe(1)
    expect(useLiveToastStore.getState().toasts[0]!.lines.join(' ')).toContain('no retreat is on offer')
    expect(useRetreatPickerStore.getState().pending).toBe(null)
  })

  it('mutates NOTHING in combatStore — the reseed is the only writer (README E2)', () => {
    const { session } = recordingSession({ ok: true, events: [] })
    seedBattle(ALL_RETREATS)
    setLiveSession(session)
    const before = useCombatStore.getState()
    submitCombatRetreat()
    expect(useCombatStore.getState()).toBe(before)
  })

  it('sends and opens nothing at all in mock mode (the entry-point gate)', async () => {
    const { session, submit } = recordingSession({ ok: true, events: [] })
    seedBattle(ALL_RETREATS)
    useConsoleStore.setState({ mapLive: false })
    setLiveSession(session)
    submitCombatRetreat()
    await Promise.resolve()
    await Promise.resolve()
    expect(submit).not.toHaveBeenCalled()
    expect(useRetreatPickerStore.getState().pending).toBe(null)
    expect(useChooserStore.getState().request).toBe(null)
  })
})

// ── Combat step 9: the destination is picked ON THE MAP (this task) ────────────────────────────
// APPEND-ONLY section — own import block, own describe blocks, nothing above this line touched
// (including the R.1 block immediately above, whose `submitCombatRetreat` contract is unchanged and
// still asserted; it is simply no longer the path any UI takes — see that section in
// `liveGestures.ts`). Reuses the same module-level battle fixtures.
//
// The maintainer's ask: *"'Choose where to retreat' should open the map instead of selectable
// buttons."* What is pinned here is the PURE contract underneath that — the flag, the offer, and
// the selection-by-identity. The two component suites (`hud/combat/CombatRetreatPrompt.test.tsx`,
// `scene/map/RetreatDestinationMarkers.test.tsx`) drive the same functions through real clicks.

import {
  beginRetreatDestinationPick,
  combatAcceptsRetreatDestination,
  endRetreatDestinationPick,
  retreatDestinationPickActive,
  retreatDestinationsAt,
  submitRetreatDestination,
  subscribeRetreatDestinationPick,
} from './liveGestures'

const RETREAT_UI_PLANET = 'tarsonis' // `battleWire()`'s own planet, in ui spelling
const OTHER_UI_PLANET = 'antigaprime'

function resetPickState(): void {
  endRetreatDestinationPick()
  resetRetreatState()
}

describe('the destination pick flag — armed AND still offered (this task)', () => {
  beforeEach(resetPickState)

  it('is false until something arms it, even with retreats sitting in `legal`', () => {
    seedBattle(ALL_RETREATS)
    expect(retreatDestinationPickActive()).toBe(false)
  })

  it('arming makes it true, and ending makes it false again — idempotent both ways', () => {
    seedBattle(ALL_RETREATS)
    beginRetreatDestinationPick()
    beginRetreatDestinationPick() // a second arm changes nothing
    expect(retreatDestinationPickActive()).toBe(true)
    endRetreatDestinationPick()
    endRetreatDestinationPick() // a second end changes nothing
    expect(retreatDestinationPickActive()).toBe(false)
  })

  it('⚠ goes false on its own when the OFFER disappears, with the flag still armed', () => {
    // The failure this prevents is a viewport hidden forever over a concluded battle: `decideRetreat`
    // ends in `concludeBattle` in the same call, so the reseed that answers the retreat is also the
    // one that empties `legal`. The snapshot is `armed AND legal still offers a retreat` precisely
    // so nothing has to notice and clean up.
    seedBattle(ALL_RETREATS)
    beginRetreatDestinationPick()
    expect(retreatDestinationPickActive()).toBe(true)
    useLiveStore.getState().setLegal([], 2, 'p1')
    expect(retreatDestinationPickActive()).toBe(false)
  })

  it('cannot be armed in mock mode, or with nothing on offer (and says so, honestly)', () => {
    seedBattle(ALL_RETREATS)
    useConsoleStore.setState({ mapLive: false })
    beginRetreatDestinationPick()
    expect(retreatDestinationPickActive()).toBe(false)
    expect(useLiveToastStore.getState().toasts.length).toBe(0) // mock mode is silent, not an error

    seedBattle([])
    beginRetreatDestinationPick()
    expect(retreatDestinationPickActive()).toBe(false)
    expect(useLiveToastStore.getState().toasts.length).toBe(1)
    expect(useLiveToastStore.getState().toasts[0]!.lines.join(' ')).toContain('no retreat is on offer')
  })

  it('notifies subscribers on both edges — the `useSyncExternalStore` half', () => {
    seedBattle(ALL_RETREATS)
    let notifications = 0
    const unsubscribe = subscribeRetreatDestinationPick(() => {
      notifications++
    })
    beginRetreatDestinationPick()
    endRetreatDestinationPick()
    unsubscribe()
    beginRetreatDestinationPick() // no longer listening
    expect(notifications).toBe(2)
  })

  it('writes nothing to combatStore, on either edge — the store stays read-only (README E2)', () => {
    seedBattle(ALL_RETREATS)
    const before = useCombatStore.getState()
    beginRetreatDestinationPick()
    expect(useCombatStore.getState()).toBe(before)
    endRetreatDestinationPick()
    expect(useCombatStore.getState()).toBe(before)
  })
})

describe('retreatDestinationsAt — selected from `legal`, never derived (this task)', () => {
  beforeEach(resetPickState)

  it('collapses the unit cross product to ONE representative per area, by identity', () => {
    seedBattle(ALL_RETREATS)
    const area1 = retreatDestinationsAt(RETREAT_UI_PLANET, 1)
    expect(area1).toHaveLength(1)
    expect(area1[0]).toBe(retreatAtoArea1) // `toBe` — the server's own object
    expect(retreatDestinationsAt(RETREAT_UI_PLANET, 3)[0]).toBe(retreatAtoArea3)
  })

  it('offers nothing for an area the server did not name, or a planet the retreat cannot reach', () => {
    seedBattle(ALL_RETREATS)
    expect(retreatDestinationsAt(RETREAT_UI_PLANET, 2)).toEqual([])
    // Every fixture retreat is `route: null` — a same-planet retreat — so no other planet qualifies.
    expect(retreatDestinationsAt(OTHER_UI_PLANET, 1)).toEqual([])
  })

  it('the highlight predicate is that list plus the armed flag, nothing else', () => {
    seedBattle(ALL_RETREATS)
    expect(combatAcceptsRetreatDestination(RETREAT_UI_PLANET, 1)).toBe(false) // not armed yet
    beginRetreatDestinationPick()
    expect(combatAcceptsRetreatDestination(RETREAT_UI_PLANET, 1)).toBe(true)
    expect(combatAcceptsRetreatDestination(RETREAT_UI_PLANET, 2)).toBe(false)
    expect(combatAcceptsRetreatDestination(OTHER_UI_PLANET, 1)).toBe(false)
  })
})

describe('submitRetreatDestination — the click ends the pick and hands off (this task)', () => {
  beforeEach(resetPickState)

  it('ends the pick and opens the SHIPPED picker with `legal`’s own object', () => {
    const { session } = recordingSession({ ok: true, events: [] })
    seedBattle(ALL_RETREATS)
    setLiveSession(session)
    beginRetreatDestinationPick()

    submitRetreatDestination(RETREAT_UI_PLANET, 3)

    expect(retreatDestinationPickActive()).toBe(false)
    expect(useRetreatPickerStore.getState().pending).toBe(retreatAtoArea3)
    expect(useChooserStore.getState().request).toBe(null)
  })

  it('an area that is no longer offered sends nothing, says so, and STILL ends the pick', () => {
    // The viewport must come back either way — a player left staring at a dark board with no
    // affordance is the failure mode this guards.
    const { session, submit } = recordingSession({ ok: true, events: [] })
    seedBattle(ALL_RETREATS)
    setLiveSession(session)
    beginRetreatDestinationPick()
    useLiveStore.getState().setLegal([], 2, 'p1')

    submitRetreatDestination(RETREAT_UI_PLANET, 3)

    expect(retreatDestinationPickActive()).toBe(false)
    expect(submit).not.toHaveBeenCalled()
    expect(useRetreatPickerStore.getState().pending).toBe(null)
    expect(useLiveToastStore.getState().toasts.length).toBe(1)
    expect(useLiveToastStore.getState().toasts[0]!.lines.join(' ')).toContain(
      'no longer a legal retreat destination',
    )
  })

  it('mutates NOTHING in combatStore — the reseed is still the only writer', () => {
    const { session } = recordingSession({ ok: true, events: [] })
    seedBattle(ALL_RETREATS)
    setLiveSession(session)
    beginRetreatDestinationPick()
    const before = useCombatStore.getState()
    submitRetreatDestination(RETREAT_UI_PLANET, 1)
    expect(useCombatStore.getState()).toBe(before)
  })

  it('does nothing at all in mock mode (the entry-point gate)', () => {
    const { session, submit } = recordingSession({ ok: true, events: [] })
    seedBattle(ALL_RETREATS)
    setLiveSession(session)
    useConsoleStore.setState({ mapLive: false })
    submitRetreatDestination(RETREAT_UI_PLANET, 1)
    expect(submit).not.toHaveBeenCalled()
    expect(useRetreatPickerStore.getState().pending).toBe(null)
  })
})

// ── Combat step 9: the destination click SUBMITS, when it can (this task) ──────────────────────
// APPEND-ONLY section — own import block, own describe block, nothing above this line touched
// (including `submitRetreatDestination`'s own block immediately above, which this section's
// fallback calls verbatim and which is still asserted exactly as before). Reuses the module-level
// retreat fixtures above (`ALL_RETREATS`, `retreatCmd`, `RETREAT_UNIT_A`, `RETREAT_UNIT_B`).

import { submitRetreatClick } from './liveGestures'

// A `BTL-BG-290` full mandatory retreat: BOTH units must retreat, so
// `combinations(ownUnits, requiredCount)` has exactly one member — the unambiguous case.
const retreatBothToArea1 = retreatCmd([RETREAT_UNIT_A, RETREAT_UNIT_B], null, 1)

describe('submitRetreatClick — the click alone is enough, when the destination is unambiguous (this task)', () => {
  beforeEach(resetPickState)

  it('exactly one raw candidate ⇒ straight to the wire, `toBe`-selected from `legal`', async () => {
    const { session, submit } = recordingSession({ ok: true, events: [] })
    seedBattle([retreatBothToArea1])
    setLiveSession(session)
    beginRetreatDestinationPick()

    submitRetreatClick(RETREAT_UI_PLANET, 1)
    await Promise.resolve()
    await Promise.resolve()

    expect(submit).toHaveBeenCalledTimes(1)
    expect(submit.mock.calls[0]![0]).toBe(retreatBothToArea1)
    // Neither shared surface was ever touched.
    expect(useRetreatPickerStore.getState().pending).toBe(null)
    expect(useChooserStore.getState().request).toBe(null)
    // The pick still ends — the viewport is owed its return either way.
    expect(retreatDestinationPickActive()).toBe(false)
  })

  it('more than one raw candidate ⇒ falls straight through to `submitRetreatDestination`, unchanged', () => {
    // `ALL_RETREATS` is the deliberately ambiguous fixture (two one-marine combinations sharing
    // each destination — `BTL-BG-260`'s excess-only retreat). A full-set candidate does not exist
    // here, and this must still hand off to the shipped picker rather than guess.
    const { session, submit } = recordingSession({ ok: true, events: [] })
    seedBattle(ALL_RETREATS)
    setLiveSession(session)
    beginRetreatDestinationPick()

    submitRetreatClick(RETREAT_UI_PLANET, 3)

    expect(submit).not.toHaveBeenCalled()
    expect(useRetreatPickerStore.getState().pending).toBe(retreatAtoArea3)
    expect(retreatDestinationPickActive()).toBe(false)
  })

  it('zero raw candidates ⇒ the same honest toast `submitRetreatDestination` already gives, and ends the pick', () => {
    const { session, submit } = recordingSession({ ok: true, events: [] })
    seedBattle(ALL_RETREATS)
    setLiveSession(session)
    beginRetreatDestinationPick()
    useLiveStore.getState().setLegal([], 2, 'p1')

    submitRetreatClick(RETREAT_UI_PLANET, 3)

    expect(submit).not.toHaveBeenCalled()
    expect(retreatDestinationPickActive()).toBe(false)
    expect(useLiveToastStore.getState().toasts.length).toBe(1)
    expect(useLiveToastStore.getState().toasts[0]!.lines.join(' ')).toContain(
      'no longer a legal retreat destination',
    )
  })

  it('mutates NOTHING in combatStore, on the direct-submit path either — the reseed is still the only writer', async () => {
    const { session } = recordingSession({ ok: true, events: [] })
    seedBattle([retreatBothToArea1])
    setLiveSession(session)
    beginRetreatDestinationPick()
    const before = useCombatStore.getState()

    submitRetreatClick(RETREAT_UI_PLANET, 1)
    await Promise.resolve()
    await Promise.resolve()

    expect(useCombatStore.getState()).toBe(before)
  })

  it('does nothing at all in mock mode (the entry-point gate)', () => {
    const { session, submit } = recordingSession({ ok: true, events: [] })
    seedBattle([retreatBothToArea1])
    setLiveSession(session)
    useConsoleStore.setState({ mapLive: false })
    submitRetreatClick(RETREAT_UI_PLANET, 1)
    expect(submit).not.toHaveBeenCalled()
    expect(useRetreatPickerStore.getState().pending).toBe(null)
  })
})

// ── Iteration 11, M7: the Event card unit gift (doc `.../iteration11/03-resolution-kinds/ ─────────
//    01-gainUnits.md`) ──────────────────────────────────────────────────────────────────────────
// Own import line, own `describe` blocks at the BOTTOM of this file, added ADDITIVELY per this
// file's append-only rule while sibling milestones append their own tests concurrently. Nothing
// above this line is touched.
import {
  grantedUnitDropId,
  liveAcceptsGrantedUnitDrop,
  parseGrantedUnitDropId,
  submitGrantedUnitDrop,
  submitGrantedUnitPlacement,
} from './liveGestures'
import { uiEventCardId } from './projection/projectCatalog'

const SCOUTING_PARTY_UI = uiEventCardId(20)

/** One offered `PlayEventCard` carrying one `GainUnitsChoice`. `planet` is the ENGINE id. */
const giftCmd = (card: number, optionIndex: number, planet: string, areaIndex: number): Command =>
  cmd({
    '@type': 'PlayEventCard',
    player: 'p1',
    cards: [card],
    resolutions: [{ key: card, value: { '@kind': 'GainUnitsChoice', optionIndex, planet, areaIndex } }],
  })

describe('grantedUnitDropId / parseGrantedUnitDropId (iteration 11 M7)', () => {
  it('round-trips both numbers through the one string DragPayload.id field', () => {
    expect(parseGrantedUnitDropId(grantedUnitDropId(SCOUTING_PARTY_UI, 2))).toEqual({
      cardId: SCOUTING_PARTY_UI,
      optionIndex: 2,
    })
  })

  it('refuses anything that is not one of its own tokens (degrades to "accepts nothing")', () => {
    for (const bad of ['', '5', 'abc:1', '1:abc', ':3', '1:-1']) {
      expect(parseGrantedUnitDropId(bad)).toBeNull()
    }
  })
})

describe('liveAcceptsGrantedUnitDrop (iteration 11 M7)', () => {
  beforeEach(() => {
    useConsoleStore.setState({ activeSeat: 'p1', mapLive: true, pendingConfirm: null, open: false })
    useLiveStore.getState().clear()
  })

  it('accepts exactly the areas the server offered, and no others', () => {
    useLiveStore.getState().setLegal([giftCmd(20, 0, 'tarsonis', 1)], 1, 'p1')
    const id = grantedUnitDropId(SCOUTING_PARTY_UI, 0)
    expect(liveAcceptsGrantedUnitDrop(id, 'tarsonis', 1)).toBe(true)
    // Every other area refuses through this same ordinary path — no client-side limit is consulted.
    expect(liveAcceptsGrantedUnitDrop(id, 'tarsonis', 0)).toBe(false)
    expect(liveAcceptsGrantedUnitDrop(id, 'tarsonis', 2)).toBe(false)
    expect(liveAcceptsGrantedUnitDrop(id, 'braken', 1)).toBe(false)
    // …and so does a different printed branch of the same card.
    expect(liveAcceptsGrantedUnitDrop(grantedUnitDropId(SCOUTING_PARTY_UI, 1), 'tarsonis', 1)).toBe(false)
  })

  it('is false with no cached legal set, and for a malformed payload id', () => {
    expect(liveAcceptsGrantedUnitDrop(grantedUnitDropId(SCOUTING_PARTY_UI, 0), 'tarsonis', 1)).toBe(false)
    useLiveStore.getState().setLegal([giftCmd(20, 0, 'tarsonis', 1)], 1, 'p1')
    expect(liveAcceptsGrantedUnitDrop('nonsense', 'tarsonis', 1)).toBe(false)
  })
})

// `submitGrantedUnitPlacement` submits the server's own command VERBATIM — there is no payment and
// no field substitution at all, so "selection, not construction" is provable here by object
// identity rather than by a shape comparison. It deliberately does NOT route through
// `openConfirmFor` even though `PlayEventCard` carries an editable aspect: that would reopen the
// console panel's ResolutionEditor, the exact redirect this iteration exists to remove.
describe('submitGrantedUnitPlacement (iteration 11 M7)', () => {
  beforeEach(() => {
    useChooserStore.getState().close()
    useConsoleStore.setState({ activeSeat: 'p1', mapLive: true, pendingConfirm: null, open: false })
    useLiveStore.getState().clear()
    useLiveToastStore.setState({ toasts: [] })
    setLiveSession(null)
  })

  it('errors without submitting when there is no session', async () => {
    useLiveStore.getState().setLegal([giftCmd(20, 0, 'tarsonis', 1)], 1, 'p1')
    const out = await submitGrantedUnitPlacement(SCOUTING_PARTY_UI, 0, 'tarsonis', 1)
    expect(out.kind).toBe('error')
  })

  it('0 candidates → error + toast, and NOTHING is submitted', async () => {
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setLegal([giftCmd(20, 0, 'tarsonis', 1)], 1, 'p1')

    const out = await submitGrantedUnitPlacement(SCOUTING_PARTY_UI, 0, 'tarsonis', 3)

    expect(out.kind).toBe('error')
    expect(submit).not.toHaveBeenCalled()
    expect(useLiveToastStore.getState().toasts.length).toBeGreaterThan(0)
  })

  it('1 candidate → submits the OFFERED command by reference, with no console redirect', async () => {
    const offered = giftCmd(20, 1, 'tarsonis', 2)
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setLegal([giftCmd(20, 0, 'tarsonis', 2), offered], 1, 'p1')

    const out = await submitGrantedUnitPlacement(SCOUTING_PARTY_UI, 1, 'tarsonis', 2)

    expect(out.kind).toBe('ok')
    expect(submit).toHaveBeenCalledTimes(1)
    // `toBe`, not `toEqual`: the very command the server offered reaches the wire untouched.
    expect(submit.mock.calls[0]![0]).toBe(offered)
    expect(useConsoleStore.getState().pendingConfirm).toBeNull() // no openConfirmFor
    expect(useConsoleStore.getState().open).toBe(false) // and the panel never opened
  })

  it('>1 candidate (two batches carrying the same resolution) → the chooser, nothing submitted', async () => {
    const a = giftCmd(20, 0, 'tarsonis', 1)
    const b = giftCmd(20, 0, 'tarsonis', 1)
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setLegal([a, b], 1, 'p1')

    const out = await submitGrantedUnitPlacement(SCOUTING_PARTY_UI, 0, 'tarsonis', 1)

    expect(out.kind).toBe('error')
    expect(submit).not.toHaveBeenCalled()
    expect(useChooserStore.getState().request?.candidates).toEqual([a, b])
  })

  it('a REJECTED submit is returned and toasted — and nothing is rolled back, because nothing was taken', async () => {
    const offered = giftCmd(20, 0, 'tarsonis', 1)
    const rejection: Rejection = { code: 'ILLEGAL', message: 'nope' } as unknown as Rejection
    const { session, submit } = recordingSession({ ok: false, rejection } as unknown as SubmitResult)
    setLiveSession(session)
    useLiveStore.getState().setLegal([offered], 1, 'p1')

    const out = await submitGrantedUnitPlacement(SCOUTING_PARTY_UI, 0, 'tarsonis', 1)

    expect(submit).toHaveBeenCalledTimes(1)
    expect(out.kind).toBe('rejected')
    expect(useLiveToastStore.getState().toasts.length).toBeGreaterThan(0)
  })

  it('submitGrantedUnitDrop parses the payload id and forwards it; a malformed id sends nothing', () => {
    const offered = giftCmd(20, 0, 'tarsonis', 1)
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)
    useLiveStore.getState().setLegal([offered], 1, 'p1')

    submitGrantedUnitDrop('nonsense', 'tarsonis', 1)
    expect(submit).not.toHaveBeenCalled()

    submitGrantedUnitDrop(grantedUnitDropId(SCOUTING_PARTY_UI, 0), 'tarsonis', 1)
    expect(submit).toHaveBeenCalledTimes(1)
    expect(submit.mock.calls[0]![0]).toBe(offered)
  })
})

// ── Regrouping Step 8: submitEventCardOption (Iteration 11, M3, doc 01 §4.4) ─────────────────
// APPEND-ONLY section with its own import block — nothing above this line is touched.
import { submitEventCardOption } from './liveGestures'

describe('submitEventCardOption (iteration 11 M3) — the event-card console bypass, deliberately narrow', () => {
  beforeEach(() => {
    useConsoleStore.setState({ activeSeat: 'p1', mapLive: true, pendingConfirm: null, open: false })
    useLiveStore.getState().clear()
    useLiveToastStore.setState({ toasts: [] })
    setLiveSession(null)
  })

  it('submits an offered PlayEventCard verbatim, exactly once, WITHOUT touching the confirm mailbox', async () => {
    const offered = cmd({ '@type': 'PlayEventCard', player: 'p1', cards: [7], resolutions: [] })
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)

    await submitEventCardOption(offered)

    expect(submit).toHaveBeenCalledTimes(1)
    // The command the server offered, by identity — never a copy.
    expect(submit.mock.calls[0]![0]).toBe(offered)
    // `openConfirmFor` would have set BOTH of these. `PlayEventCard` carries
    // `editable: ['eventCardResolution']`, so `submitAndReport` WOULD have taken that branch —
    // which is exactly why this function exists (doc 01 §4.4).
    expect(commandTypeNeedsConfirm('PlayEventCard')).toBe(true)
    expect(useConsoleStore.getState().pendingConfirm).toBeNull()
    expect(useConsoleStore.getState().open).toBe(false)
  })

  it('submits an offered ResolveDrawnEventCard the same way (M4)', async () => {
    const offered = cmd({ '@type': 'ResolveDrawnEventCard', player: 'p1', card: 7, resolutions: [] })
    const { session, submit } = recordingSession({ ok: true, events: [] })
    setLiveSession(session)

    await submitEventCardOption(offered)

    expect(submit).toHaveBeenCalledTimes(1)
    expect(submit.mock.calls[0]![0]).toBe(offered)
    expect(useConsoleStore.getState().pendingConfirm).toBeNull()
  })

  it('THROWS on any command type outside the three in scope, so the bypass cannot be reused', async () => {
    for (const type of ['BuildUnit', 'PurchaseTechnology', 'DiscardCombatCards', 'Retreat', 'MoveUnit']) {
      const { session, submit } = recordingSession({ ok: true, events: [] })
      setLiveSession(session)
      await expect(submitEventCardOption(cmd({ '@type': type, player: 'p1' }))).rejects.toThrow(
        /not an event-card-play command/,
      )
      expect(submit).not.toHaveBeenCalled()
    }
  })

  it('a rejection surfaces through the ordinary LiveToasts path — no client-side pre-empt anywhere', async () => {
    // `Rejection.RecursiveEventCardResolutionMustBeResolvedFirst` and its two siblings are the
    // engine's to enforce (02-card-taxonomy.md §2); the UI never checks for them itself.
    const offered = cmd({ '@type': 'PlayEventCard', player: 'p1', cards: [7], resolutions: [] })
    const rejection = {
      '@kind': 'RecursiveEventCardResolutionMustBeResolvedFirst',
      rule: 'REGR-BG-140',
    } as unknown as Rejection
    const { session, submit } = recordingSession({ ok: false, rejection } as unknown as SubmitResult)
    setLiveSession(session)

    await submitEventCardOption(offered)

    expect(submit).toHaveBeenCalledTimes(1)
    expect(useLiveToastStore.getState().toasts.length).toBeGreaterThan(0)
    expect(useConsoleStore.getState().open).toBe(false)
  })

  it('does nothing (and does not throw) without a live session', async () => {
    await expect(
      submitEventCardOption(cmd({ '@type': 'DeclineEventCards', player: 'p1' })),
    ).resolves.toBeUndefined()
  })
})

// ── Iteration 12, M7 — Surprise Assault: RelocateUnitsChoice (doc
//    `.../iteration12/04-milestones.md` §2 Wave 3, `07-implementation-seams.md` §§1-3) ────────────
// APPEND-ONLY section — nothing above this line is touched. Unlike M2/M3's click-driven gestures
// (their own dedicated `.eventCardTargeting.test.tsx` files, exercising a REAL `pointerdown`+
// `click` per H1), this milestone adds no new DOM surface at all: the drag already reaches
// `submitUnitDrop` through `AreaMarkers.tsx`'s existing, untouched `onDrop`, so there is no new
// click/pointerdown surface for H1's rule to apply to. This exercises the matcher and the shared
// resolver directly, the same level `submitGrantedUnitPlacement`'s own tests (iteration 11 M7) do.

describe('submitUnitDrop — RelocateUnitsChoice (Iteration 12, M7 — Surprise Assault)', () => {
  const twoMemberGroup = { kind: 'unitGroup', id: 'ug-tarsonis-a0-p1' }

  /** One legal `PlayEventCard` offering to relocate `units` to `(planet, areaIndex)`. */
  const relocate = (units: UnitId[], planet: string, areaIndex: number) =>
    cmd({
      '@type': 'PlayEventCard',
      player: 'p1',
      cards: [7],
      resolutions: [{ key: 7, value: { '@kind': 'RelocateUnitsChoice', units, planet, areaIndex } }],
    })

  beforeEach(() => {
    useChooserStore.getState().close()
    useConsoleStore.setState({ activeSeat: 'p1', mapLive: true, pendingConfirm: null, open: false })
    useLiveStore.getState().clear()
    setLiveSession(null)
    useLiveStore.getState().setProjection(
      {} as unknown as WirePlayerView,
      index({ unitsByGroup: new Map([['ug-tarsonis-a0-p1', [u('marine', 0), u('marine', 1)]]]) }),
    )
  })

  it("drag ≤2 units onto the offered destination area — the composed command reaches the console's Confirm mailbox", () => {
    // The server offered a relocation naming marine 0 only; the drag names the WHOLE two-unit
    // group sitting at that spot, and `matchRelocateUnitsDrop` rewrites `units` wholesale to it.
    const offered = relocate([u('marine', 0)], 'tarsonis', 1)
    useLiveStore.getState().setLegal([offered], 1, 'p1')

    submitUnitDrop(twoMemberGroup, 'tarsonis', 1)

    // `PlayEventCard` carries `editable: ['eventCardResolution']`, so a lone resolved candidate
    // reaches `submitAndReport`'s existing `commandTypeNeedsConfirm` branch — the console's own,
    // already-shipped `ResolutionEditor`/Confirm control finishes the submit from here, exactly
    // like an ordinary editable BuildUnit reaching the mailbox.
    expect(commandTypeNeedsConfirm('PlayEventCard')).toBe(true)
    const pending = useConsoleStore.getState().pendingConfirm as unknown as {
      '@type': string
      resolutions: { key: number; value: { units: UnitId[] } }[]
    } | null
    expect(pending).not.toBeNull()
    expect(pending?.['@type']).toBe('PlayEventCard')
    // The dragged ≤2 units, not the server's own offered subset — the composed-submit rewrite.
    expect(pending?.resolutions[0]?.value.units).toEqual([u('marine', 0), u('marine', 1)])
    expect(useChooserStore.getState().request).toBeNull() // exactly one candidate — no chooser
  })

  it('liveAcceptsUnitDrop agrees with the drop — the same matcher list drives the hover highlight (hookup guide §5.2)', () => {
    const offered = relocate([u('marine', 0)], 'tarsonis', 1)
    useLiveStore.getState().setLegal([offered], 1, 'p1')

    expect(liveAcceptsUnitDrop(twoMemberGroup, 'tarsonis', 1)).toBe(true)
    expect(liveAcceptsUnitDrop(twoMemberGroup, 'tarsonis', 2)).toBe(false)
    expect(unitDropCandidates(twoMemberGroup, 'tarsonis', 1)).toHaveLength(1)
  })

  it('is disjoint from Move at the resolver level too — offering both yields the chooser, never a merge', () => {
    const move = cmd({ '@type': 'MoveUnit', player: 'p1', unit: u('marine', 0), destAreaIndex: 1 })
    const offered = relocate([u('marine', 0)], 'tarsonis', 1)
    useLiveStore.getState().setLegal([move, offered], 1, 'p1')

    submitUnitDrop(twoMemberGroup, 'tarsonis', 1)

    const request = useChooserStore.getState().request
    expect(request?.candidates).toHaveLength(2)
    expect(request?.candidates.map((c) => c['@type']).sort()).toEqual(['MoveUnit', 'PlayEventCard'])
  })
})
