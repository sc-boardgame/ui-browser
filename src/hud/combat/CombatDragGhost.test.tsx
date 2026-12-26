// @vitest-environment jsdom
/**
 * CombatDragGhost.test.tsx — milestone D.3 (doc 04 §2/§4, doc 07 §3's acceptance list), extended by
 * **K.3** (wave 2, doc 10 §2.10) for the card-drag half and by **B.3** (iteration 9, doc 01 §C.3)
 * for the live gate.
 *
 * `@react-three/fiber` is mocked the way `CombatCameraRig.test.tsx` established: `useFrame` CAPTURES
 * the callback so the test can invoke it on demand, and `useThree` resolves a selector against a
 * fixed fake `{ size, gl }` — not the no-op `useFrame: () => {}` mock other tests use, which can't
 * prove anything about what the callback DOES.
 *
 * `scene/map/tokens/UnitModel` is mocked at the module boundary (the `CombatUnitSlots.test.tsx`
 * technique) so the real per-unit `modelUrl`/`color`/`scale` resolution is directly assertable.
 * `hud/common/CardMarker` is deliberately NOT mocked — the card-ghost tests mount the REAL component
 * (`CombatCardSlots.test.tsx`'s own established pattern) and inspect the resulting `<group>`/`<mesh>`/
 * `<planeGeometry>` DOM structure directly, which is what lets the H8 regression (a re-derived
 * rotation, or `rotationY` passed straight through) actually fail a test rather than passing by luck.
 *
 * Per the milestone brief: no partial `vi.mock` of `combatSceneLayout`/`combatDrop`/`combatPan`/
 * `combatModel`/`combatCardGeometry` — every table, candidate list, ground point and rotation below
 * comes from the REAL modules, so a frame's resulting `hoveredSlotId` (or a rendered rotation) is
 * checked against what those real functions actually compute, never a hand-typed literal.
 *
 * **B.3 adds one more mock, of `../../live/liveGestures`, via the `importOriginal` spread pattern**
 * (`BattleAreaMarker.test.tsx`'s own technique) — every export stays real EXCEPT
 * `combatAcceptsUnitDrop`, which is wrapped `vi.fn(actual.combatAcceptsUnitDrop)`: a SPY that still
 * *delegates to the real implementation*, never a faked return value. This is not the "partial
 * mock" the paragraph above forbids (which is about faking geometry/legality so a test can't prove
 * wiring) — it changes no computed output at all, it only lets a test observe WHICH function
 * object the per-frame hit test actually invoked as `gate`. Because `vi.mock` replaces the module
 * for every importer in this test run, the component's own `import { combatAcceptsUnitDrop } from
 * '../../live/liveGestures'` resolves to this exact same spy, so `vi.mocked(combatAcceptsUnitDrop)`
 * below is a direct window onto what the component's `useFrame` closure passed to
 * `candidateSlotsFor` — the referential-identity half of the highlight invariant (this file's own
 * header, "The highlight invariant") that a purely behavioral test cannot distinguish from two
 * separately-implemented, coincidentally-agreeing gates.
 */
import { useState } from 'react'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { readFileSync } from 'fs'
import { resolve } from 'path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

interface FakeSize {
  width: number
  height: number
}
interface FakeGl {
  domElement: { getBoundingClientRect: () => { left: number; top: number; width: number; height: number } }
}
let capturedFrameCallback: (() => void) | null = null
let fakeSize: FakeSize = { width: 800, height: 450 }
let fakeGl: FakeGl = {
  domElement: { getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 450 }) },
}

vi.mock('@react-three/fiber', () => ({
  useThree: (selector: (state: { size: FakeSize; gl: FakeGl }) => unknown) =>
    selector({ size: fakeSize, gl: fakeGl }),
  useFrame: (cb: () => void) => {
    capturedFrameCallback = cb
  },
}))

interface CapturedModel {
  modelUrl: string
  color: string
  scale?: number
}
let capturedModels: CapturedModel[] = []
vi.mock('../../scene/map/tokens/UnitModel', () => ({
  UnitModel: (props: CapturedModel) => {
    capturedModels.push({ modelUrl: props.modelUrl, color: props.color, scale: props.scale })
    return <div className="test-unit-model-stub" data-model-url={props.modelUrl} />
  },
}))

// [Iteration 9, B.3] See this file's header for why this is a delegating SPY, not a partial mock.
vi.mock('../../live/liveGestures', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../live/liveGestures')>()
  return { ...actual, combatAcceptsUnitDrop: vi.fn(actual.combatAcceptsUnitDrop) }
})

import { unitModelFor } from '../../scene/map/tokens/unitModelFor'
import type { CardId } from '../../engine/types'
import { EMPTY_COMBAT_STATE, useCombatStore } from '../../state/combatStore'
import { canDropUnitOn, combatLayoutInput } from '../../state/combatModel'
import { useCombatDragStore } from './combatDragStore'
import { setCombatPointer } from './combatDragPointer'
import { setCombatPanLimit, setCombatPanX } from './combatPan'
import { candidateSlotsFor } from './combatDrop'
import {
  CARD_W,
  combatSlots,
  combatGroundPoint,
  nearestSlot,
  COMBAT_SNAP_RADIUS,
  COMBAT_UNIT_SCALE,
} from './combatSceneLayout'
import { cardSpin } from './combatCardGeometry'
import { CombatDragGhost } from './CombatDragGhost'
import type { CombatDragPayload, CombatSlotTable, CombatState, CombatUnit } from './combatTypes'
import { combatAcceptsUnitDrop } from '../../live/liveGestures'
import { useConsoleStore } from '../../console/consoleStore'
import { useLiveStore } from '../../live/liveStore'
import type { ProjectionIndex } from '../../live/projection/projectView'
import { PLANET_ID_MAPPING } from '../../live/projection/planetIdMap'
import type { Command, UnitId } from 'sc-console/core'

/** An aspect wide enough that nothing has to move closer together. */
const ROOMY = 8

const VIEWER = 'p-viewer'
const OPPONENT = 'p-opponent'

function unit(id: string, owner: string, unitDefId: string, race: CombatUnit['race']): CombatUnit {
  return { id, owner, unitDefId, race, assist: false }
}

const V_SUPPORT = unit('v-support', VIEWER, 'siegetank', 'terran')

const EMPTY_CARDS = { standard: null, reinforcement: null, standardFromDeck: false, faceUp: false }

/** One row, one pre-placed viewer supporter (the unit in flight), the acting side's own
 *  `ASSIGN_SUPPORT` turn — `awaiting: 'DEFENDER'` resolves to the viewer (`defender === viewer`
 *  below), matching `V_SUPPORT`'s own ownership so `canDropUnitOn` offers its support candidate. */
function battleWithOneRow(): CombatState {
  return {
    ...EMPTY_COMBAT_STATE,
    open: true,
    attacker: OPPONENT,
    defender: VIEWER,
    viewer: VIEWER,
    step: 'ASSIGN_SUPPORT',
    awaiting: 'DEFENDER',
    units: { [V_SUPPORT.id]: V_SUPPORT },
    staging: { viewer: [], opponent: [] },
    skirmishes: [
      {
        attackerUnit: 'o-front',
        defenderUnit: 'v-front',
        supportingUnits: [V_SUPPORT.id],
        attackerCards: EMPTY_CARDS,
        defenderCards: EMPTY_CARDS,
      },
    ],
  }
}

/** `PLACE_COMBAT_CARDS`, the viewer's own turn (same `awaiting: 'DEFENDER'` -> viewer mapping as
 *  above) — the fixture the card-ghost tests drag against. */
function battleForCardPlacement(): CombatState {
  return {
    ...EMPTY_COMBAT_STATE,
    open: true,
    attacker: OPPONENT,
    defender: VIEWER,
    viewer: VIEWER,
    step: 'PLACE_COMBAT_CARDS',
    awaiting: 'DEFENDER',
    units: {},
    staging: { viewer: [], opponent: [] },
    skirmishes: [
      {
        attackerUnit: 'o-front',
        defenderUnit: 'v-front',
        supportingUnits: [],
        attackerCards: EMPTY_CARDS,
        defenderCards: EMPTY_CARDS,
      },
    ],
  }
}

const PAYLOAD: CombatDragPayload = {
  kind: 'combatUnit',
  unitId: V_SUPPORT.id,
  from: { kind: 'support', row: 0 },
  unitDefId: V_SUPPORT.unitDefId,
  color: '#4477ff',
}

const CARD_PAYLOAD: CombatDragPayload = {
  kind: 'combatCard',
  cardId: 1 as CardId,
  from: { kind: 'hand' },
  art: '/assets/cards/card-1.png',
  color: '#22aa88',
}

const DISTANCE = 7.2
const field = (): CombatSlotTable => ({
  ...combatSlots(combatLayoutInput(useCombatStore.getState()), 800 / 450),
  distance: DISTANCE,
})

let container: HTMLDivElement
let root: Root | null = null

function mount(): void {
  act(() => {
    root = createRoot(container)
    root.render(<CombatDragGhost table={field()} />)
  })
}

/** Comma-joined array attributes (`position`, `rotation`), the pattern this whole suite family
 *  established for reading `react-dom`-serialized THREE props back out — see
 *  `CombatCardSlots.test.tsx`'s identical helper. */
function floats(attr: string | null): number[] {
  return (attr ?? '').split(',').map(Number)
}

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  capturedFrameCallback = null
  capturedModels = []
  fakeSize = { width: 800, height: 450 }
  fakeGl = { domElement: { getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 450 }) } }
  useCombatStore.setState(EMPTY_COMBAT_STATE)
  useCombatDragStore.setState({ dragging: false, payload: null, hoveredSlotId: null })
  setCombatPanLimit(0)
  setCombatPanX(0)
  setCombatPointer(0, 0)
})

afterEach(() => {
  if (root) {
    const r = root
    act(() => r.unmount())
    root = null
  }
  container.remove()
  useCombatStore.setState(EMPTY_COMBAT_STATE)
  useCombatDragStore.setState({ dragging: false, payload: null, hoveredSlotId: null })
  setCombatPanLimit(0)
  setCombatPanX(0)
})

describe('CombatDragGhost — nothing renders when no drag is running', () => {
  it('dragging: false renders no model, even with a stale UNIT payload left over', () => {
    useCombatStore.setState(battleWithOneRow())
    useCombatDragStore.setState({ dragging: false, payload: PAYLOAD, hoveredSlotId: null })
    mount()
    expect(capturedModels.length).toBe(0)
  })

  it('dragging: false renders no CardMarker either, with a stale CARD payload left over', () => {
    useCombatStore.setState(battleForCardPlacement())
    useCombatDragStore.setState({ dragging: false, payload: CARD_PAYLOAD, hoveredSlotId: null })
    mount()
    expect(container.querySelectorAll('group').length).toBe(0)
  })
})

describe('CombatDragGhost — the dragged unit is represented at all times during a drag (H4 reuse)', () => {
  it('renders the real UnitModel, resolved through unitModelFor from the STORE unit\'s own race, with the payload\'s own colour', () => {
    useCombatStore.setState(battleWithOneRow())
    useCombatDragStore.setState({ dragging: true, payload: PAYLOAD, hoveredSlotId: null })
    mount()
    expect(capturedModels.length).toBe(1)
    const expected = unitModelFor(PAYLOAD.unitDefId, V_SUPPORT.race)
    expect(capturedModels[0].modelUrl).toBe(expected.url)
    expect(capturedModels[0].color).toBe(PAYLOAD.color)
    expect(capturedModels[0].scale).toBe(expected.scale * COMBAT_UNIT_SCALE)
  })

  it('never throws even if the dragged unit id has gone dangling (defensive race fallback)', () => {
    // The battle itself stays internally consistent (V_SUPPORT is still a real row supporter, so
    // `supportersBySide` — called by this component's own layout derivation — never throws); the
    // PAYLOAD instead references a unit id absent from `units` entirely, which is the actual shape
    // of "dangling id" this component defends against: `combat.units[payload.unitId]` resolving to
    // `undefined` for the RACE lookup.
    useCombatStore.setState(battleWithOneRow())
    const danglingPayload: CombatDragPayload = {
      kind: 'combatUnit',
      unitId: 'no-such-unit',
      from: { kind: 'staging' },
      unitDefId: 'marine',
      color: '#ff00ff',
    }
    useCombatDragStore.setState({ dragging: true, payload: danglingPayload, hoveredSlotId: null })
    expect(() => mount()).not.toThrow()
    expect(capturedModels.length).toBe(1)
    // FALLBACK_RACE ('terran') is what resolves the model when the unit can't be found.
    expect(capturedModels[0].modelUrl).toBe(unitModelFor('marine', 'terran').url)
  })
})

describe('CombatDragGhost — the dragged CARD is represented at all times during a drag (K.3, H4 reuse)', () => {
  it('renders the real CardMarker (group > group > mesh > planeGeometry), never a hand-rolled equivalent', () => {
    useCombatStore.setState(battleForCardPlacement())
    useCombatDragStore.setState({ dragging: true, payload: CARD_PAYLOAD, hoveredSlotId: null })
    mount()

    // No UNIT model at all for a card drag.
    expect(capturedModels.length).toBe(0)

    // Two nested <group>s: this file's own H8 wrapper (outer), CardMarker's own (inner).
    const groups = Array.from(container.querySelectorAll('group'))
    expect(groups.length).toBe(2)
    const [, inner] = groups

    expect(container.querySelector('mesh')).not.toBeNull()
    expect(container.querySelector('planegeometry')).not.toBeNull()
    expect(floats(container.querySelector('planegeometry')!.getAttribute('args'))[0]).toBe(CARD_W)

    // `CardMarker` itself receives NEITHER `position` NOR `rotationY` from this file — its own inner
    // group has no `position` attribute at all and its `rotation` is the fixed `[-Math.PI/2, 0, 0]`
    // (H8's own regression guard, mirrored from `CombatCardSlots.test.tsx`).
    expect(inner.getAttribute('position')).toBeNull()
    expect(floats(inner.getAttribute('rotation'))).toEqual([-Math.PI / 2, 0, 0])
  })

  it('the outer wrapper\'s in-plane rotation is EXACTLY cardSpin(acting side) — reused, not re-derived (H8)', () => {
    const s = battleForCardPlacement()
    useCombatStore.setState(s)
    useCombatDragStore.setState({ dragging: true, payload: CARD_PAYLOAD, hoveredSlotId: null })
    mount()

    const outer = container.querySelector('group')!
    const [rx, ry, rz] = floats(outer.getAttribute('rotation'))
    expect(rx).toBe(0)
    expect(rz).toBe(0)
    // `awaiting: 'DEFENDER'` + `defender === viewer` above resolves the acting screen side to
    // 'viewer' (`actingSide`, `state/combatModel.ts`) — computed live, never assumed.
    expect(ry).toBeCloseTo(cardSpin('viewer'), 10)
  })

  it('reuses cardSpin from combatCardGeometry rather than re-deriving a rotation formula (structural H8 guard)', () => {
    const src = readFileSync(resolve(__dirname, 'CombatDragGhost.tsx'), 'utf8')
    // `cardSpin` is imported from the frozen `combatCardGeometry.ts` and called directly...
    expect(src).toMatch(/import\s*\{[^}]*\bcardSpin\b[^}]*\}\s*from\s*'\.\/combatCardGeometry'/)
    expect(src).toMatch(/cardSpin\(side\)/)
    // ...and `sideSign` (the one building block `cardSpin`'s own formula is made of) is never
    // imported here at all, so this file has no way to re-derive the formula even by accident.
    expect(src).not.toMatch(/sideSign/)
  })
})

describe('CombatDragGhost — the per-frame hit test (doc 04 §4, D.1\'s header)', () => {
  it('a pointer at screen-CENTRE grounds to exactly (panX, 0, COMBAT_AIM_Z) — set panX onto a real candidate and the frame reports it hovered', () => {
    const s = battleWithOneRow()
    useCombatStore.setState(s)
    useCombatDragStore.setState({ dragging: true, payload: PAYLOAD, hoveredSlotId: null })
    mount()
    expect(capturedFrameCallback).not.toBeNull()

    const table = combatSlots({ rowCount: 1, supportCounts: { viewer: [1], opponent: [0] } }, ROOMY)
    const candidate = candidateSlotsFor(PAYLOAD, table, s, (u, s2) => canDropUnitOn(s, u, s2))[0] // sk0-viewer-support-1, x = 1.55

    // Screen-centre's ground point is EXACTLY (panX, 0, COMBAT_AIM_Z) for any distance (ndcX=ndcY=0
    // puts the ray straight down `forward`, which by construction points at the aim target) — so
    // parking panX on the candidate's own x lands the hit deterministically, with no hand-guessed
    // pointer coordinates.
    setCombatPanLimit(10)
    setCombatPanX(candidate.position[0])
    setCombatPointer(400, 225) // rect is 800x450 at (0,0) — (400,225) is dead centre

    act(() => capturedFrameCallback!())

    expect(useCombatDragStore.getState().hoveredSlotId).toBe(candidate.id)
  })

  it('a pointer far from every candidate reports hoveredSlotId: null (a miss)', () => {
    useCombatStore.setState(battleWithOneRow())
    useCombatDragStore.setState({ dragging: true, payload: PAYLOAD, hoveredSlotId: 'stale-id' })
    mount()
    setCombatPanLimit(0)
    setCombatPanX(0)
    setCombatPointer(400, 225) // centre -> ground (0, 0, COMBAT_AIM_Z), far from any candidate
    act(() => capturedFrameCallback!())
    expect(useCombatDragStore.getState().hoveredSlotId).toBeNull()
  })

  it('normalizes the pointer against the CANVAS RECT, not raw window coordinates (a non-zero rect offset)', () => {
    fakeGl = { domElement: { getBoundingClientRect: () => ({ left: 100, top: 50, width: 800, height: 450 }) } }
    const s = battleWithOneRow()
    useCombatStore.setState(s)
    useCombatDragStore.setState({ dragging: true, payload: PAYLOAD, hoveredSlotId: null })
    mount()

    const table = combatSlots({ rowCount: 1, supportCounts: { viewer: [1], opponent: [0] } }, ROOMY)
    const candidate = candidateSlotsFor(PAYLOAD, table, s, (u, s2) => canDropUnitOn(s, u, s2))[0]
    setCombatPanLimit(10)
    setCombatPanX(candidate.position[0])
    // Canvas-relative centre is (400, 225); with the rect offset above, the CLIENT coordinate that
    // lands there is (100 + 400, 50 + 225).
    setCombatPointer(500, 275)

    act(() => capturedFrameCallback!())
    expect(useCombatDragStore.getState().hoveredSlotId).toBe(candidate.id)
  })

  it('matches combatGroundPoint/nearestSlot exactly for an arbitrary off-centre pointer (wiring, not a re-implementation)', () => {
    const s = battleWithOneRow()
    useCombatStore.setState(s)
    useCombatDragStore.setState({ dragging: true, payload: PAYLOAD, hoveredSlotId: null })
    mount()
    setCombatPanLimit(10)
    setCombatPanX(2)
    setCombatPointer(650, 100)

    act(() => capturedFrameCallback!())

    const table = combatSlots({ rowCount: 1, supportCounts: { viewer: [1], opponent: [0] } }, ROOMY)
    const candidates = candidateSlotsFor(PAYLOAD, table, s, (u, s2) => canDropUnitOn(s, u, s2))
    const x = 650 / 800
    const y = 100 / 450
    const aspect = 800 / 450
    const ground = combatGroundPoint(x, y, aspect, 2, DISTANCE)
    const expected = nearestSlot({ x: ground[0], z: ground[2] }, candidates, COMBAT_SNAP_RADIUS)
    expect(useCombatDragStore.getState().hoveredSlotId).toBe(expected?.id ?? null)
  })

  it('a CARD drag hit-tests against PLACE_COMBAT_CARDS candidates (the acting side\'s card slots), same mechanism', () => {
    const s = battleForCardPlacement()
    useCombatStore.setState(s)
    useCombatDragStore.setState({ dragging: true, payload: CARD_PAYLOAD, hoveredSlotId: null })
    mount()
    expect(capturedFrameCallback).not.toBeNull()

    const table = combatSlots({ rowCount: 1, supportCounts: { viewer: [0], opponent: [0] } }, ROOMY)
    const candidates = candidateSlotsFor(CARD_PAYLOAD, table, s, (u, s2) => canDropUnitOn(s, u, s2))
    expect(candidates.length).toBeGreaterThan(0) // sanity: PLACE_COMBAT_CARDS offers card slots
    const candidate = candidates[0]

    setCombatPanLimit(10)
    setCombatPanX(candidate.position[0])
    setCombatPointer(400, 225)

    act(() => capturedFrameCallback!())

    expect(useCombatDragStore.getState().hoveredSlotId).toBe(candidate.id)
  })
})

describe('CombatDragGhost — no setState in useFrame (hookup guide §1.8)', () => {
  it('driving the frame callback across several distinct pointer/pan values never re-renders the parent tree', () => {
    const s = battleWithOneRow()
    useCombatStore.setState(s)
    useCombatDragStore.setState({ dragging: true, payload: PAYLOAD, hoveredSlotId: null })
    setCombatPanLimit(10)

    let renderCount = 0
    function Probe() {
      const [table] = useState(field)
      renderCount++
      return <CombatDragGhost table={table} />
    }

    act(() => {
      root = createRoot(container)
      root.render(<Probe />)
    })
    const countAfterMount = renderCount
    expect(capturedFrameCallback).not.toBeNull()

    const table = combatSlots({ rowCount: 1, supportCounts: { viewer: [1], opponent: [0] } }, ROOMY)
    const candidate = candidateSlotsFor(PAYLOAD, table, s, (u, s2) => canDropUnitOn(s, u, s2))[0]

    // Sweep panX so hoveredSlotId flips real-id -> null -> real-id -> null across frames — the exact
    // case that would re-render if `setHoveredSlotId` weren't a no-op-when-unchanged guard AND if
    // this component read `hoveredSlotId` back (it doesn't; it only writes it).
    for (const panX of [candidate.position[0], 0, candidate.position[0], candidate.position[0], 0]) {
      setCombatPanX(panX)
      setCombatPointer(400, 225)
      act(() => capturedFrameCallback!())
    }

    expect(renderCount).toBe(countAfterMount)
  })
})

// ── Iteration 9, milestone B.3 — the live gate, and the highlight invariant (doc 01 §C.3, hookup
// guide §5.2) — APPEND-ONLY section, own fixtures, nothing above this line touched. ─────────────

const B3_SEAT = 'p1'
/** The wire `UnitId` `combatWireUnit('v-support')` resolves to once `index.battle` carries the
 *  mapping below — arbitrary but stable, mirroring `liveGestures.test.ts`'s own `SUPPORTER_UNIT`
 *  fixture shape. */
const B3_WIRE_UNIT: UnitId = { owner: B3_SEAT, type: 'terran_ghost', index: 3 }

const b3Cmd = (o: Record<string, unknown>): Command => o as unknown as Command

function b3Index(): ProjectionIndex {
  return {
    unitsByGroup: new Map(),
    uiRouteByRouteId: new Map(),
    routeIdByUiRoute: new Map(),
    planetIdMap: PLANET_ID_MAPPING,
    layout: {} as ProjectionIndex['layout'],
    resourceCardIdByUiId: new Map(),
    baseIdByUiBase: new Map(),
    transportIdByUiMarker: new Map(),
    battle: { unitIdByCombatUnitId: new Map([[V_SUPPORT.id, B3_WIRE_UNIT]]) },
  }
}

/** Live mode, `V_SUPPORT` wired to `B3_WIRE_UNIT`, and `legal` set to whatever the caller wants
 *  `combatAcceptsUnitDrop`'s ASSIGN_SUPPORT branch to see. Mirrors `CombatViewport.test.tsx`'s own
 *  `seedLiveBattle`. */
function seedB3Live(legal: Command[]): void {
  useConsoleStore.setState({ activeSeat: B3_SEAT, mapLive: true })
  useLiveStore.getState().setProjection({} as never, b3Index())
  useLiveStore.getState().setLegal(legal, 1, B3_SEAT)
}

function resetB3Live(): void {
  useConsoleStore.setState({ activeSeat: null, mapLive: true })
  useLiveStore.getState().clear()
}

const B3_ASSIGN_SUPPORT_LEGAL: Command = b3Cmd({
  '@type': 'AssignSupport',
  player: B3_SEAT,
  order: 'o1',
  supportingUnit: B3_WIRE_UNIT,
  skirmishIndex: 0,
})

describe('CombatDragGhost — B.3, the live gate is combatAcceptsUnitDrop (doc 01 §C.3)', () => {
  afterEach(resetB3Live)

  it('a slot mock mode would accept is a MISS in live mode when `legal` names no matching AssignSupport (genuine wiring, not a fallback to mock rules)', () => {
    const s = battleWithOneRow()
    useCombatStore.setState(s)
    useCombatDragStore.setState({ dragging: true, payload: PAYLOAD, hoveredSlotId: null })
    seedB3Live([]) // no AssignSupport at all — combatAcceptsUnitDrop must refuse every slot
    mount()

    const table = combatSlots({ rowCount: 1, supportCounts: { viewer: [1], opponent: [0] } }, ROOMY)
    // Sanity: MOCK mode's own gate finds a real candidate here (the existing suite already proves
    // this exact geometry works under `canDropUnitOn`) — so a null result below can only be the
    // live gate refusing it, never "there was nothing there anyway".
    const mockCandidate = candidateSlotsFor(PAYLOAD, table, s, (u, s2) => canDropUnitOn(s, u, s2))[0]
    expect(mockCandidate).toBeDefined()

    setCombatPanLimit(10)
    setCombatPanX(mockCandidate.position[0])
    setCombatPointer(400, 225) // dead centre, same trick the mock-mode test above uses

    act(() => capturedFrameCallback!())

    expect(useCombatDragStore.getState().hoveredSlotId).toBeNull()
    expect(vi.mocked(combatAcceptsUnitDrop)).toHaveBeenCalled()
  })

  it('the SAME slot IS a hit once `legal` actually names the matching AssignSupport (the live gate genuinely decides, not merely always refuses)', () => {
    const s = battleWithOneRow()
    useCombatStore.setState(s)
    useCombatDragStore.setState({ dragging: true, payload: PAYLOAD, hoveredSlotId: null })
    seedB3Live([B3_ASSIGN_SUPPORT_LEGAL])
    mount()

    const table = combatSlots({ rowCount: 1, supportCounts: { viewer: [1], opponent: [0] } }, ROOMY)
    const mockCandidate = candidateSlotsFor(PAYLOAD, table, s, (u, s2) => canDropUnitOn(s, u, s2))[0]

    setCombatPanLimit(10)
    setCombatPanX(mockCandidate.position[0])
    setCombatPointer(400, 225)

    act(() => capturedFrameCallback!())

    // The live candidate set is computed independently here, straight off `combatAcceptsUnitDrop`
    // itself (`vi.mocked(...).getMockImplementation()` is the same real function the spy wraps),
    // never a hand-typed expectation — mirroring how every mock-mode test above checks against the
    // real `candidateSlotsFor`, not a literal.
    const liveCandidate = candidateSlotsFor(
      PAYLOAD,
      table,
      s,
      vi.mocked(combatAcceptsUnitDrop).getMockImplementation()!,
    )[0]
    expect(liveCandidate).toBeDefined()
    expect(useCombatDragStore.getState().hoveredSlotId).toBe(liveCandidate.id)
  })

  it('structural: the live branch passes combatAcceptsUnitDrop BY REFERENCE, never re-wrapped in a new closure', () => {
    const src = readFileSync(resolve(__dirname, 'CombatDragGhost.tsx'), 'utf8')
    // Comments stripped first — this file's own header PROSE discusses the forbidden wrapped shape
    // as a cautionary example (`(u, s) => combatAcceptsUnitDrop(u, s)`), which would otherwise
    // false-positive the negative check below.
    const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')
    expect(code).toMatch(
      /import\s*\{[^}]*\bcombatAcceptsUnitDrop\b[^}]*\}\s*from\s*'\.\.\/\.\.\/live\/liveGestures'/,
    )
    // The ternary's consequent is the bare identifier, not a call...
    expect(code).toMatch(/liveModeActive\(\)\s*\?\s*combatAcceptsUnitDrop\s*:/)
    // ...and nowhere in the CODE is it wrapped in a delegating arrow function, which would create a
    // NEW function object every time and defeat the referential-identity invariant even though it
    // would behave identically.
    expect(code).not.toMatch(/=>\s*combatAcceptsUnitDrop\(/)
  })
})
