// @vitest-environment jsdom
/**
 * `SetupStaging` × M2 — the `pointerId`-isolation rows of doc
 * `.../iteration13/05-testing.md` §3.3, on the one system where they are not merely robustness.
 *
 * **This is hazard H13 and M14's precondition, stated as a test.** The maintainer's ruling for the
 * Setup planet rotate buttons is *"one finger drags, one finger presses rotation button"*, and doc
 * `02-platform-foundations.md` §5.3 names the exact line that made it impossible:
 *
 * ```ts
 * window.addEventListener('pointerup', onUp)      // ← no pointerId filter
 * ```
 *
 * A second finger's `pointerup` — anywhere, including on a rotate button — was indistinguishable
 * from the dragging finger's release, so it ended the planet drag. `M14 §7`'s end-to-end assertion
 * ("pointer B presses the button, the drag stays live") is unreachable until the drag survives a
 * foreign `pointerup`, which is what this file pins from M2's side.
 *
 * Plus the cancel semantics from doc 02 §4.3's `SetupStaging` row — *"clear the local drag; submit
 * nothing"* — for the placement and z-axis branches. (The `setupUnit`/`setupTransport` branch has
 * the sharpest version of the same trap — a genuine MISS there means `unassignSetupUnit` (doc 05 §1
 * step 5, "back to the staging area"), so a cancel must NOT un-assign a unit the player had already
 * placed — but reaching its tile needs a whole starting-forces roster fixture; the code path is one
 * `if` in the same `onCancel`, read alongside the two pinned here.)
 *
 * `live/liveGestures` is spied on rather than replaced, so the component's own dispatch is the
 * thing under test and the live layer's behaviour is neither exercised nor asserted.
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Same stub, same reason, as `SetupStaging.test.tsx`'s: every staging tile frames its real 3D asset
// in a mini `<Canvas>`, which needs a `ResizeObserver` + WebGL context jsdom does not have.
vi.mock('@react-three/fiber', () => ({
  Canvas: () => null,
  useFrame: () => {},
  useThree: () => ({}),
  useLoader: () => null,
}))

// Spies over the real module (`importOriginal` + override), not a replacement for it: `liveReact.ts`
// imports a dozen other functions from `liveGestures` and would break under a bare factory mock.
// Only the calls this component's dispatch makes are stubbed, so each is directly observable while
// everything else — `liveModeActive` included, which the seat/mapLive setup below makes true —
// stays real.
const gestures = vi.hoisted(() => ({
  beginSetupBaseDrag: vi.fn(),
  beginSetupPlanetDrag: vi.fn(),
  beginSetupZAxisDrag: vi.fn(),
  cancelSetupPlacementDrag: vi.fn(),
  cancelSetupZAxisChoice: vi.fn(),
  cancelSetupZAxisDrag: vi.fn(),
  clearSetupForcesPointer: vi.fn(),
  releaseSetupPlacementDrag: vi.fn(),
  releaseSetupZAxisDrag: vi.fn(),
  trackSetupForcesPointer: vi.fn(),
  trackSetupPlacementPointer: vi.fn(),
  trackSetupZAxisPointer: vi.fn(),
  unassignSetupTransport: vi.fn(),
  unassignSetupUnit: vi.fn(),
}))

vi.mock('../../live/liveGestures', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>()
  return { ...actual, ...gestures }
})

const resolveSceneDropTarget = vi.hoisted(() => vi.fn(() => null))
vi.mock('../../live/sceneDrop', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>()
  return { ...actual, resolveSceneDropTarget }
})

import type { Command, PlayerView as WirePlayerView } from 'sc-console/core'
import { useConsoleStore } from '../../console/consoleStore'
import { useLiveStore } from '../../live/liveStore'
import { PLANET_ID_MAPPING } from '../../live/projection/planetIdMap'
import type { ProjectionIndex } from '../../live/projection/projectView'
import { PopLayerProvider } from '../common/PopLayer'
import { SetupStaging } from './SetupStaging'
import { useSetupForcesDragStore } from '../../live/setupForcesDragStore'

const DRAG_POINTER = 1
const OTHER_POINTER = 2

const cmd = (o: Record<string, unknown>): Command => o as unknown as Command

const zroute = () =>
  cmd({
    '@type': 'PlaceZAxisRoute',
    player: 'p1',
    majorEnd: { planet: 'tarsonis', side: 'NORTH' },
    minorEnd: { planet: 'braken', side: 'SOUTH' },
  })

function idx(): ProjectionIndex {
  return {
    unitsByGroup: new Map(),
    uiRouteByRouteId: new Map(),
    routeIdByUiRoute: new Map(),
    planetIdMap: PLANET_ID_MAPPING,
    layout: {} as ProjectionIndex['layout'],
    resourceCardIdByUiId: new Map(),
    baseIdByUiBase: new Map(),
    transportIdByUiMarker: new Map(),
  }
}

function setupView(step: string, pendingBaseFor: string | null = null): WirePlayerView {
  return {
    player: 'p1',
    state: {
      bases: [{ value: { id: { owner: 'p1', index: 0 }, planet: 'tarsonis', areaIndex: 0 } }],
      players: [{ key: 'p1', value: { faction: 'RAYNOR' } }],
      flow: {
        stack: [
          {
            '@kind': 'SetupFrame',
            step,
            pendingBaseDecision: pendingBaseFor ? { player: pendingBaseFor } : null,
            pendingZAxisRoutePlacement: [],
          },
        ],
      },
    },
  } as unknown as WirePlayerView
}

let container: HTMLDivElement
let root: Root | null = null

function mount(): void {
  act(() => {
    root = createRoot(container)
    root.render(
      <PopLayerProvider>
        <SetupStaging />
      </PopLayerProvider>,
    )
  })
}

function pressTile(selector: string, pointerId = DRAG_POINTER): void {
  const el = document.querySelector(selector) as HTMLElement | null
  expect(el, `no tile matched ${selector}`).not.toBeNull()
  act(() => {
    el!.dispatchEvent(
      new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerId, clientX: 10, clientY: 10 }),
    )
  })
}

function fire(type: string, pointerId = DRAG_POINTER, clientX = 60, clientY = 60): void {
  act(() => {
    window.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId, clientX, clientY }))
  })
}

/** Runs `body` with jsdom taught the two pointer-capture methods it does not implement, so
 *  `beginPointerSession` reaches its capture-SUCCEEDED branch — the only branch that binds
 *  `lostpointercapture` (it bubbles, so it means something only to the session actually holding
 *  the capture; see `scene/dnd/pointerSession.ts`'s header). Restored afterwards, so every other
 *  row keeps running on the window fallback. */
function withPointerCapture(body: () => void): void {
  Object.assign(Element.prototype, { setPointerCapture() {}, releasePointerCapture() {} })
  try {
    body()
  } finally {
    delete (Element.prototype as Partial<Element>).setPointerCapture
    delete (Element.prototype as Partial<Element>).releasePointerCapture
  }
}

/** The planet-placement step with a base decision pending for me — the state M14's rotate buttons
 *  are mounted for, and the one this file's headline assertion is about. */
function seedPlanetStep(): void {
  useLiveStore.getState().setProjection(setupView('PLACE_PLANETS_ROUND_1', 'p1'), idx())
  useLiveStore.getState().setLegal([], 1, 'p1')
}

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  for (const fn of Object.values(gestures)) fn.mockClear()
  resolveSceneDropTarget.mockClear()
  useLiveStore.getState().clear()
  useSetupForcesDragStore.getState().setActive(null)
  useConsoleStore.setState({ activeSeat: 'p1', mapLive: true })
})

afterEach(() => {
  // Close any session a test deliberately leaves live (the isolation cases end mid-drag).
  fire('pointerup', DRAG_POINTER)
  if (root) {
    const r = root
    act(() => r.unmount())
    root = null
  }
  container.remove()
  useLiveStore.getState().clear()
  useSetupForcesDragStore.getState().setActive(null)
})

describe('SetupStaging — a second finger cannot end the drag (H13; M14 §7 depends on this)', () => {
  it('a FOREIGN pointerup leaves the planet drag live and submits nothing', () => {
    seedPlanetStep()
    mount()
    pressTile('.setup-staging__tile--base')
    expect(gestures.beginSetupBaseDrag).toHaveBeenCalledTimes(1)

    // Pointer B taps somewhere — on a rotate button, on the map, anywhere.
    fire('pointerup', OTHER_POINTER)

    expect(gestures.releaseSetupPlacementDrag).not.toHaveBeenCalled()

    // The dragging finger is still driving the gesture...
    fire('pointermove', DRAG_POINTER, 80, 80)
    expect(gestures.trackSetupPlacementPointer).toHaveBeenCalledWith(80, 80)

    // ...and its own release still submits.
    fire('pointerup', DRAG_POINTER, 90, 90)
    expect(gestures.releaseSetupPlacementDrag).toHaveBeenCalledWith(90, 90)
  })

  it('a FOREIGN pointermove feeds the live layer nothing', () => {
    seedPlanetStep()
    mount()
    pressTile('.setup-staging__tile--base')
    gestures.trackSetupPlacementPointer.mockClear()

    fire('pointermove', OTHER_POINTER, 500, 500)

    // Without the filter this would move the dragged piece to the OTHER finger's position — which
    // is the second, quieter half of the same defect.
    expect(gestures.trackSetupPlacementPointer).not.toHaveBeenCalled()
  })

  it('a FOREIGN pointercancel does not cancel the drag', () => {
    seedPlanetStep()
    mount()
    pressTile('.setup-staging__tile--base')

    fire('pointercancel', OTHER_POINTER)

    expect(gestures.cancelSetupPlacementDrag).not.toHaveBeenCalled()
    fire('pointerup', DRAG_POINTER, 90, 90)
    expect(gestures.releaseSetupPlacementDrag).toHaveBeenCalledTimes(1)
  })
})

describe('SetupStaging — pointercancel clears the local drag and submits nothing (doc 02 §4.3)', () => {
  it('a placement drag cancels through cancelSetupPlacementDrag, never through the release', () => {
    seedPlanetStep()
    mount()
    pressTile('.setup-staging__tile--base')

    fire('pointercancel')

    expect(gestures.cancelSetupPlacementDrag).toHaveBeenCalledTimes(1)
    expect(gestures.releaseSetupPlacementDrag).not.toHaveBeenCalled()
    expect(useSetupForcesDragStore.getState().active).toBeNull()
  })

  it('losing the CAPTURED tile is treated as a cancel too', () => {
    // The session captures the tile the press started on (`startDrag`'s `target` argument), so that
    // is where its `lostpointercapture` listener lives — see `withPointerCapture` above.
    withPointerCapture(() => {
      seedPlanetStep()
      mount()
      pressTile('.setup-staging__tile--base')

      act(() => {
        document
          .querySelector('.setup-staging__tile--base')!
          .dispatchEvent(new PointerEvent('lostpointercapture', { bubbles: true, pointerId: DRAG_POINTER }))
      })

      expect(gestures.cancelSetupPlacementDrag).toHaveBeenCalledTimes(1)
      expect(gestures.releaseSetupPlacementDrag).not.toHaveBeenCalled()
    })
  })

  it('a z-axis drag cancels through cancelSetupZAxisDrag, and keeps any chosen major end', () => {
    useLiveStore.getState().setProjection(setupView('PLACE_Z_AXIS_ROUTES'), idx())
    useLiveStore.getState().setLegal([zroute()], 1, 'p1')
    mount()
    pressTile('.setup-staging__tile--zaxis')

    fire('pointercancel')

    expect(gestures.cancelSetupZAxisDrag).toHaveBeenCalledTimes(1)
    expect(gestures.releaseSetupZAxisDrag).not.toHaveBeenCalled()
    // NOT cancelSetupZAxisChoice: an already-chosen major end is independent of this gesture and
    // survives it. Only the unmount safety net and Escape clear that.
    expect(gestures.cancelSetupZAxisChoice).not.toHaveBeenCalled()
  })

  it('a cancel resolves no scene drop target at all', () => {
    seedPlanetStep()
    mount()
    pressTile('.setup-staging__tile--base')

    fire('pointercancel')

    expect(resolveSceneDropTarget).not.toHaveBeenCalled()
  })

  // The control: the commit paths are untouched, so every "not called" above is about routing.
  it('CONTROL — pointerup still releases the placement drag', () => {
    seedPlanetStep()
    mount()
    pressTile('.setup-staging__tile--base')

    fire('pointerup', DRAG_POINTER, 44, 55)

    expect(gestures.releaseSetupPlacementDrag).toHaveBeenCalledWith(44, 55)
    expect(gestures.cancelSetupPlacementDrag).not.toHaveBeenCalled()
  })
})
