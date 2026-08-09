// @vitest-environment jsdom
/**
 * `useDragToken` × M2 — doc `.../iteration13/05-testing.md` §3.3's per-system row, and
 * [`04-milestones.md`](../../../docs/agents/tasks/iteration13/04-milestones.md) §2 M2's *done when*
 * item 2, verbatim:
 *
 * > `onCancel` for `useDragToken` submits nothing, toasts nothing, and opens no chooser. Pinned by
 * > a test that dispatches `pointercancel` mid-drag and asserts
 * > `submitAndReport`/`reportUnitDropMiss`/`handleUnitEntityClick` were all uncalled.
 *
 * This is the highest-severity defect in the iteration stated as one file. Before M2 there was no
 * cancel path at all: a browser-claimed gesture left the `window` listeners attached AND
 * `uiStore.drag` set forever, and a set `uiStore.drag` makes `usePanZoom` bail on every subsequent
 * press — so the map stopped responding to touch until reload. The first `describe` below pins the
 * cleanup; the second pins the three things the cleanup must NOT do on the way.
 *
 * `live/liveGestures` is mocked at the module boundary — `useDragToken` imports exactly two of its
 * functions, and mocking the module is what lets `submitAndReport` be asserted on at all (nothing
 * in this file's graph can reach it otherwise, which is itself part of the claim).
 */
import { act, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const reportUnitDropMiss = vi.fn()
const handleUnitEntityClick = vi.fn()
const submitAndReport = vi.fn()

vi.mock('../../live/liveGestures', () => ({
  reportUnitDropMiss: (...args: unknown[]) => reportUnitDropMiss(...args),
  handleUnitEntityClick: (...args: unknown[]) => handleUnitEntityClick(...args),
  submitAndReport: (...args: unknown[]) => submitAndReport(...args),
}))

import { useUiStore } from '../../state/uiStore'
import { planetId } from '../../engine/types'
import type { DropTarget } from '../../state/uiStore'
import { CameraControlContext } from '../camera/cameraControlContext'
import type { CameraController } from '../camera/cameraController'
import { useDragToken } from './useDragToken'

const DRAG_POINTER = 5
const OTHER_POINTER = 11

let container: HTMLDivElement
let root: Root | null = null
const onDrop = vi.fn((_payload: unknown) => {})
/** The ground point every `groundHitFromClient` call resolves to — parked on the drop target's own
 *  world anchor so a COMMITTING release would unambiguously hit it. */
const GROUND = { x: 4, z: 0 }

const groundHitFromClient = vi.fn(() => GROUND)
const ctrl = { groundHitFromClient } as unknown as CameraController

function Harness() {
  const { active, highlightId, groundRef } = useDragToken()
  // `groundRef` is a ref by design (continuous value, never React state), so it is mirrored into
  // the DOM through a second ref read at render time — enough to assert it was cleared.
  const seen = useRef<string>('')
  seen.current = groundRef.current ? `${groundRef.current.x},${groundRef.current.z}` : 'null'
  return (
    <div
      data-testid="state"
      data-active={String(active)}
      data-highlight={String(highlightId)}
      data-ground={seen.current}
    />
  )
}

function mount(): void {
  act(() => {
    root = createRoot(container)
    root.render(
      <CameraControlContext.Provider value={ctrl}>
        <Harness />
      </CameraControlContext.Provider>,
    )
  })
}

function state(name: string): string {
  return document.querySelector('[data-testid="state"]')?.getAttribute(`data-${name}`) ?? ''
}

function fire(type: string, pointerId = DRAG_POINTER, clientX = 100, clientY = 100): void {
  act(() => {
    window.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId, clientX, clientY }))
  })
}

/** A drag exactly as `UnitGroupTokens.tsx` writes one at pointer-down, including `pressScreen` —
 *  without which the release classifier degrades to MISS and the click fork would be unreachable,
 *  making one of the three "uncalled" assertions vacuous. */
function beginUnitDrag(): void {
  act(() => {
    useUiStore.getState().setDrag({
      entityId: 'group-1',
      kind: 'unitGroup',
      fromPlanet: planetId('tarsonis'),
      fromAreaIndex: 0,
      pressScreen: { x: 100, y: 100 },
    })
  })
}

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  onDrop.mockClear()
  reportUnitDropMiss.mockClear()
  handleUnitEntityClick.mockClear()
  submitAndReport.mockClear()
  groundHitFromClient.mockClear()
  useUiStore.setState({ drag: null, dropTargets: {} })
  const target: DropTarget = {
    id: 'braken#area0',
    kind: 'planet',
    worldAnchor: { x: GROUND.x, y: 0, z: GROUND.z },
    planetId: 'braken',
    areaIndex: 0,
    accepts: () => true,
    onDrop,
  }
  useUiStore.getState().registerDropTarget(target)
})

afterEach(() => {
  // Close any session a test deliberately leaves live (the `pointerId`-isolation cases end
  // mid-drag). A CANCEL, not an up: `window` outlives the test and a stray commit would pollute the
  // next one's shared spies.
  fire('pointercancel', DRAG_POINTER)
  if (root) {
    const r = root
    act(() => r.unmount())
    root = null
  }
  container.remove()
  useUiStore.setState({ drag: null, dropTargets: {} })
})

describe('useDragToken — pointercancel leaves NO state behind (the wedge this fixes)', () => {
  it('clears uiStore.drag, the highlight and groundRef', () => {
    mount()
    beginUnitDrag()
    fire('pointermove')
    expect(state('highlight')).toBe('braken#area0')

    fire('pointercancel')

    expect(useUiStore.getState().drag).toBeNull()
    expect(state('highlight')).toBe('null')
    expect(state('active')).toBe('false')
    expect(state('ground')).toBe('null')
  })

  // [Staging-drag regression fix] This drag begins from a STORE WRITE, not a pointer event, so it
  // opens with `ADOPT_FIRST_POINTER_ID` and never captures anything (`pointerSession.ts`'s header —
  // there is no id to capture with). A session that holds no capture cannot lose one, and
  // `lostpointercapture` BUBBLES, so anything it heard on `window` belonged to some other element:
  // in the Build overlay that was another drag system's own `dispose()` releasing its capture, and
  // acting on it cancelled a perfectly live drag. Hence the inversion — a stray one is ignored, and
  // `pointercancel` (the row above) remains this session's abort path.
  it('a stray lostpointercapture from elsewhere does NOT cancel it — this session captured nothing', () => {
    mount()
    beginUnitDrag()
    fire('pointermove')

    fire('lostpointercapture')

    expect(useUiStore.getState().drag).not.toBeNull()
    // ...and the drag is still fully live: a real release still drops.
    fire('pointerup')
    expect(onDrop).toHaveBeenCalled()
  })

  it('a pointerup arriving after the cancel is inert — the listeners really went away', () => {
    mount()
    beginUnitDrag()
    fire('pointermove')
    fire('pointercancel')

    fire('pointerup')

    expect(onDrop).not.toHaveBeenCalled()
    expect(reportUnitDropMiss).not.toHaveBeenCalled()
    expect(handleUnitEntityClick).not.toHaveBeenCalled()
  })
})

describe('useDragToken — a cancel submits nothing, toasts nothing, opens no chooser (M2 §2)', () => {
  it('over a VALID target: no onDrop, no submitAndReport', () => {
    mount()
    beginUnitDrag()
    fire('pointermove') // parked directly over `braken#area0`
    expect(state('highlight')).toBe('braken#area0')

    fire('pointercancel')

    expect(onDrop).not.toHaveBeenCalled()
    expect(submitAndReport).not.toHaveBeenCalled()
  })

  it('away from the press point (what would be a MISS): no reportUnitDropMiss toast', () => {
    mount()
    beginUnitDrag()
    fire('pointermove', DRAG_POINTER, 800, 800) // far past the click threshold

    fire('pointercancel', DRAG_POINTER, 800, 800)

    expect(reportUnitDropMiss).not.toHaveBeenCalled()
    expect(handleUnitEntityClick).not.toHaveBeenCalled()
    expect(submitAndReport).not.toHaveBeenCalled()
  })

  it('at the press point (what would be a CLICK): no destroy chooser', () => {
    mount()
    beginUnitDrag()
    // No move at all, then a cancel exactly where the press was — the geometry that makes
    // `classifyUnitDragRelease` say 'click'. A cancel must not open the chooser anyway.
    fire('pointercancel', DRAG_POINTER, 100, 100)

    expect(handleUnitEntityClick).not.toHaveBeenCalled()
    expect(reportUnitDropMiss).not.toHaveBeenCalled()
    expect(submitAndReport).not.toHaveBeenCalled()
  })

  // The controls: both commit paths still work, so the assertions above are about ROUTING and not
  // about a hook that quietly stopped committing.
  it('CONTROL — pointerup over a valid target still commits through the target onDrop', () => {
    mount()
    beginUnitDrag()
    fire('pointerup')

    expect(onDrop).toHaveBeenCalledTimes(1)
    expect(useUiStore.getState().drag).toBeNull()
  })

  it('CONTROL — pointerup at the press point with nothing valid still opens the chooser', () => {
    useUiStore.getState().unregisterDropTarget('braken#area0')
    mount()
    beginUnitDrag()
    fire('pointerup', DRAG_POINTER, 100, 100)

    expect(handleUnitEntityClick).toHaveBeenCalledTimes(1)
  })
})

describe('useDragToken — pointerId isolation (hazard H13)', () => {
  it('a FOREIGN pointerup does not end the drag', () => {
    mount()
    beginUnitDrag()
    fire('pointermove', DRAG_POINTER) // the dragging finger — the session latches onto it here

    fire('pointerup', OTHER_POINTER)

    expect(useUiStore.getState().drag).not.toBeNull()
    expect(onDrop).not.toHaveBeenCalled()
    expect(handleUnitEntityClick).not.toHaveBeenCalled()

    // ...and the dragging finger's own release still commits.
    fire('pointerup', DRAG_POINTER)
    expect(onDrop).toHaveBeenCalledTimes(1)
  })

  it('a FOREIGN pointermove runs NO ground query at all', () => {
    mount()
    beginUnitDrag()
    fire('pointermove', DRAG_POINTER)
    expect(state('highlight')).toBe('braken#area0')
    const queriesSoFar = groundHitFromClient.mock.calls.length

    // A second finger sliding across the screen while the first holds the token.
    fire('pointermove', OTHER_POINTER, 900, 900)

    // Doc 05 §3.3's `pointerId`-isolation row, literally: "no ground query, no highlight change,
    // no ref write".
    expect(groundHitFromClient.mock.calls.length).toBe(queriesSoFar)
    expect(state('highlight')).toBe('braken#area0')
    expect(useUiStore.getState().drag).not.toBeNull()
  })

  it('a FOREIGN pointercancel does not cancel the drag', () => {
    mount()
    beginUnitDrag()
    fire('pointermove', DRAG_POINTER)

    fire('pointercancel', OTHER_POINTER)

    expect(useUiStore.getState().drag).not.toBeNull()
  })
})
