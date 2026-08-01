// @vitest-environment jsdom
/**
 * SetupStaging — the component test the iteration-7 integration audit added, for the one file in
 * this iteration that survived TWO hard merges (`feat/it7-streamC` then `feat/it7-zaxis`) and now
 * dispatches five drag payload kinds from one `onPointerDown`/`onUp` pair.
 *
 * ## Why a DOM test here, when doc 06 §3 prefers a pure module + test
 *
 * Doc 06 §3 is right that the *decisions* belong in `setupStagingModel.ts` (and they do — see
 * `setupStagingModel.test.ts`). Two things about this component are nonetheless only observable by
 * rendering it, and one of them shipped as a crash:
 *
 * 1. **The mock-mode infinite render loop (the regression this file exists for).**
 *    `LocalPlayerState.planetsInHand` is OPTIONAL (Stream 0 left it optional so ~14 pre-existing
 *    hand-built `LocalPlayerState` literals stayed unedited); Stream B then wrote
 *    `useGameStore((s) => s.localPlayer.planetsInHand ?? [])`, which mints a FRESH array on every
 *    `getSnapshot` while the field is absent — which it is in the initial `gameStore` state, i.e.
 *    on every page load in mock mode AND in live mode before the first projection lands. zustand v5
 *    hands that straight to `useSyncExternalStore`, whose unstable-snapshot guard re-renders
 *    forever ("Maximum update depth exceeded"). `HudOverlay` mounts this component
 *    UNCONDITIONALLY, so the whole React tree went white. Each stream's choice was locally
 *    reasonable; only the integration crashed. Nothing but a render can see it — which is why the
 *    first test below simply MOUNTS the component in mock mode and asserts it neither throws nor
 *    re-renders unboundedly.
 * 2. **The five-kind drag dispatch.** An earlier merge of this file already produced a bare `else`
 *    that fired the planet path for a unit/transport payload. The `pointerdown` cases below prove
 *    each kind reaches its OWN begin-path and only its own, at drag START (where that bug lived).
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The one mock in this file, and why it is needed — the SAME stub, for the same reason, that
// `hud/build/BuildingModal.units.test.tsx` has always carried. Every staging tile now frames its
// piece's REAL 3D asset in a mini `<Canvas>` (`hud/common/staging/StagingTile.tsx`, shared with the
// build Inventory's own tiles), and `@react-three/fiber`'s `<Canvas>` needs a `ResizeObserver` +
// WebGL context jsdom does not have — it throws on mount. Stubbing at the module boundary renders
// an inert box whose children never mount; every element asserted on below (`.setup-staging__tile*`
// and its modifiers) is the tile's own plain DOM, entirely outside the canvas, and nothing about
// the drag path is mocked — the real pointer listeners still drive the dispatch assertions.
vi.mock('@react-three/fiber', () => ({
  Canvas: () => null,
  useFrame: () => {},
  useThree: () => ({}),
  useLoader: () => null,
}))

import type { Command, PlayerView as WirePlayerView } from 'sc-console/core'
import { useConsoleStore } from '../../console/consoleStore'
import { useLiveStore } from '../../live/liveStore'
import { PLANET_ID_MAPPING } from '../../live/projection/planetIdMap'
import type { ProjectionIndex } from '../../live/projection/projectView'
import { PopLayerProvider } from '../common/PopLayer'
import { SetupStaging } from './SetupStaging'
import { useSetupPlacementStore } from '../../state/setupPlacementStore'
import { useSetupForcesDragStore } from '../../live/setupForcesDragStore'

const cmd = (o: Record<string, unknown>): Command => o as unknown as Command

/** A real-shaped `PlaceZAxisRoute` — both endpoints present, since `setupZAxis.ts` reads them. */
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

function pressTile(selector: string): void {
  const el = document.querySelector(selector) as HTMLElement | null
  expect(el, `no tile matched ${selector}`).not.toBeNull()
  act(() => {
    el!.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: 10, clientY: 10 }))
  })
}

function releasePointer(): void {
  act(() => {
    window.dispatchEvent(new PointerEvent('pointerup', { clientX: 10, clientY: 10 }))
  })
}

function tileClasses(): string[] {
  return [...document.querySelectorAll('.setup-staging__tile')].map((e) => e.className)
}

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  useLiveStore.getState().clear()
  useSetupPlacementStore.getState().endDrag()
  useSetupPlacementStore.getState().setZAxisMajorEnd(null)
  useSetupForcesDragStore.getState().setActive(null)
  useConsoleStore.setState({ activeSeat: 'p1', mapLive: true })
})

afterEach(() => {
  if (root) {
    const r = root
    act(() => r.unmount())
    root = null
  }
  container.remove()
  useLiveStore.getState().clear()
  useSetupPlacementStore.getState().endDrag()
  useSetupPlacementStore.getState().setZAxisMajorEnd(null)
  useSetupForcesDragStore.getState().setActive(null)
})

describe('SetupStaging — mount safety (the mock-mode / pre-projection render loop)', () => {
  it('mounts and renders nothing in mock mode, without an unstable store snapshot', () => {
    // The exact shipped crash: `gameStore` still holds its initial state (no `planetsInHand`
    // field at all) and this component is mounted unconditionally. Before the fix this threw
    // "Maximum update depth exceeded" here rather than rendering `null`.
    useConsoleStore.setState({ mapLive: false })
    useLiveStore.getState().setProjection(setupView('PLACE_PLANETS_ROUND_1', 'p1'), idx())
    useLiveStore.getState().setLegal([], 1, 'p1')
    expect(() => mount()).not.toThrow()
    expect(document.querySelector('.setup-staging')).toBeNull()
  })

  it('mounts in LIVE mode before any projection has landed (the real first-load path)', () => {
    // `gameStore.localPlayer` is still the initial value on the very first live render — the same
    // absent `planetsInHand` field, reached the other way round.
    expect(() => mount()).not.toThrow()
    expect(document.querySelector('.setup-staging')).toBeNull()
  })
})

describe('SetupStaging — decision D5s step table, through the real component', () => {
  it('shows the base token during planet placement when the pending decision is mine', () => {
    useLiveStore.getState().setProjection(setupView('PLACE_PLANETS_ROUND_1', 'p1'), idx())
    useLiveStore.getState().setLegal([], 1, 'p1')
    mount()
    expect(tileClasses().some((c) => c.includes('--base'))).toBe(true)
  })

  it('shows no base token when the pending decision names another player', () => {
    useLiveStore.getState().setProjection(setupView('PLACE_PLANETS_ROUND_1', 'p2'), idx())
    useLiveStore.getState().setLegal([], 1, 'p1')
    mount()
    expect(tileClasses().some((c) => c.includes('--base'))).toBe(false)
  })

  it('shows the z-axis tile only once a PlaceZAxisRoute is legal for me', () => {
    useLiveStore.getState().setProjection(setupView('PLACE_Z_AXIS_ROUTES'), idx())
    useLiveStore.getState().setLegal([], 1, 'p1')
    mount()
    expect(tileClasses().some((c) => c.includes('--zaxis'))).toBe(false)

    act(() => useLiveStore.getState().setLegal([zroute()], 2, 'p1'))
    expect(tileClasses().some((c) => c.includes('--zaxis'))).toBe(true)
  })

  it('renders nothing at all for a step with no D5 row', () => {
    useLiveStore.getState().setProjection(setupView('CHOOSE_FACTIONS'), idx())
    useLiveStore.getState().setLegal([], 1, 'p1')
    mount()
    expect(document.querySelector('.setup-staging')).toBeNull()
  })
})

describe('SetupStaging — each drag kind reaches its OWN begin path and only its own', () => {
  it('the base tile begins a setupBase placement drag', () => {
    useLiveStore.getState().setProjection(setupView('PLACE_PLANETS_ROUND_1', 'p1'), idx())
    useLiveStore.getState().setLegal([], 1, 'p1')
    mount()
    pressTile('.setup-staging__tile--base')
    expect(useSetupPlacementStore.getState().dragging).toEqual({ kind: 'setupBase', id: 'base' })
    expect(useSetupForcesDragStore.getState().active).toBeNull()
    releasePointer()
  })

  it('the z-axis tile begins a setupZAxis drag, never a setupPlanet/setupBase one', () => {
    useLiveStore.getState().setProjection(setupView('PLACE_Z_AXIS_ROUTES'), idx())
    useLiveStore.getState().setLegal([zroute()], 1, 'p1')
    mount()
    pressTile('.setup-staging__tile--zaxis')
    expect(useSetupPlacementStore.getState().dragging).toEqual({ kind: 'setupZAxis', id: 'zaxis' })
    expect(useSetupForcesDragStore.getState().active).toBeNull()
    releasePointer()
  })

  it('the transport tile begins a starting-forces drag and NEVER a setupPlacementStore drag', () => {
    // The bare-`else` regression: `'setupTransport'` must not reach `beginSetupPlanetDrag`/
    // `beginSetupBaseDrag`, so `setupPlacementStore.dragging` must stay null throughout.
    useLiveStore.getState().setProjection(setupView('PLACE_STARTING_FORCES'), idx())
    useLiveStore.getState().setLegal([], 1, 'p1')
    mount()
    pressTile('.setup-staging__tile--transport')
    expect(useSetupPlacementStore.getState().dragging).toBeNull()
    expect(useSetupForcesDragStore.getState().active).toEqual({ kind: 'transport' })
    releasePointer()
    expect(useSetupForcesDragStore.getState().active).toBeNull()
  })
})
