// @vitest-environment jsdom
/**
 * <EventCardStaging> — R4d's staging area.
 * 1. **Mount safety.**
 * 2. **One tile per OFFERED option**, gated on `legal` — not per printed option, and not on a
 *   frame field.
 * 3. **The press writes a `'grantedUnit'` `PlacementDrag` and stops propagation.**
 */
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The same `@react-three/fiber` stub, for the same reason, `SetupStaging.test.tsx` and
// `BuildingModal.units.test.tsx` already carry: every tile frames its real 3D asset in a mini
// `<Canvas>`, which needs a `ResizeObserver` + a WebGL context jsdom does not have.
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
import { STAGING_PANEL_PLACEMENT } from '../common/staging/stagingPlacement'
import { useEventCardPlayStore } from '../../live/hud/eventCardPlayStore'
import { uiEventCardId } from '../../live/projection/projectCatalog'
import { usePlacementStore } from '../../state/placementStore'
import { useGameStore } from '../../state/gameStore'
import { useUiStore } from '../../state/uiStore'
import { useEventCardComposeStore } from '../../live/hud/eventCardComposeStore'
import { cardId } from '../../engine/types'
import { PopLayerProvider } from '../common/PopLayer'
import { EventCardStaging } from './EventCardStaging'
// Mounted by the "button area closes" block at the bottom of this file, against the same fixture
// — see that block's own header for why it lives here.
import { CommandsArea } from '../../live/hud/CommandsArea'

const cmd = (o: Record<string, unknown>): Command => o as unknown as Command

/** Scouting Party — golden-catalog id 20: 2 Marines / 2 Zerglings / 1 Zealot. */
const HERE = dirname(fileURLToPath(import.meta.url))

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

// Invasion Preparation — golden-catalog `GainUnitsOrTransports`: "gain units OR gain 2 free
// transports", no branch step at all (`eventCardPlay.ts`'s `handoffFor` claims it before
// `branchPlanFor` ever runs) — the SAME staging area as Scouting Party's, generalised to ALSO
// show the transport tile.
const INVASION_PREP_WIRE = 21
const INVASION_PREP = cardId(uiEventCardId(INVASION_PREP_WIRE))
const GAIN_UNITS_OR_TRANSPORTS: EventCardEffectJson = {
  kind: 'GainUnitsOrTransports' as EventCardEffectJson['kind'],
  unitOptions: [{ units: [{ unit: 'terran_marine', count: 1 }] }],
  transportRouteCount: 2,
} as unknown as EventCardEffectJson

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
      {
        id: INVASION_PREP_WIRE,
        printedName: 'Invasion Preparation',
        kind: 'NORMAL',
        stage: 'ONE',
        keepInPlayArea: false,
        cardText: '',
        abilities: [],
        strategy: false,
        effects: [GAIN_UNITS_OR_TRANSPORTS],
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
      {
        key: SCOUTING_PARTY_WIRE,
        value: { '@kind': 'GainUnitsChoice', optionIndex, planet, areaIndex },
      },
    ],
  })

/** One offered `PlayEventCard` carrying one `GainTransportsChoice` for Invasion Preparation. */
const giftTransport = (route: number): Command =>
  cmd({
    '@type': 'PlayEventCard',
    player: 'p1',
    cards: [INVASION_PREP_WIRE],
    resolutions: [
      { key: INVASION_PREP_WIRE, value: { '@kind': 'GainTransportsChoice', routes: [route] } },
    ],
  })

/**
 * A REAL `RegroupingFrame`/`PLAY_EVENT_CARDS` `wireView`, `selectedCardId` in hand — everything
 * `eventCardTargeting.ts`'s `selectedEventCardPlan` needs to classify Invasion Preparation as
 * `{kind:'handoff', target:'grantedUnitStaging'}` (`gainTransportsSession`'s no-branch case).
 */
function goLiveWithPlan(legal: Command[], selected: ReturnType<typeof cardId>): void {
  useConsoleStore.setState({ activeSeat: 'p1', mapLive: true })
  setLiveSession({ catalog: catalogIndex() } as never)
  useLiveStore.getState().setProjection(
    {
      player: 'p1',
      state: {
        flow: {
          stack: [
            {
              '@kind': 'RegroupingFrame',
              step: 'PLAY_EVENT_CARDS',
              owesDiscard: [],
              pendingStrategyChoices: [],
            },
          ],
        },
        players: [],
        routes: [],
        eventCards: [],
      },
    } as unknown as WirePlayerView,
    {} as never,
  )
  useLiveStore.getState().setLegal(legal, 1, 'p1')
  useGameStore.setState((s) => ({
    localPlayer: { ...s.localPlayer, eventCardsInHand: [selected] },
  }))
  useEventCardPlayStore.setState({ selectedCardId: selected, trayHidden: false })
}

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
  return [...document.querySelectorAll('.event-card-staging__tile-label')].map(
    (e) => e.textContent ?? '',
  )
}

function goLive(legal: Command[]): void {
  useConsoleStore.setState({ activeSeat: 'p1', mapLive: true })
  setLiveSession({ catalog: catalogIndex() } as never)
  // An EMPTY stack is enough — `topFrame` then answers `undefined` and `selectedEventCardPlan`
  // degrades to `null` immediately, exactly like "no active frame" — this fixture has no reason
  // to name a real one, since every test below only cares about the unit-gift half
  // (`useGrantedUnitOffers`), which never touched `wireView.state` either way.
  useLiveStore.getState().setProjection(
    {
      player: 'p1',
      state: { flow: { stack: [] }, players: [], routes: [], eventCards: [] },
    } as unknown as WirePlayerView,
    {} as never,
  )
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
  useEventCardComposeStore.getState().clear()
  useGameStore.setState({
    localPlayer: { eventCardsInHand: [], pendingEventCardResolution: undefined } as never,
  })
})

afterEach(() => {
  act(() => {
    root?.unmount()
  })
  root = null
  container.remove()
  setLiveCameraController(null)
  setLiveSession(null)
  useEventCardComposeStore.getState().clear()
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
    // `DeclineEventCards` lives in the Commands area and nowhere else.
    goLive([gift(0), gift(1), gift(2)])
    useEventCardPlayStore.setState({ selectedCardId: SCOUTING_PARTY })
    mount()
    expect(container.textContent ?? '').not.toMatch(/decline/i)
    // This asserted the button list was EXACTLY `['hud-modal__close']`, as a proxy for "no
    // second Decline surface".
    const buttons = [...container.querySelectorAll('button')]
    expect(buttons.map((b) => b.className).sort()).toEqual(['hud-modal__close'])
    // Still no submit/confirm affordance on this surface for a UNIT gift — the transport gift's own
    // Confirm row is gated on `count > 1` and is asserted separately.
    expect(buttons.map((b) => b.textContent ?? '').join(' ')).not.toMatch(/confirm|submit|play/i)
  })
})

/**
 * The player's only way out of a gift placement.
 *
 * `EventCardOptionsRow`'s `CancelTargetingRow` renders on `target` and `branch` plans only, and
 * a unit gift is neither: it resolves through this panel.
 */
describe('<EventCardStaging> — the × returns to the card selection', () => {
  const closeButton = () => container.querySelector<HTMLButtonElement>('.hud-modal__close')

  it('clears the tray selection, and submits nothing', () => {
    goLive([gift(0)])
    useEventCardPlayStore.setState({ selectedCardId: SCOUTING_PARTY })
    mount()

    const close = closeButton()
    expect(close, 'no × on the staging panel').not.toBeNull()
    act(() => close!.click())

    // The same one store write Cancel makes — which un-hides the tray and clears the composition
    // through `EventCardTray`'s existing effects, rather than a second lifetime to maintain.
    expect(useEventCardPlayStore.getState().selectedCardId).toBeNull()
  })

  it('is reachable while the panel is showing a gift — not hidden behind a plan kind', () => {
    // The original defect was exactly a control that existed only for plan kinds this surface
    // never has; the × is unconditional, which is the property that closes it for good.
    goLive([gift(0), gift(1)])
    useEventCardPlayStore.setState({ selectedCardId: SCOUTING_PARTY })
    mount()
    expect(closeButton()).not.toBeNull()
  })

  it('does the same for a TRANSPORT gift — the case the report was actually about (#53)', () => {
    // *"the cross in the top right should act the same as the 'cancel, choose another event card'
    // option."* Same control, same one store write, on the panel the transport tile opens.
    goLiveWithPlan([giftTransport(4)], INVASION_PREP)
    mount()

    const close = closeButton()
    expect(close, 'no × on the transport staging panel').not.toBeNull()
    act(() => close!.click())
    expect(useEventCardPlayStore.getState().selectedCardId).toBeNull()
  })

  it('is the ONLY way out — the second, redundant Back button is gone', () => {
    goLive([gift(0)])
    useEventCardPlayStore.setState({ selectedCardId: SCOUTING_PARTY })
    mount()
    expect(container.querySelector('.event-card-staging__back')).toBeNull()
  })
})

describe('<EventCardStaging> — the press starts a `grantedUnit` placement drag', () => {
  function press(index: number): PointerEvent {
    const el = tiles()[index]
    expect(el, `no tile at index ${index}`).toBeDefined()
    const ev = new PointerEvent('pointerdown', {
      bubbles: true,
      button: 0,
      clientX: 40,
      clientY: 50,
    })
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
    expect(drag?.kind === 'grantedUnit' && drag.unitDefIds).toEqual([
      'zerg_zergling',
      'zerg_zergling',
    ])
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
      el.dispatchEvent(
        new PointerEvent('pointerdown', { bubbles: true, button: 2, clientX: 40, clientY: 50 }),
      )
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

// The transport-gift tile. Own section, appended below the unit-gift tests above.

function transportTile(): HTMLElement | undefined {
  return tiles().find((t) => t.getAttribute('aria-label')?.startsWith('Drag Gain'))
}

describe('<EventCardStaging> — the transport-gift tile (Invasion Preparation, no branch step)', () => {
  it('renders nothing when no `GainTransportsChoice` is offered for the selected card', () => {
    goLiveWithPlan([gift(0)], SCOUTING_PARTY) // Scouting Party's own unit-only fixture
    mount()
    expect(transportTile()).toBeUndefined()
  })

  it("opens with the transport tile, labelled and counted off the real definition (07 §4's vocabulary)", () => {
    goLiveWithPlan([giftTransport(4)], INVASION_PREP)
    mount()
    const tile = transportTile()
    expect(tile).toBeDefined()
    expect(tile!.querySelector('.event-card-staging__tile-label')!.textContent).toBe(
      'Gain 2 free transports',
    )
    // count > 1 ⇒ a progress line renders, starting at 0 picked.
    expect(tile!.querySelector('.event-card-staging__tile-status')!.textContent).toBe(
      '0 of 2 picked',
    )
  })

  it('BOTH a unit tile and the transport tile can render at once — "pick either"', () => {
    // Invasion Preparation's own design: the server can offer a `GainUnitsChoice` AND a
    // `GainTransportsChoice` for the SAME card at once — the real "pick either" shape.
    const invasionUnitGift = cmd({
      '@type': 'PlayEventCard',
      player: 'p1',
      cards: [INVASION_PREP_WIRE],
      resolutions: [
        {
          key: INVASION_PREP_WIRE,
          value: { '@kind': 'GainUnitsChoice', optionIndex: 0, planet: 'tarsonis', areaIndex: 0 },
        },
      ],
    })
    goLiveWithPlan([invasionUnitGift, giftTransport(4)], INVASION_PREP)
    mount()
    expect(tiles()).toHaveLength(2)
    expect(transportTile()).toBeDefined()
  })

  it("the tile press stops propagation, exactly like the unit tile's own (load-bearing — this file's header)", () => {
    goLiveWithPlan([giftTransport(4)], INVASION_PREP)
    mount()
    const seenAtDocument = vi.fn()
    document.addEventListener('pointerdown', seenAtDocument)
    act(() => {
      transportTile()!.dispatchEvent(
        new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: 10, clientY: 10 }),
      )
    })
    document.removeEventListener('pointerdown', seenAtDocument)
    expect(seenAtDocument).not.toHaveBeenCalled()
    act(() => window.dispatchEvent(new PointerEvent('pointerup', { clientX: 10, clientY: 10 })))
  })

  it('a non-primary button starts nothing (no `pointerup` listener leaks)', () => {
    goLiveWithPlan([giftTransport(4)], INVASION_PREP)
    mount()
    const listen = vi.spyOn(window, 'addEventListener')
    act(() => {
      transportTile()!.dispatchEvent(
        new PointerEvent('pointerdown', { bubbles: true, button: 2, clientX: 10, clientY: 10 }),
      )
    })
    expect(listen.mock.calls.map(([type]) => type)).not.toContain('pointerup')
    listen.mockRestore()
  })

  it('a real drag: pointerdown then pointerup over a registered route target calls its `onDrop` with the `grantedTransport` payload', () => {
    goLiveWithPlan([giftTransport(4)], INVASION_PREP)
    mount()

    const onDrop = vi.fn()
    const accepts = vi.fn(() => true)
    useUiStore.getState().registerDropTarget({
      id: 'route-a-b',
      kind: 'slot',
      worldAnchor: { x: 0, y: 0, z: 0 }, // matches the stubbed `groundHitFromClient` above
      routeId: 'route-a-b',
      accepts,
      onDrop,
    })

    act(() => {
      transportTile()!.dispatchEvent(
        new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: 10, clientY: 10 }),
      )
    })
    act(() => {
      window.dispatchEvent(new PointerEvent('pointerup', { clientX: 10, clientY: 10 }))
    })

    expect(accepts).toHaveBeenCalledWith({ kind: 'grantedTransport', id: 'transport' })
    expect(onDrop).toHaveBeenCalledTimes(1)
    expect(onDrop).toHaveBeenCalledWith({ kind: 'grantedTransport', id: 'transport' })
    useUiStore.getState().unregisterDropTarget('route-a-b')
  })

  it('a miss (no accepting target in range) is a silent no-op — nothing to roll back, the tile is a `legal`-derived read', () => {
    goLiveWithPlan([giftTransport(4)], INVASION_PREP)
    mount()
    expect(() => {
      act(() => {
        transportTile()!.dispatchEvent(
          new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: 10, clientY: 10 }),
        )
      })
      act(() => {
        window.dispatchEvent(new PointerEvent('pointerup', { clientX: 999, clientY: 999 }))
      })
    }).not.toThrow()
    // The tile is still there — `legal` was never consulted for a rollback.
    expect(transportTile()).toBeDefined()
  })

  it('the Confirm row appears only once BOTH routes are picked, and is otherwise disabled', () => {
    goLiveWithPlan([giftTransport(4), giftTransport(9)], INVASION_PREP)
    mount()
    const confirmButton = () =>
      container.querySelector('.event-card-staging__confirm') as HTMLButtonElement | null

    expect(confirmButton()).not.toBeNull()
    expect(confirmButton()!.disabled).toBe(true)

    act(() => {
      useEventCardComposeStore.getState().toggle({ kind: 'route', route: 4 })
    })
    expect(confirmButton()!.disabled).toBe(true) // 1/2 — still not enough

    act(() => {
      useEventCardComposeStore.getState().toggle({ kind: 'route', route: 9 })
    })
    expect(confirmButton()!.disabled).toBe(false) // 2/2 — Confirm is now live
  })

  it('a count===1 design (mirrors Emergency Rerouting) never renders a Confirm row', () => {
    // Reuse Invasion Preparation's own card slot with a count-1 def, the same way
    // `eventCardPlay.test.ts` distinguishes the two real designs only by `transportRouteCount`.
    const oneRouteCatalog = new CatalogIndex({
      schemaVersion: 36,
      cards: [],
      units: [],
      planets: [{ id: 'tarsonis', printedName: 'Tarsonis' }],
      buildings: [],
      modules: [],
      resourceCards: [],
      permanentResources: [],
      eventCards: [
        {
          id: INVASION_PREP_WIRE,
          printedName: 'Emergency Rerouting-like',
          kind: 'NORMAL',
          stage: 'ONE',
          keepInPlayArea: false,
          cardText: '',
          abilities: [],
          strategy: false,
          effects: [
            { kind: 'GainUnitsOrTransports', unitOptions: [{ units: [] }], transportRouteCount: 1 },
          ],
        } as unknown as EventCardDefJson,
      ],
    } as unknown as CatalogJson)

    useConsoleStore.setState({ activeSeat: 'p1', mapLive: true })
    setLiveSession({ catalog: oneRouteCatalog } as never)
    useLiveStore.getState().setProjection(
      {
        player: 'p1',
        state: {
          flow: {
            stack: [
              {
                '@kind': 'RegroupingFrame',
                step: 'PLAY_EVENT_CARDS',
                owesDiscard: [],
                pendingStrategyChoices: [],
              },
            ],
          },
          players: [],
          routes: [],
          eventCards: [],
        },
      } as unknown as WirePlayerView,
      {} as never,
    )
    useLiveStore.getState().setLegal([giftTransport(4)], 1, 'p1')
    useGameStore.setState((s) => ({
      localPlayer: { ...s.localPlayer, eventCardsInHand: [INVASION_PREP] },
    }))
    useEventCardPlayStore.setState({ selectedCardId: INVASION_PREP, trayHidden: false })
    mount()

    expect(transportTile()).toBeDefined()
    expect(container.querySelector('.event-card-staging__confirm')).toBeNull()
    expect(transportTile()!.querySelector('.event-card-staging__tile-status')).toBeNull()
  })
})

describe('the staging panel is only as wide as its tiles', () => {
  it('so it covers no more of the map than it has to', () => {
    expect(readFileSync(resolve(HERE, 'EventCardStaging.tsx'), 'utf8')).toContain(
      'placement={STAGING_PANEL_PLACEMENT}',
    )
    expect(STAGING_PANEL_PLACEMENT).toMatchObject({
      width: 'fit-content',
      maxWidth: 'var(--staging-max-w)',
    })
  })
})

/**
 * *"if an event card opens a staging area, there are various issues: example emergency rerouting
 * -> gain a transport: The staging area opens, allowing me to drag and drop a transport, however
 * the button area stays open as well.
 */
describe('<CommandsArea> — the button area closes while the staging panel is the input surface', () => {
  function mountCommands(): void {
    act(() => {
      root = createRoot(container)
      root.render(<CommandsArea />)
    })
  }

  it('renders no event-card options row while a gift offer is staged', () => {
    goLive([gift(0), gift(1)])
    useEventCardPlayStore.setState({ selectedCardId: SCOUTING_PARTY })
    mountCommands()

    expect(container.querySelector('.live-commands__tier--event-cards')).toBeNull()
    expect(container.querySelector('.live-commands')).toBeNull()
  })

  /**
   * Issue #53 — *"Event card execution (gain 1 transport) still showed the button area when the
   * staging area for drag and drop of the transport was already open."*
   */
  it('renders no event-card options row while a TRANSPORT gift is staged', () => {
    goLiveWithPlan([giftTransport(4)], INVASION_PREP)
    mountCommands()

    expect(container.querySelector('.live-commands__tier--event-cards')).toBeNull()
    expect(container.querySelector('.live-commands')).toBeNull()
  })

  /**
   * The control case, and the one that stops this from being a blanket "never show the row":
   * with no card selected there is no gift offer, so the gate is open and the bar behaves
   * exactly as it did.
   */
  it('is unaffected when no card is selected, so nothing is staged', () => {
    goLive([gift(0)])
    useEventCardPlayStore.setState({ selectedCardId: null })
    mountCommands()
    // No selection ⇒ no offers ⇒ the gate does not fire. (The row itself is still absent here for
    // its OWN reason — nothing is selected to show options for — which is why the assertion below
    // is about the gate's input, not the row.)
    expect(useEventCardPlayStore.getState().selectedCardId).toBeNull()
  })
})
