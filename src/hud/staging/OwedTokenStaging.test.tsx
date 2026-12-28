// @vitest-environment jsdom
/**
 * <OwedTokenStaging> — the one mount for every owed board token: an installation token and Tactical
 * Mastery's conquest-point tokens. The decisions
 * are pure and pinned in `live/boardTokenPlacement.test.ts`; what only a render shows is the gate,
 * one tile per owed token, at-most-one-panel, and what each press writes.
 *
 * `react-dom/client` + `act` directly, no testing-library — the repo's own convention.
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@react-three/fiber', () => ({
  Canvas: () => null,
  useFrame: () => {},
  useThree: () => ({}),
  useLoader: () => null,
}))

import type { Command, PlayerView as WirePlayerView } from 'sc-console/core'
import { useConsoleStore } from '../../console/consoleStore'
import { useLiveStore } from '../../live/liveStore'
import { useLiveToastStore } from '../../live/hud/liveToasts'
import { setLiveSession } from '../../live/sessionRegistry'
import { setLiveCameraController } from '../../live/cameraRegistry'
import { PLANET_ID_MAPPING } from '../../live/projection/planetIdMap'
import type { ProjectionIndex } from '../../live/projection/projectView'
import { usePlacementStore } from '../../state/placementStore'
import { useDefendPlanetStore } from '../../live/defendPlanetStore'
import { PopLayerProvider } from '../common/PopLayer'
import { OwedTokenStaging } from './OwedTokenStaging'
import { DEFEND_ORDER_HINT, conquestPointTokenStagingHint } from './owedTokenStagingCopy'
import { useGameStore } from '../../state/gameStore'

const TACTICAL = { faction: 'MENGSK', stage: 'II', index: 1 }
const cpt = (areaIndex: number): Command =>
  ({
    '@type': 'PlaceConquestPointToken',
    player: 'p1',
    planet: 'tarsonis',
    areaIndex,
  }) as unknown as Command
const placeInstallation = {
  '@type': 'PlaceInstallation',
  player: 'p1',
  planet: 'tarsonis',
  areaIndex: 0,
} as unknown as Command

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

function view(chosen: object[]): WirePlayerView {
  return {
    player: 'p1',
    state: {
      bases: [],
      conquestPointTokens: [],
      ruleset: { broodWar: true },
      players: [{ key: 'p1', value: { faction: 'MENGSK', chosenLeadershipCards: chosen } }],
      flow: {
        stack: [
          {
            '@kind': 'RegroupingFrame',
            step: 'CHOOSE_LEADERSHIP_CARDS',
            pendingInstallationDecision: null,
          },
        ],
      },
    },
  } as unknown as WirePlayerView
}

const session = {
  submit: vi.fn(),
  catalog: {
    installation: () => undefined,
    leadershipCard: () => ({
      printedName: 'Tactical Mastery',
      effects: [{ kind: 'PlacesConquestPointTokensAtResolution', tokens: 2 }],
    }),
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
function mount(): void {
  act(() => {
    root = createRoot(container)
    root.render(
      <PopLayerProvider>
        <OwedTokenStaging />
      </PopLayerProvider>,
    )
  })
}
const panels = () => document.querySelectorAll('.owed-token-staging')
const tile = () => document.querySelector('.owed-token-staging__tile') as HTMLElement | null
const press = (el: HTMLElement) =>
  act(() => {
    el.dispatchEvent(
      new PointerEvent('pointerdown', {
        bubbles: true,
        button: 0,
        clientX: 10,
        clientY: 20,
        pointerId: 1,
      }),
    )
  })

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  useLiveStore.getState().clear()
  setLiveSession(null)
  setLiveCameraController({ groundHitFromClient: () => ({ x: 0, z: 0 }) })
  usePlacementStore.setState({ drag: null, pending: [] })
  useConsoleStore.setState({ activeSeat: null, mapLive: false })
  session.submit.mockReset()
  session.submit.mockResolvedValue({ ok: true, events: [] })
})

afterEach(() => {
  act(() => root?.unmount())
  root = null
  container.remove()
  setLiveCameraController(null)
  setLiveSession(null)
})

describe('<OwedTokenStaging> — the gate', () => {
  it('renders nothing in mock mode, and nothing live when nothing is owed', () => {
    expect(() => mount()).not.toThrow()
    expect(panels()).toHaveLength(0)
    act(() => goLive(view([TACTICAL]), []))
    expect(panels()).toHaveLength(0)
  })

  it('shows at most one panel — the installation first, when (hypothetically) two debts stand', () => {
    goLive(view([TACTICAL]), [placeInstallation, cpt(0)])
    mount()
    expect(panels()).toHaveLength(1)
    expect(document.querySelector('[aria-label="Installation — staging"]')).not.toBeNull()
  })
})

describe('<OwedTokenStaging> — Tactical Mastery conquest-point tokens', () => {
  it('shows one tile per token still owed, each for its own area, and no decline (mandatory)', () => {
    goLive(view([TACTICAL]), [cpt(0), cpt(2)])
    mount()
    expect(panels()).toHaveLength(1)
    expect(document.querySelectorAll('.owed-token-staging__tile')).toHaveLength(2)
    expect(document.querySelector('.owed-token-staging__hint')!.textContent).toBe(
      conquestPointTokenStagingHint(2),
    )
    expect(document.querySelector('.owed-token-staging__decline')).toBeNull()
    expect(document.querySelector('.hud-modal__close')).toBeNull()
  })

  it('shows a single tile once only one area can still take a token', () => {
    goLive(view([TACTICAL]), [cpt(0)])
    mount()
    expect(document.querySelectorAll('.owed-token-staging__tile')).toHaveLength(1)
  })

  it("the press writes a 'conquestPointToken' PlacementDrag", () => {
    goLive(view([TACTICAL]), [cpt(0)])
    mount()
    press(tile()!)
    expect(usePlacementStore.getState().drag).toMatchObject({ kind: 'conquestPointToken' })
  })
})

describe('<OwedTokenStaging> — the Defend order (BW6)', () => {
  const useDefend = {
    '@type': 'UseDefendOrder',
    player: 'p1',
    planet: 'tarsonis',
    areaIndex: 1,
  } as unknown as Command
  const pass = { '@type': 'PassDefendMoveUnits', player: 'p1' } as unknown as Command
  const move = {
    '@type': 'MoveUnitForDefend',
    player: 'p1',
    unit: { owner: 'p1', index: 3 },
  } as unknown as Command
  const defending = (): WirePlayerView => {
    const v = view([])
    ;(v.state.flow as { stack: object[] }).stack = [
      {
        '@kind': 'DefendFrame',
        player: 'p1',
        planet: 'tarsonis',
        areaIndex: 1,
        movedThisOrder: [],
      },
      { '@kind': 'PlanningFrame' },
    ]
    return v
  }

  it('Planning: nothing until a planet click picks the Defend order there', () => {
    goLive(view([]), [useDefend])
    mount()
    expect(panels()).toHaveLength(0)
  })

  it("once picked: the leader's Defend token, a 'defendOrder' drag carrying its art, and Cancel", () => {
    useGameStore.setState({
      localPlayerId: 'p1' as never,
      players: [{ id: 'p1', heroArt: '/assets/heroes/aldaris.png' } as never],
    })
    session.catalog = { ...session.catalog, planetName: () => 'Tarsonis' } as typeof session.catalog
    goLive(view([]), [useDefend])
    useDefendPlanetStore.getState().choose('tarsonis')
    mount()
    expect(panels()).toHaveLength(1)
    expect(document.querySelector('[aria-label="Defend order — staging"]')).not.toBeNull()
    expect(document.querySelector('.owed-token-staging__hint')!.textContent).toBe(DEFEND_ORDER_HINT)
    press(tile()!)
    expect(usePlacementStore.getState().drag).toMatchObject({
      kind: 'defendOrder',
      artUrl: '/assets/markers/orders/aldaris/defend.jpg',
    })
    const cancel = document.querySelector('.owed-token-staging__decline') as HTMLButtonElement
    expect(cancel.textContent).toBe('Cancel')
    act(() => cancel.click())
    expect(panels()).toHaveLength(0)
  })

  it('yields to an owed (mandatory) placement', () => {
    goLive(view([TACTICAL]), [cpt(0), useDefend])
    useDefendPlanetStore.getState().choose('tarsonis')
    mount()
    expect(panels()).toHaveLength(1)
    expect(document.querySelector('[aria-label="Conquest-point token — staging"]')).not.toBeNull()
  })

  it('Defend order open: no panel covers the planet the units move on, and nothing is sent', async () => {
    goLive(defending(), [move, pass])
    await act(async () => mount())
    expect(panels()).toHaveLength(0)
    expect(session.submit).not.toHaveBeenCalled()
  })

  it('Defend order open with no unit able to move in: no panel, the order finishes by itself', async () => {
    goLive(defending(), [pass])
    await act(async () => mount())
    expect(panels()).toHaveLength(0)
    expect(session.submit).toHaveBeenCalledTimes(1)
    expect(session.submit).toHaveBeenCalledWith(pass)
  })

  it('says that no unit could move in only when none was ever offered', async () => {
    const toasts = () => useLiveToastStore.getState().toasts.length
    session.submit.mockResolvedValue({ ok: true, events: [] })
    useLiveToastStore.setState({ toasts: [] })
    goLive(defending(), [move, pass])
    await act(async () => mount())
    // The last unit moved in: the legal set is here already, the view still shows it outside.
    await act(async () => useLiveStore.getState().setLegal([pass], 2, 'p1'))
    expect(session.submit).toHaveBeenCalledWith(pass)
    expect(toasts()).toBe(0)

    await act(async () => goLive(view([]), []))
    await act(async () => goLive(defending(), [pass]))
    expect(session.submit).toHaveBeenCalledTimes(2)
    expect(toasts()).toBe(1)
  })

  it("an opponent's open Defend order shows nothing to me", () => {
    goLive(defending(), [])
    mount()
    expect(panels()).toHaveLength(0)
  })
})
