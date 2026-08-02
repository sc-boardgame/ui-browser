// @vitest-environment jsdom
/**
 * CombatDragGhost.test.tsx — milestone D.3 (doc 04 §2/§4, doc 07 §3's acceptance list).
 *
 * `@react-three/fiber` is mocked the way `CombatCameraRig.test.tsx` established: `useFrame` CAPTURES
 * the callback so the test can invoke it on demand, and `useThree` resolves a selector against a
 * fixed fake `{ size, gl }` — not the no-op `useFrame: () => {}` mock other tests use, which can't
 * prove anything about what the callback DOES.
 *
 * `scene/map/tokens/UnitModel` is mocked at the module boundary (the `CombatUnitSlots.test.tsx`
 * technique) so the real per-unit `modelUrl`/`color`/`scale` resolution is directly assertable.
 *
 * Per the milestone brief: no partial `vi.mock` of `combatSceneLayout`/`combatDrop`/`combatPan` —
 * every table, candidate list and ground point below comes from the REAL modules, so a frame's
 * resulting `hoveredSlotId` is checked against what those real functions actually compute, never a
 * hand-typed literal.
 */
import { useState } from 'react'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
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

import { unitModelFor } from '../../scene/map/tokens/unitModelFor'
import { EMPTY_COMBAT_STATE, useCombatStore } from '../../state/combatStore'
import { useCombatDragStore } from './combatDragStore'
import { setCombatPointer } from './combatDragPointer'
import { setCombatPanLimit, setCombatPanX } from './combatPan'
import { candidateSlotsFor } from './combatDrop'
import { combatSlots, combatGroundPoint, nearestSlot, COMBAT_SNAP_RADIUS, COMBAT_UNIT_SCALE } from './combatSceneLayout'
import { CombatDragGhost } from './CombatDragGhost'
import type { CombatDragPayload, CombatState, CombatUnit } from './combatTypes'

const VIEWER = 'p-viewer'
const OPPONENT = 'p-opponent'

function unit(id: string, owner: string, unitDefId: string, race: CombatUnit['race']): CombatUnit {
  return { id, owner, unitDefId, race, assist: false }
}

const V_SUPPORT = unit('v-support', VIEWER, 'siegetank', 'terran')

function battleWithOneRow(): CombatState {
  return {
    ...EMPTY_COMBAT_STATE,
    open: true,
    attacker: OPPONENT,
    defender: VIEWER,
    viewer: VIEWER,
    units: { [V_SUPPORT.id]: V_SUPPORT },
    staging: { viewer: [], opponent: [] },
    skirmishes: [
      {
        attackerUnit: 'o-front',
        defenderUnit: 'v-front',
        supportingUnits: [V_SUPPORT.id],
        attackerCards: { standard: null, reinforcement: null, standardFromDeck: false, faceUp: false },
        defenderCards: { standard: null, reinforcement: null, standardFromDeck: false, faceUp: false },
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

const DISTANCE = 7.2

let container: HTMLDivElement
let root: Root | null = null

function mount(): void {
  act(() => {
    root = createRoot(container)
    root.render(<CombatDragGhost distance={DISTANCE} />)
  })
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
  it('dragging: false renders no model, even with a stale payload left over', () => {
    useCombatStore.setState(battleWithOneRow())
    useCombatDragStore.setState({ dragging: false, payload: PAYLOAD, hoveredSlotId: null })
    mount()
    expect(capturedModels.length).toBe(0)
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

describe('CombatDragGhost — the per-frame hit test (doc 04 §4, D.1\'s header)', () => {
  it('a pointer at screen-CENTRE grounds to exactly (panX, 0, COMBAT_AIM_Z) — set panX onto a real candidate and the frame reports it hovered', () => {
    useCombatStore.setState(battleWithOneRow())
    useCombatDragStore.setState({ dragging: true, payload: PAYLOAD, hoveredSlotId: null })
    mount()
    expect(capturedFrameCallback).not.toBeNull()

    const table = combatSlots({ rowCount: 1, supportCounts: { viewer: [1], opponent: [0] } })
    const candidate = candidateSlotsFor(PAYLOAD, table)[0] // sk0-viewer-support-1, x = 1.55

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
    useCombatStore.setState(battleWithOneRow())
    useCombatDragStore.setState({ dragging: true, payload: PAYLOAD, hoveredSlotId: null })
    mount()

    const table = combatSlots({ rowCount: 1, supportCounts: { viewer: [1], opponent: [0] } })
    const candidate = candidateSlotsFor(PAYLOAD, table)[0]
    setCombatPanLimit(10)
    setCombatPanX(candidate.position[0])
    // Canvas-relative centre is (400, 225); with the rect offset above, the CLIENT coordinate that
    // lands there is (100 + 400, 50 + 225).
    setCombatPointer(500, 275)

    act(() => capturedFrameCallback!())
    expect(useCombatDragStore.getState().hoveredSlotId).toBe(candidate.id)
  })

  it('matches combatGroundPoint/nearestSlot exactly for an arbitrary off-centre pointer (wiring, not a re-implementation)', () => {
    useCombatStore.setState(battleWithOneRow())
    useCombatDragStore.setState({ dragging: true, payload: PAYLOAD, hoveredSlotId: null })
    mount()
    setCombatPanLimit(10)
    setCombatPanX(2)
    setCombatPointer(650, 100)

    act(() => capturedFrameCallback!())

    const table = combatSlots({ rowCount: 1, supportCounts: { viewer: [1], opponent: [0] } })
    const candidates = candidateSlotsFor(PAYLOAD, table)
    const x = 650 / 800
    const y = 100 / 450
    const aspect = 800 / 450
    const ground = combatGroundPoint(x, y, aspect, 2, DISTANCE)
    const expected = nearestSlot({ x: ground[0], z: ground[2] }, candidates, COMBAT_SNAP_RADIUS)
    expect(useCombatDragStore.getState().hoveredSlotId).toBe(expected?.id ?? null)
  })
})

describe('CombatDragGhost — no setState in useFrame (hookup guide §1.8)', () => {
  it('driving the frame callback across several distinct pointer/pan values never re-renders the parent tree', () => {
    useCombatStore.setState(battleWithOneRow())
    useCombatDragStore.setState({ dragging: true, payload: PAYLOAD, hoveredSlotId: null })
    setCombatPanLimit(10)

    let renderCount = 0
    function Probe() {
      const [distance] = useState(DISTANCE)
      renderCount++
      return <CombatDragGhost distance={distance} />
    }

    act(() => {
      root = createRoot(container)
      root.render(<Probe />)
    })
    const countAfterMount = renderCount
    expect(capturedFrameCallback).not.toBeNull()

    const table = combatSlots({ rowCount: 1, supportCounts: { viewer: [1], opponent: [0] } })
    const candidate = candidateSlotsFor(PAYLOAD, table)[0]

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
