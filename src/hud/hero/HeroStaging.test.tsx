// @vitest-environment jsdom
/**
 * `<HeroStaging>`: the pending hero's staging tile. Same harness as `EventCardStaging.test.tsx`
 * (the R3F canvas is stubbed; everything asserted is the panel's plain DOM and the stores).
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

import { CatalogIndex } from 'sc-console/core'
import type { CatalogJson, Command, PlayerView as WirePlayerView } from 'sc-console/core'
import { useConsoleStore } from '../../console/consoleStore'
import { useLiveStore } from '../../live/liveStore'
import { setLiveSession } from '../../live/sessionRegistry'
import { setLiveCameraController } from '../../live/cameraRegistry'
import { usePlacementStore } from '../../state/placementStore'
import { PopLayerProvider } from '../common/PopLayer'
import { HeroStaging } from './HeroStaging'

const cmd = (o: Record<string, unknown>): Command => o as unknown as Command
const FENIX = { faction: 'ALDARIS', stage: 'II', index: 1 }
const TORRASQUE = { faction: 'OVERMIND', stage: 'II', index: 1 }

function catalogIndex(): CatalogIndex {
  return new CatalogIndex({
    schemaVersion: 79,
    cards: [],
    units: [],
    planets: [],
    buildings: [],
    modules: [],
    resourceCards: [],
    permanentResources: [],
    eventCards: [],
    leadershipCards: [
      {
        id: FENIX,
        printedName: 'Fenix',
        effects: [{ kind: 'GrantsHero', figure: 'protoss_dragoon' }],
      },
      {
        id: TORRASQUE,
        printedName: 'Torrasque',
        effects: [
          { kind: 'GrantsHero', figure: 'zerg_ultralisk', respawnsAtEndOfRegrouping: true },
        ],
      },
    ],
  } as unknown as CatalogJson)
}

const placeHero = (areaIndex: number) =>
  cmd({
    '@type': 'PlaceHero',
    player: 'p1',
    card: FENIX,
    planet: 'tarsonis',
    areaIndex,
    destroyedForFigure: null,
  })
const respawnHero = cmd({
  '@type': 'RespawnHero',
  player: 'p1',
  planet: 'tarsonis',
  areaIndex: 0,
  destroyedForFigure: null,
})
const declineRespawn = cmd({ '@type': 'DeclineHeroRespawn', player: 'p1' })

const submit = vi.fn(async () => ({ ok: true }))

function goLive(legal: Command[], chosen: unknown[] = []): void {
  useConsoleStore.setState({ activeSeat: 'p1', mapLive: true })
  setLiveSession({ catalog: catalogIndex(), submit } as never)
  useLiveStore.getState().setProjection(
    {
      player: 'p1',
      state: {
        flow: { stack: [] },
        players: [{ key: 'p1', value: { id: 'p1', chosenLeadershipCards: chosen } }],
        routes: [],
        eventCards: [],
      },
    } as unknown as WirePlayerView,
    {} as never,
  )
  useLiveStore.getState().setLegal(legal, 1, 'p1')
}

let container: HTMLDivElement
let root: Root | null = null

function mount(): void {
  act(() => {
    root = createRoot(container)
    root.render(
      <PopLayerProvider>
        <HeroStaging />
      </PopLayerProvider>,
    )
  })
}

const tiles = () => [...document.querySelectorAll('.event-card-staging__tile')] as HTMLElement[]
const declineButton = () =>
  [...document.querySelectorAll('button')].find((b) =>
    /bring it back/.test(b.textContent ?? ''),
  ) as HTMLButtonElement | undefined

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  useLiveStore.getState().clear()
  setLiveSession(null)
  setLiveCameraController({ groundHitFromClient: () => ({ x: 0, z: 0 }) })
  usePlacementStore.setState({ drag: null, pending: [] })
  useConsoleStore.setState({ activeSeat: null, mapLive: false })
  submit.mockClear()
})

afterEach(() => {
  act(() => {
    window.dispatchEvent(new PointerEvent('pointerup', { clientX: 0, clientY: 0 }))
    root?.unmount()
  })
  root = null
  container.remove()
  setLiveCameraController(null)
  setLiveSession(null)
})

describe('<HeroStaging>', () => {
  it('renders nothing in mock mode, or when legal offers no hero', () => {
    mount()
    expect(tiles()).toHaveLength(0)
    act(() => root?.unmount())
    goLive([])
    mount()
    expect(tiles()).toHaveLength(0)
  })

  it('shows the revealed hero, named from its card, with no Decline (a hero must be placed)', () => {
    goLive([placeHero(0), placeHero(1)])
    mount()
    expect(tiles()).toHaveLength(1)
    expect(document.body.textContent).toContain('Place Fenix')
    expect(declineButton()).toBeUndefined()
  })

  it('pressing the tile starts a hero placement drag carrying the figure', () => {
    goLive([placeHero(0)])
    mount()
    act(() => {
      tiles()[0]!.dispatchEvent(
        new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: 40, clientY: 50 }),
      )
    })
    expect(usePlacementStore.getState().drag).toMatchObject({
      kind: 'hero',
      label: 'Fenix',
      unitDefId: 'protoss_dragoon',
      origin: { x: 40, y: 50 },
    })
  })

  it("Torrasque's respawn can be turned down, which submits DeclineHeroRespawn", async () => {
    goLive([respawnHero, declineRespawn], [TORRASQUE])
    mount()
    expect(document.body.textContent).toContain('Torrasque returns')
    const button = declineButton()
    expect(button).toBeDefined()
    await act(async () => {
      button!.click()
    })
    expect(submit).toHaveBeenCalledWith(declineRespawn)
  })
})
