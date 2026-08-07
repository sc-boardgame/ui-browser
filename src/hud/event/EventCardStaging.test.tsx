// @vitest-environment jsdom
/**
 * <EventCardStaging> — R4d's staging area (Iteration 11, M7, doc
 * `.../iteration11/03-resolution-kinds/01-gainUnits.md`).
 *
 * The DECISIONS this component renders are pure and tested where they live —
 * `live/commandBridge.test.ts` (which options `legal` offers), `live/grantedUnits.test.ts` (what a
 * branch is called and grants), `hud/build/placementDrag.test.ts` (the release). Three things are
 * nonetheless only observable by rendering, and each is a real failure this repo has shipped or
 * nearly shipped:
 *
 *  1. **Mount safety.** `HudOverlay` mounts this unconditionally, so it renders in MOCK mode on
 *     every page load and in live mode before the first projection lands. `SetupStaging.test.tsx`'s
 *     own header records the crash class (an unstable zustand snapshot ⇒ "Maximum update depth
 *     exceeded", a white screen for the whole tree). The first block below simply mounts it in both
 *     states and asserts nothing throws and nothing renders.
 *  2. **One tile per OFFERED option**, gated on `legal` — not per printed option, and not on a
 *     frame field.
 *  3. **The press writes a `'grantedUnit'` `PlacementDrag` and stops propagation.** The stop is
 *     load-bearing: `EventCardTray` clears the tray selection on any `document`-level pointerdown
 *     outside its own container, and this staging area is outside it — without the stop, grabbing a
 *     tile would deselect the card and unmount the tiles mid-gesture.
 *
 * Uses `react-dom/client` + `react`'s own `act` directly (no testing-library — not a repo
 * dependency), mirroring `SetupStaging.test.tsx`/`EventCardTray.test.tsx`.
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The same `@react-three/fiber` stub, for the same reason, `SetupStaging.test.tsx` and
// `BuildingModal.units.test.tsx` already carry: every tile frames its real 3D asset in a mini
// `<Canvas>`, which needs a `ResizeObserver` + a WebGL context jsdom does not have. Everything
// asserted below is the tile's own plain DOM, entirely outside the canvas, and nothing about the
// drag path is mocked — the real pointer listeners still drive the assertions.
vi.mock('@react-three/fiber', () => ({
  Canvas: () => null,
  useFrame: () => {},
  useThree: () => ({}),
  useLoader: () => null,
}))

import { CatalogIndex } from 'sc-console/core'
import type {
  CatalogJson,
  Command,
  EventCardDefJson,
  EventCardEffectJson,
  PlayerView as WirePlayerView,
} from 'sc-console/core'
import { useConsoleStore } from '../../console/consoleStore'
import { useLiveStore } from '../../live/liveStore'
import { setLiveSession } from '../../live/sessionRegistry'
import { setLiveCameraController } from '../../live/cameraRegistry'
import { useEventCardPlayStore } from '../../live/hud/eventCardPlayStore'
import { uiEventCardId } from '../../live/projection/projectCatalog'
import { usePlacementStore } from '../../state/placementStore'
import { cardId } from '../../engine/types'
import { PopLayerProvider } from '../common/PopLayer'
import { EventCardStaging } from './EventCardStaging'

const cmd = (o: Record<string, unknown>): Command => o as unknown as Command

/** Scouting Party — golden-catalog id 20: 2 Marines / 2 Zerglings / 1 Zealot. */
const SCOUTING_PARTY_WIRE = 20
const SCOUTING_PARTY = cardId(uiEventCardId(SCOUTING_PARTY_WIRE))

const GAIN_UNITS: EventCardEffectJson = {
  kind: 'GainUnits' as EventCardEffectJson['kind'],
  options: [
    { units: [{ unit: 'terran_marine', count: 2 }] },
    { units: [{ unit: 'zerg_zergling', count: 2 }] },
    { units: [{ unit: 'protoss_zealot', count: 1 }] },
  ],
}

function catalogIndex(): CatalogIndex {
  return new CatalogIndex({
    schemaVersion: 36,
    cards: [],
    units: [
      { id: 'terran_marine', printedName: 'Marine' },
      { id: 'zerg_zergling', printedName: 'Zergling' },
      { id: 'protoss_zealot', printedName: 'Zealot' },
    ],
    planets: [{ id: 'tarsonis', printedName: 'Tarsonis' }],
    buildings: [],
    modules: [],
    resourceCards: [],
    permanentResources: [],
    eventCards: [
      {
        id: SCOUTING_PARTY_WIRE,
        printedName: 'Scouting Party',
        kind: 'NORMAL',
        stage: 'ONE',
        keepInPlayArea: false,
        cardText: '',
        abilities: [],
        strategy: false,
        effects: [GAIN_UNITS],
      } as unknown as EventCardDefJson,
    ],
  } as unknown as CatalogJson)
}

/** One offered `PlayEventCard` carrying one `GainUnitsChoice`. `planet` is the ENGINE id. */
const gift = (optionIndex: number, planet = 'tarsonis', areaIndex = 1): Command =>
  cmd({
    '@type': 'PlayEventCard',
    player: 'p1',
    cards: [SCOUTING_PARTY_WIRE],
    resolutions: [
      { key: SCOUTING_PARTY_WIRE, value: { '@kind': 'GainUnitsChoice', optionIndex, planet, areaIndex } },
    ],
  })

let container: HTMLDivElement
let root: Root | null = null

function mount(): void {
  act(() => {
    root = createRoot(container)
    root.render(
      <PopLayerProvider>
        <EventCardStaging />
      </PopLayerProvider>,
    )
  })
}

function tiles(): HTMLElement[] {
  return [...document.querySelectorAll('.event-card-staging__tile')] as HTMLElement[]
}

function labels(): string[] {
  return [...document.querySelectorAll('.event-card-staging__tile-label')].map((e) => e.textContent ?? '')
}

function goLive(legal: Command[]): void {
  useConsoleStore.setState({ activeSeat: 'p1', mapLive: true })
  setLiveSession({ catalog: catalogIndex() } as never)
  useLiveStore.getState().setProjection({ player: 'p1' } as unknown as WirePlayerView, {} as never)
  useLiveStore.getState().setLegal(legal, 1, 'p1')
}

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  useLiveStore.getState().clear()
  setLiveSession(null)
  setLiveCameraController({ groundHitFromClient: () => ({ x: 0, z: 0 }) })
  usePlacementStore.setState({ drag: null, pending: [] })
  useEventCardPlayStore.setState({ selectedCardId: null, trayHidden: false })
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

describe('<EventCardStaging> mount safety (the unconditional-mount regression class)', () => {
  it('renders nothing, and does not throw, in mock mode', () => {
    expect(() => mount()).not.toThrow()
    // The only DOM is `<PopLayerProvider>`'s own host node — this component contributed nothing.
    expect(container.querySelector('.event-card-staging')).toBeNull()
    expect(tiles()).toHaveLength(0)
  })

  it('renders nothing in live mode before any projection or legal set has landed', () => {
    useConsoleStore.setState({ activeSeat: 'p1', mapLive: true })
    expect(() => mount()).not.toThrow()
    expect(tiles()).toHaveLength(0)
  })

  it('renders nothing in live mode with an offer present but NO card selected', () => {
    goLive([gift(0)])
    mount()
    expect(tiles()).toHaveLength(0)
  })
})

describe('<EventCardStaging> — one tile per OFFERED printed option (the legality rule)', () => {
  it('opens with a tile per option `legal` offers, carrying the real printed label', () => {
    goLive([gift(0), gift(2)])
    useEventCardPlayStore.setState({ selectedCardId: SCOUTING_PARTY })
    mount()
    expect(tiles()).toHaveLength(2)
    // The card prints THREE branches; the server is offering two. The tile list follows `legal`.
    expect(labels()).toEqual(['2× Marine', '1× Zealot'])
  })

  it('de-duplicates across destinations — one tile per BRANCH, not per legal command', () => {
    // The engine crosses each printed option with every friendly-or-empty area, so one branch
    // arrives as many candidates. That is a destination list, not a tile list.
    goLive([gift(0, 'tarsonis', 0), gift(0, 'tarsonis', 1), gift(0, 'braken', 2)])
    useEventCardPlayStore.setState({ selectedCardId: SCOUTING_PARTY })
    mount()
    expect(tiles()).toHaveLength(1)
    expect(labels()).toEqual(['2× Marine'])
  })

  it('renders nothing for a selected card the server offers no gift for', () => {
    goLive([gift(0)])
    useEventCardPlayStore.setState({ selectedCardId: cardId(uiEventCardId(21)) })
    mount()
    expect(tiles()).toHaveLength(0)
  })

  it('offers NO Decline affordance of any kind — `DeclineEventCards` has exactly one surface', () => {
    // Decision D2 / `12-live-map.md:736-753`: a second Decline surface is a defect this repo has
    // shipped twice. `DeclineEventCards` lives in the Commands area and nowhere else.
    goLive([gift(0), gift(1), gift(2)])
    useEventCardPlayStore.setState({ selectedCardId: SCOUTING_PARTY })
    mount()
    expect(container.textContent ?? '').not.toMatch(/decline/i)
    // The ONLY button on this surface is `<Modal>`'s own `×` (a deliberate no-op here, as in
    // `SetupStaging`). No submit button, no confirm row, and above all no second Decline.
    const buttons = [...container.querySelectorAll('button')]
    expect(buttons.map((b) => b.className)).toEqual(['hud-modal__close'])
  })
})

describe('<EventCardStaging> — the press starts a `grantedUnit` placement drag', () => {
  function press(index: number): PointerEvent {
    const el = tiles()[index]
    expect(el, `no tile at index ${index}`).toBeDefined()
    const ev = new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: 40, clientY: 50 })
    act(() => {
      el!.dispatchEvent(ev)
    })
    return ev
  }

  beforeEach(() => {
    goLive([gift(0), gift(1)])
    useEventCardPlayStore.setState({ selectedCardId: SCOUTING_PARTY })
    mount()
  })

  afterEach(() => {
    // Release any drag the test started, so a stray window listener can't leak into the next one.
    act(() => {
      window.dispatchEvent(new PointerEvent('pointerup', { clientX: 40, clientY: 50 }))
    })
  })

  it('captures the card, the printed option and the label at drag-START', () => {
    press(0)
    const drag = usePlacementStore.getState().drag
    expect(drag?.kind).toBe('grantedUnit')
    expect(drag).toMatchObject({
      kind: 'grantedUnit',
      cardId: SCOUTING_PARTY,
      optionIndex: 0,
      label: '2× Marine',
      origin: { x: 40, y: 50 },
    })
  })

  it("captures the branch's REAL wire unit ids, flattened by count — never guessed from the index", () => {
    press(1) // 2× Zergling — deliberately NOT the local player's own race
    const drag = usePlacementStore.getState().drag
    expect(drag?.kind === 'grantedUnit' && drag.unitDefIds).toEqual(['zerg_zergling', 'zerg_zergling'])
  })

  it('carries neither a cart item id nor a cost — there is nothing to pay and nothing to restore', () => {
    press(0)
    const drag = usePlacementStore.getState().drag!
    expect('placedItemId' in drag).toBe(false)
    expect('cost' in drag).toBe(false)
  })

  it('STOPS the press from reaching document — otherwise the tray would deselect the card mid-drag', () => {
    const seenAtDocument = vi.fn()
    document.addEventListener('pointerdown', seenAtDocument)
    press(0)
    document.removeEventListener('pointerdown', seenAtDocument)
    expect(seenAtDocument).not.toHaveBeenCalled()
  })

  it('a non-primary button starts nothing', () => {
    const el = tiles()[0]!
    act(() => {
      el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 2, clientX: 40, clientY: 50 }))
    })
    expect(usePlacementStore.getState().drag).toBeNull()
  })

  it('the release ends the drag', () => {
    press(0)
    expect(usePlacementStore.getState().drag).not.toBeNull()
    act(() => {
      window.dispatchEvent(new PointerEvent('pointerup', { clientX: 40, clientY: 50 }))
    })
    expect(usePlacementStore.getState().drag).toBeNull()
  })
})
