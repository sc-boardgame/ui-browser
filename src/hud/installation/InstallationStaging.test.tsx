// @vitest-environment jsdom
/**
 * <InstallationStaging> — the staging tile for an owed Brood War installation token
 * [sc-boardgame/ui-browser#100].
 *
 * The decisions are pure and pinned in `live/installationPlacement.test.ts` (what is owed, which
 * area matches, what a drop/tap submits). What only a render shows:
 *
 *  1. **Mount safety + the gate.** `HudOverlay` mounts this unconditionally, so it must render
 *     nothing (and not throw) in mock mode, before any projection, and whenever `legal` offers no
 *     `PlaceInstallation` — and exactly one tile, named by the catalog, when it does.
 *  2. **Setup hand-over.** At Setup the same owed token must replace `SetupStaging`'s panel, not
 *     stack on top of it.
 *  3. **The press** writes an `'installation'` `PlacementDrag` carrying the token's type.
 *
 * `react-dom/client` + `act` directly, no testing-library — the repo's own convention
 * (`EventCardStaging.test.tsx`).
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The same `@react-three/fiber` stub every staging-tile test carries: the tile frames its 3D token
// in a mini `<Canvas>` jsdom cannot mount. Everything asserted here is plain DOM.
vi.mock('@react-three/fiber', () => ({
  Canvas: () => null,
  useFrame: () => {},
  useThree: () => ({}),
  useLoader: () => null,
}))

import type { Command, PlayerView as WirePlayerView } from 'sc-console/core'
import { useConsoleStore } from '../../console/consoleStore'
import { useLiveStore } from '../../live/liveStore'
import { setLiveSession } from '../../live/sessionRegistry'
import { setLiveCameraController } from '../../live/cameraRegistry'
import { PLANET_ID_MAPPING } from '../../live/projection/planetIdMap'
import type { ProjectionIndex } from '../../live/projection/projectView'
import { usePlacementStore } from '../../state/placementStore'
import { PopLayerProvider } from '../common/PopLayer'
import { SetupStaging } from '../setup/SetupStaging'
import { InstallationStaging } from './InstallationStaging'
import { installationStagingHint } from './installationStagingCopy'

const place = (areaIndex: number): Command =>
  ({ '@type': 'PlaceInstallation', player: 'p1', planet: 'tarsonis', areaIndex }) as unknown as Command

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

function view(frame: Record<string, unknown>): WirePlayerView {
  return {
    player: 'p1',
    state: {
      bases: [],
      ruleset: { broodWar: false },
      players: [{ key: 'p1', value: { faction: 'OVERMIND' } }],
      flow: { stack: [frame] },
    },
  } as unknown as WirePlayerView
}

const CEREBRATE_REGROUPING = view({
  '@kind': 'RegroupingFrame',
  step: 'RESOLVE_LEADERSHIP_CARDS',
  pendingInstallationDecision: { player: 'p1', installation: 'cerebrate_token' },
})
const OVERMIND_SETUP = view({
  '@kind': 'SetupFrame',
  step: 'PLACE_STARTING_FORCES',
  pendingBaseDecision: null,
  pendingZAxisRoutePlacement: [],
  pendingInstallationDecision: { player: 'p1', installation: 'overmind_token' },
})

const session = {
  submit: vi.fn(),
  catalog: {
    // Read by `SetupStaging`'s starting-forces roster in the hand-over test; empty is enough.
    startingUnits: () => [],
    installation: (id: string) =>
      ({ cerebrate_token: { printedName: 'Cerebrate' }, overmind_token: { printedName: 'Overmind' } })[id],
  },
}

function goLive(wire: WirePlayerView, legal: Command[]): void {
  useConsoleStore.setState({ activeSeat: 'p1', mapLive: true })
  setLiveSession(session as never)
  useLiveStore.getState().setProjection(wire, idx())
  useLiveStore.getState().setLegal(legal, 1, 'p1')
}

let container: HTMLDivElement
let root: Root | null = null

function mount(children: React.ReactNode = <InstallationStaging />): void {
  act(() => {
    root = createRoot(container)
    root.render(<PopLayerProvider>{children}</PopLayerProvider>)
  })
}

const tiles = () => [...document.querySelectorAll('.installation-staging__tile')] as HTMLElement[]

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  useLiveStore.getState().clear()
  setLiveSession(null)
  setLiveCameraController({ groundHitFromClient: () => ({ x: 0, z: 0 }) })
  usePlacementStore.setState({ drag: null, pending: [] })
  useConsoleStore.setState({ activeSeat: null, mapLive: false })
})

afterEach(() => {
  act(() => {
    root?.unmount()
  })
  root = null
  container.remove()
  setLiveCameraController(null)
  setLiveSession(null)
})

describe('<InstallationStaging> — the gate', () => {
  it('renders nothing, and does not throw, in mock mode', () => {
    expect(() => mount()).not.toThrow()
    expect(container.querySelector('.installation-staging')).toBeNull()
  })

  it('renders nothing in live mode before any projection or legal set has landed', () => {
    useConsoleStore.setState({ activeSeat: 'p1', mapLive: true })
    expect(() => mount()).not.toThrow()
    expect(tiles()).toHaveLength(0)
  })

  it('renders nothing when the decision is on the frame but no PlaceInstallation is legal for me', () => {
    goLive(CEREBRATE_REGROUPING, [])
    mount()
    expect(tiles()).toHaveLength(0)
  })

  it('shows ONE tile named by the catalog while Cerebrate Doggath owes its token', () => {
    goLive(CEREBRATE_REGROUPING, [place(0), place(2)])
    mount()
    expect(tiles()).toHaveLength(1)
    expect(document.querySelector('.installation-staging__tile-label')!.textContent).toBe('Cerebrate')
    expect(document.querySelector('.installation-staging__hint')!.textContent).toBe(
      installationStagingHint('Cerebrate'),
    )
    expect(installationStagingHint('Cerebrate')).toMatch(/drag it onto .*area/i)
  })

  it('offers no close button — the placement is mandatory', () => {
    goLive(CEREBRATE_REGROUPING, [place(0)])
    mount()
    expect(document.querySelector('.hud-modal__close')).toBeNull()
  })
})

describe('<InstallationStaging> — Setup hand-over', () => {
  it("takes SetupStaging's place while The Overmind's token is owed", () => {
    goLive(OVERMIND_SETUP, [place(0)])
    mount(
      <>
        <SetupStaging />
        <InstallationStaging />
      </>,
    )
    expect(document.querySelector('.setup-staging')).toBeNull()
    expect(tiles()).toHaveLength(1)
    expect(document.querySelector('.installation-staging__tile-label')!.textContent).toBe('Overmind')
  })
})

describe('<InstallationStaging> — the press', () => {
  it("writes an 'installation' PlacementDrag carrying the owed token's type", () => {
    goLive(CEREBRATE_REGROUPING, [place(0)])
    mount()
    const tile = tiles()[0]!
    act(() => {
      tile.dispatchEvent(
        new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: 10, clientY: 20, pointerId: 1 }),
      )
    })
    expect(usePlacementStore.getState().drag).toMatchObject({
      kind: 'installation',
      installation: 'cerebrate_token',
      label: 'Cerebrate',
    })
  })
})
