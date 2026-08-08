// @vitest-environment jsdom
/**
 * <SetupRotateButtons> × <SetupStaging> — the load-bearing M14 assertion (doc
 * `.../iteration13/02-platform-foundations.md` §5.3, `04-milestones.md` §2 M14 *done when* #7/#8;
 * hazard H13). Everything else about this milestone is render-layer plumbing pinned in
 * `SetupRotateButtons.test.tsx` and the shared-walk unit tests in
 * `liveGestures.cycleSetupPlacement.test.ts`; THIS file is the one that proves the feature works
 * rather than merely renders.
 *
 * Mounts the two components exactly as `HudOverlay.tsx` does — SIBLINGS, not one inside the other
 * — and drives the WHOLE real pipeline: the real `SetupStaging` pointer-session drag (M2), the real
 * `trackSetupPlacementPointer` nearest-target search, the real `cycleSetupPlacement` walk, and a
 * real release/submit. Nothing here is mocked except `@react-three/fiber` (the same jsdom-has-no-
 * WebGL stub every staging test uses) and the outbound `session.submit` call.
 *
 * The scenario, step by step:
 *  1. Pointer A presses the halcyon planet tile — a real `'setupPlanet'` drag begins.
 *  2. The scene's ghost targets are registered (mirroring `SetupPlacementLayer.tsx`) and pointer A
 *     moves onto a grid cell with THREE tied candidates (mirrors `placePlanetOn('NORTH', X)`'s
 *     wheel-rotate test fixture) — `hoveredIndex` resolves to candidate 0.
 *  3. Pointer B — a DIFFERENT `pointerId` — presses the right rotate button. `cycleSetupPlacement`
 *     steps `hoveredIndex` to candidate 1. Pointer B then releases.
 *  4. **The assertion that proves H13 is fixed**: the drag is still live. A `pointermove` from
 *     pointer A (the ORIGINAL dragging finger) still drives `trackSetupPlacementPointer`, and
 *     pointer B's own `pointerup` did NOT end it — done when #7.
 *  5. Pointer A releases at the SAME tied world cell. `resolveSceneDropTarget`'s tie-break would,
 *     on its own, resolve to whichever ghost registered first (candidate 0) — but the submit must
 *     carry candidate 1's command, the one the button selected, because
 *     `trackSetupPlacementPointer`'s same-grid-cell guard held across the whole button interaction
 *     (no intervening pointermove crossed into a different cell) — done when #8.
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Command, PlayerView as WirePlayerView, SubmitResult } from 'sc-console/core'

vi.mock('@react-three/fiber', () => ({
  Canvas: () => null,
  useFrame: () => {},
  useThree: () => ({}),
  useLoader: () => null,
}))

import { useConsoleStore } from '../../console/consoleStore'
import { useGameStore } from '../../state/gameStore'
import { useLiveStore } from '../../live/liveStore'
import { setLiveSession } from '../../live/sessionRegistry'
import { setLiveCameraController } from '../../live/cameraRegistry'
import { PLANET_ID_MAPPING } from '../../live/projection/planetIdMap'
import { deriveGalaxyLayout } from '../../live/projection/galaxyLayout'
import type { ProjectionIndex } from '../../live/projection/projectView'
import { GRID_SPACING } from '../../scene/constants'
import { useUiStore } from '../../state/uiStore'
import { setupGhostTargetId, useSetupPlacementStore } from '../../state/setupPlacementStore'
import { submitSetupPlanetGhost } from '../../live/liveGestures'
import { PopLayerProvider } from '../common/PopLayer'
import { SetupStaging } from './SetupStaging'
import { SetupRotateButtons } from './SetupRotateButtons'

const cmd = (o: Record<string, unknown>): Command => o as unknown as Command

const DRAG_POINTER = 1
const OTHER_POINTER = 2

function idx(): ProjectionIndex {
  const routes = [
    {
      '@kind': 'NormalRoute',
      id: 1,
      a: { planet: 'tarsonis', side: 'NORTH' },
      b: { planet: 'braken', side: 'SOUTH' },
    },
  ] as unknown as Parameters<typeof deriveGalaxyLayout>[0]
  return {
    unitsByGroup: new Map(),
    uiRouteByRouteId: new Map(),
    routeIdByUiRoute: new Map(),
    planetIdMap: PLANET_ID_MAPPING,
    layout: deriveGalaxyLayout(routes, ['tarsonis', 'braken']),
    resourceCardIdByUiId: new Map(),
    baseIdByUiBase: new Map(),
    transportIdByUiMarker: new Map(),
  }
}

function setupView(step: string): WirePlayerView {
  return {
    player: 'p1',
    state: {
      bases: [],
      players: [{ key: 'p1', value: { faction: 'RAYNOR' } }],
      flow: {
        stack: [
          { '@kind': 'SetupFrame', step, pendingBaseDecision: null, pendingZAxisRoutePlacement: [] },
        ],
      },
    },
  } as unknown as WirePlayerView
}

/** Three candidates attaching to braken from the SAME existing side — per `placeNeighbour`'s own
 *  arithmetic (only the EXISTING side picks the grid cell) these resolve to the SAME grid cell, the
 *  same fixture shape `liveGestures.test.ts`'s own wheel-rotate suite uses. */
const placePlanetOn = (existingSide: string, newSide: string) =>
  cmd({
    '@type': 'PlacePlanet',
    player: 'p1',
    planet: 'halcyon',
    attachment: { existingPlanet: 'braken', existingPlanetPrintedSide: existingSide, newPlanetPrintedSide: newSide },
  })

/** A camera whose ground hit is the client position, 1:1 — lets a test name a world point
 *  directly, the same fixture `liveGestures.test.ts` uses. */
function identityCamera() {
  return { groundHitFromClient: (x: number, y: number) => ({ x, z: y }) }
}

/** Registers the ghost drop targets the way `SetupPlacementLayer.tsx` does, at the ghosts' own
 *  world cells — `onDrop` submits whichever candidate `hoveredIndex` currently names, falling back
 *  to its OWN literal ghost, mirroring the production ghost's tie-break-survives-the-selection
 *  behaviour (`liveGestures.test.ts`'s own `registerGhostTargets`). */
function registerGhostTargets(uiPlanetId: string): void {
  for (const ghost of useSetupPlacementStore.getState().candidates) {
    useUiStore.getState().registerDropTarget({
      id: setupGhostTargetId(ghost.key),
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
}

function recordingSession(result: SubmitResult) {
  const submit = vi.fn(async (_cmd: Command | Record<string, unknown>) => result)
  return { session: { submit } as never, submit }
}

let container: HTMLDivElement
let root: Root | null = null

function mount(): void {
  act(() => {
    root = createRoot(container)
    root.render(
      <PopLayerProvider>
        <SetupStaging />
        <SetupRotateButtons />
      </PopLayerProvider>,
    )
  })
}

function pressTile(selector: string, pointerId: number, clientX: number, clientY: number): void {
  const el = document.querySelector(selector) as HTMLElement | null
  expect(el, `no tile matched ${selector}`).not.toBeNull()
  act(() => {
    el!.dispatchEvent(
      new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerId, clientX, clientY }),
    )
  })
}

function firePointer(type: string, pointerId: number, clientX = 0, clientY = 0): void {
  act(() => {
    window.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId, clientX, clientY }))
  })
}

function rightBtn() {
  return document.querySelector<HTMLButtonElement>('.setup-rotate-buttons__btn--right')
}

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  useConsoleStore.setState({ activeSeat: 'p1', mapLive: true, pendingConfirm: null, open: false })
  useLiveStore.getState().clear()
  useSetupPlacementStore.getState().endDrag()
  for (const id of Object.keys(useUiStore.getState().dropTargets)) {
    useUiStore.getState().unregisterDropTarget(id)
  }
  setLiveCameraController(null)
  setLiveSession(null)
  // A planet in hand that resolves to a REAL (non-placeholder) tile — halcyon has both a
  // `PLANET_MANIFEST_BY_ID` entry and (here) a catalog art string.
  useGameStore.setState((s) => ({
    localPlayer: {
      ...s.localPlayer,
      planetsInHand: [{ engineId: 'halcyon', uiId: 'halcyon', areaCount: 3, directions: ['U', 'D'] }],
    },
    catalog: { ...s.catalog, planetsMeta: { halcyon: { name: 'Halcyon', faceArt: 'halcyon.png' } } },
  }))
})

afterEach(() => {
  // Close any session a test deliberately leaves live.
  firePointer('pointerup', DRAG_POINTER)
  if (root) {
    const r = root
    act(() => r.unmount())
    root = null
  }
  container.remove()
  useLiveStore.getState().clear()
  useSetupPlacementStore.getState().endDrag()
  for (const id of Object.keys(useUiStore.getState().dropTargets)) {
    useUiStore.getState().unregisterDropTarget(id)
  }
})

describe('SetupRotateButtons × SetupStaging — pointer B rotates while pointer A keeps dragging (H13, M14 §7/§8)', () => {
  it('a foreign pointer pressing the rotate button cycles the candidate and leaves the drag live, and the release submits the CYCLED candidate', async () => {
    const { session, submit } = recordingSession({ ok: true } as SubmitResult)
    setLiveSession(session)
    setLiveCameraController(identityCamera())
    useLiveStore.getState().setProjection(setupView('PLACE_PLANETS_ROUND_1'), idx())
    const offered = [placePlanetOn('NORTH', 'SOUTH'), placePlanetOn('NORTH', 'EAST'), placePlanetOn('NORTH', 'WEST')]
    useLiveStore.getState().setLegal(offered, 1, 'p1')

    mount()

    // Step 1 — pointer A presses the planet tile: a real 'setupPlanet' drag begins.
    pressTile('.setup-staging__tile--planet', DRAG_POINTER, 0, 0)
    expect(useSetupPlacementStore.getState().dragging).toEqual({ kind: 'setupPlanet', id: 'halcyon' })
    const [g0, g1, g2] = useSetupPlacementStore.getState().candidates
    expect(g0!.grid).toEqual(g1!.grid) // the tied-cell fixture, same shape as the wheel's own test
    expect(g0!.grid).toEqual(g2!.grid)

    // Step 2 — the scene registers the ghost targets (mirrors SetupPlacementLayer), then pointer A
    // moves onto the tied cell.
    registerGhostTargets('halcyon')
    firePointer('pointermove', DRAG_POINTER, g0!.grid.x * GRID_SPACING, g0!.grid.z * GRID_SPACING)
    expect(useSetupPlacementStore.getState().hoveredIndex).toBe(0)

    // Step 3 — pointer B presses the right rotate button (a DIFFERENT pointerId) and releases.
    act(() => {
      rightBtn()!.dispatchEvent(
        new PointerEvent('pointerdown', { bubbles: true, pointerId: OTHER_POINTER, clientX: 999, clientY: 999 }),
      )
    })
    expect(useSetupPlacementStore.getState().hoveredIndex).toBe(1) // cycled
    firePointer('pointerup', OTHER_POINTER, 999, 999)

    // Step 4 (done when #7) — the drag is STILL LIVE: pointer A's own pointermove still drives it,
    // and pointer B's pointerup did not end it.
    expect(useSetupPlacementStore.getState().dragging).toEqual({ kind: 'setupPlanet', id: 'halcyon' })
    firePointer('pointermove', DRAG_POINTER, g0!.grid.x * GRID_SPACING + 0.1, g0!.grid.z * GRID_SPACING + 0.1)
    expect(useSetupPlacementStore.getState().hoveredIndex).toBe(1) // same-cell guard: still the button's pick
    expect(submit).not.toHaveBeenCalled()

    // Step 5 (done when #8) — pointer A releases at the tied cell. The tie-break would resolve to
    // candidate 0 on its own; the submit must carry candidate 1 (the button's selection).
    firePointer('pointerup', DRAG_POINTER, g0!.grid.x * GRID_SPACING, g0!.grid.z * GRID_SPACING)
    await Promise.resolve()
    await Promise.resolve()

    expect(submit).toHaveBeenCalledTimes(1)
    expect(submit.mock.calls[0]![0]).toBe(offered[1])
    expect(useSetupPlacementStore.getState().dragging).toBeNull() // the drag is over, cleanly
  })
})
