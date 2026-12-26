// @vitest-environment jsdom
/**
 * `<EventCardOptionsRow>` — the relocate branch's own Confirm row (iteration 12, M10b;
 * `04-milestones.md` §2.6 M10's "done when" — *"…, then Confirm"*).
 *
 * ── The gap this file closes ──────────────────────────────────────────────────────────────────
 * M10 shipped the whole drag-to-compose gesture (`liveGestures.ts`'s `commitRelocateTransportDrop`)
 * and its own `confirmEventCardTransportRelocate`, fully unit-tested in
 * `liveGestures.eventCardTransportRelocate.test.ts` — but NOTHING called that function from a real
 * button (verified: `grep -rn "confirmEventCardTransportRelocate" src/ | grep -v '\.test\.'`
 * returned only the definition and comments, before this milestone). `EventCardOptionsRow.tsx`'s
 * new `ConfirmTransportRelocateRow` is that button; this file drives it END TO END — a real
 * `<EventCardTray>` + `<CommandsArea>` mount, a real Emergency Rerouting candidate, a real branch
 * press, real drops via the exported gesture, and a real Confirm press — on
 * `EventCardOptionsRow.branch.test.tsx`'s (M8) own fixtures and mounting precedent.
 *
 * Every press dispatches a real `pointerdown` before `click` (hazard H1) — `.click()` alone would
 * pass even if the tray's click-away had already unmounted the row underneath it, which is the
 * exact iteration-11 defect class this whole iteration exists to stop reintroducing.
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Command, EventCardDefJson, PlayerView as WirePlayerView } from 'sc-console/core'
import { useConsoleStore } from '../../console/consoleStore'
import { useGameStore } from '../../state/gameStore'
import { cardId } from '../../engine/types'
import { useLiveStore } from '../liveStore'
import { setLiveSession } from '../sessionRegistry'
import { uiEventCardId } from '../projection/projectCatalog'
import { LABEL_CONFIRM_COMPOSE } from '../eventCardPlay'
import { commitRelocateTransportDrop } from '../liveGestures'
import { PLANET_ID_MAPPING } from '../projection/planetIdMap'
import type { ProjectionIndex } from '../projection/projectView'
import { useEventCardPlayStore } from './eventCardPlayStore'
import { useEventCardComposeStore } from './eventCardComposeStore'
import { isEventCardSelectionSurface } from './eventCardSurfaces'
import { CommandsArea } from './CommandsArea'
import { PopLayerProvider } from '../../hud/common/PopLayer'
import { EventCardTray } from '../../hud/event/EventCardTray'

const cmd = (o: Record<string, unknown>): Command => o as unknown as Command

/** Emergency Rerouting — the same `RelocatesOrGrantsTransports` fixture
 *  `EventCardOptionsRow.branch.test.tsx` and `liveGestures.eventCardTransportRelocate.test.ts` both
 *  already use. */
const EMERGENCY_REROUTING = 5
const UI_CARD = cardId(uiEventCardId(EMERGENCY_REROUTING))

const DEF = {
  id: EMERGENCY_REROUTING,
  printedName: 'Emergency Rerouting',
  kind: 'NORMAL',
  stage: 'I',
  keepInPlayArea: false,
  cardText: '',
  abilities: [],
  strategy: false,
  effects: [{ kind: 'RelocatesOrGrantsTransports', maxTransportsToRelocate: 2, transportRouteCount: 1 }],
} as unknown as EventCardDefJson

const TRANSPORT_1 = { owner: 'p1', index: 0 }
const TRANSPORT_2 = { owner: 'p1', index: 1 }
const UI_MARKER_1 = 'tr-p1-0'
const UI_MARKER_2 = 'tr-p1-1'

const WIRE_ROUTE_R1 = 4
const WIRE_ROUTE_R2 = 9
const UI_ROUTE_R1 = 'route-a-b'
const UI_ROUTE_R2 = 'route-b-c'

function index(): ProjectionIndex {
  return {
    unitsByGroup: new Map(),
    uiRouteByRouteId: new Map([
      [WIRE_ROUTE_R1, UI_ROUTE_R1],
      [WIRE_ROUTE_R2, UI_ROUTE_R2],
    ]),
    routeIdByUiRoute: new Map([
      [UI_ROUTE_R1, WIRE_ROUTE_R1],
      [UI_ROUTE_R2, WIRE_ROUTE_R2],
    ]),
    planetIdMap: PLANET_ID_MAPPING,
    layout: {} as ProjectionIndex['layout'],
    resourceCardIdByUiId: new Map(),
    baseIdByUiBase: new Map(),
    transportIdByUiMarker: new Map([
      [UI_MARKER_1, TRANSPORT_1],
      [UI_MARKER_2, TRANSPORT_2],
    ]),
  }
}

function regroupingWireView(): WirePlayerView {
  return {
    player: 'p1',
    state: {
      flow: {
        stack: [{ '@kind': 'RegroupingFrame', step: 'PLAY_EVENT_CARDS', owesDiscard: [], pendingStrategyChoices: [] }],
      },
      players: [],
      routes: [],
    },
  } as unknown as WirePlayerView
}

function catalog() {
  return {
    units: {},
    cards: { [UI_CARD]: { id: UI_CARD, name: 'Emergency Rerouting' } },
    cardBackArt: '',
    planetsMeta: {},
    resourceHeaders: { crystal: '', gas: '' },
    buildTracks: { terran: [], protoss: [], zerg: [] },
    raceBuildCosts: {},
    buildings: {},
    modules: {},
  } as unknown as ReturnType<typeof useGameStore.getState>['catalog']
}

/** One offered `PlayEventCard` carrying one `RelocateTransportsChoice` naming BOTH moves at once —
 *  `RelocateTransportsChoice`'s own shape: one candidate carries the whole combination. */
function relocateBoth(): Command {
  return cmd({
    '@type': 'PlayEventCard',
    player: 'p1',
    cards: [EMERGENCY_REROUTING],
    resolutions: [
      {
        key: EMERGENCY_REROUTING,
        value: {
          '@kind': 'RelocateTransportsChoice',
          moves: [
            { key: TRANSPORT_1, value: WIRE_ROUTE_R1 },
            { key: TRANSPORT_2, value: WIRE_ROUTE_R2 },
          ],
        },
      },
    ],
  })
}

let container: HTMLDivElement
let root: Root
let submit: ReturnType<typeof vi.fn>

/** Live at Regrouping Step 8 with Emergency Rerouting selected and its (only) candidate offered. */
function seedSelected(offered: Command): void {
  useLiveStore.getState().setProjection(regroupingWireView(), index())
  useLiveStore.getState().setLegal([offered], 1, 'p1')
  useGameStore.setState((s) => ({ localPlayer: { ...s.localPlayer, eventCardsInHand: [UI_CARD] } }))
  useEventCardPlayStore.setState({ selectedCardId: UI_CARD, trayHidden: false })
}

function mount() {
  act(() => {
    root = createRoot(container)
    root.render(
      <PopLayerProvider>
        <EventCardTray />
        <CommandsArea />
      </PopLayerProvider>,
    )
  })
}

/** A real press: `pointerdown` (what the tray's click-away listens for) and then `click` (H1). */
function press(el: HTMLElement) {
  act(() => {
    el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
  })
  act(() => {
    el.click()
  })
}

function rows(): HTMLButtonElement[] {
  return [...container.querySelectorAll<HTMLButtonElement>('.live-commands__row')]
}

function rowNamed(text: string): HTMLButtonElement | undefined {
  return rows().find((b) => b.textContent === text)
}

function chooseMoveBranch(): void {
  press(rowNamed('Move up to 2 transports')!)
}

beforeEach(() => {
  useConsoleStore.setState({ activeSeat: 'p1', mapLive: true, pendingConfirm: null, open: false, notices: [] })
  useLiveStore.getState().clear()
  useEventCardPlayStore.setState({ selectedCardId: null, trayHidden: false })
  useEventCardComposeStore.getState().clear()
  useGameStore.setState({ catalog: catalog() })
  submit = vi.fn(async (_c: unknown) => ({ ok: true, events: [] }) as never)
  setLiveSession({
    submit,
    catalog: {
      eventCardDef: (id: number) => (id === EMERGENCY_REROUTING ? DEF : undefined),
      eventCardName: () => 'Emergency Rerouting',
      planetName: (id: string) => id,
      resourceDef: () => undefined,
      buildingDef: () => undefined,
    },
  } as never)
  container = document.createElement('div')
  document.body.appendChild(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  useLiveStore.getState().clear()
  setLiveSession(null)
  useEventCardPlayStore.setState({ selectedCardId: null, trayHidden: false })
  useEventCardComposeStore.getState().clear()
})

describe('the relocate branch has no Confirm affordance until it is the active session', () => {
  it('absent before any branch is chosen (still just the two branch rows + Cancel)', () => {
    seedSelected(relocateBoth())
    mount()

    expect(rowNamed(LABEL_CONFIRM_COMPOSE)).toBeUndefined()
    expect(rows()).toHaveLength(3)
  })

  it('absent when the OTHER branch ("gain") is chosen instead — M9\'s branch, not this one', () => {
    seedSelected(relocateBoth())
    mount()

    press(rowNamed('Gain 1 free transport')!)

    expect(useEventCardComposeStore.getState().branch).toBe('route')
    expect(rowNamed(LABEL_CONFIRM_COMPOSE)).toBeUndefined()
  })

  it('appears — disabled — the instant the "move" branch is chosen, before any drop', () => {
    seedSelected(relocateBoth())
    mount()

    chooseMoveBranch()

    const confirm = rowNamed(`${LABEL_CONFIRM_COMPOSE} 0 of 2`)
    expect(confirm).toBeDefined()
    expect(confirm!.disabled).toBe(true)
  })
})

describe('choosing "move", dragging a transport, then pressing Confirm submits (M10\'s "done when")', () => {
  it('a real pointerdown+click on Confirm submits — every field but `resolutions` is `toBe`-identical to the carrier', () => {
    const carrier = relocateBoth()
    seedSelected(carrier)
    mount()
    chooseMoveBranch()

    act(() => {
      commitRelocateTransportDrop(UI_MARKER_1, UI_ROUTE_R1)
    })

    const confirm = rowNamed(`${LABEL_CONFIRM_COMPOSE} 1 of 2`)!
    expect(confirm.disabled).toBe(false)

    // The exact H1 dispatch: `pointerdown` first (what the tray's click-away listens for), then
    // `click` — never `.click()` alone.
    press(confirm)

    expect(submit).toHaveBeenCalledTimes(1)
    const submitted = submit.mock.calls[0]![0] as Command & {
      '@type': string
      cards: number[]
      player: string
      resolutions: { key: number; value: { '@kind': string; moves: { key: unknown; value: number }[] } }[]
    }
    expect(submitted['@type']).toBe((carrier as unknown as { '@type': string })['@type'])
    expect(submitted.cards).toBe((carrier as unknown as { cards: number[] }).cards)
    expect(submitted.player).toBe((carrier as unknown as { player: string }).player)
    const resolution = submitted.resolutions.find((r) => r.key === EMERGENCY_REROUTING)!.value
    expect(resolution['@kind']).toBe('RelocateTransportsChoice')
    expect(resolution.moves).toEqual([{ key: TRANSPORT_1, value: WIRE_ROUTE_R1 }])
  })

  it('the row survives its own pointerdown, and sits inside the marked event-card surface (H1)', () => {
    seedSelected(relocateBoth())
    mount()
    chooseMoveBranch()
    act(() => {
      commitRelocateTransportDrop(UI_MARKER_1, UI_ROUTE_R1)
    })
    const confirm = rowNamed(`${LABEL_CONFIRM_COMPOSE} 1 of 2`)!

    act(() => {
      confirm.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    })

    expect(container.contains(confirm)).toBe(true)
    expect(isEventCardSelectionSurface(confirm)).toBe(true)
  })

  it('dragging BOTH transports then confirming submits both moves', () => {
    const carrier = relocateBoth()
    seedSelected(carrier)
    mount()
    chooseMoveBranch()

    act(() => {
      commitRelocateTransportDrop(UI_MARKER_1, UI_ROUTE_R1)
      commitRelocateTransportDrop(UI_MARKER_2, UI_ROUTE_R2)
    })
    const confirm = rowNamed(`${LABEL_CONFIRM_COMPOSE} 2 of 2`)!

    press(confirm)

    expect(submit).toHaveBeenCalledTimes(1)
    const submitted = submit.mock.calls[0]![0] as Command & {
      resolutions: { key: number; value: { moves: unknown[] } }[]
    }
    expect(submitted.resolutions.find((r) => r.key === EMERGENCY_REROUTING)!.value.moves).toHaveLength(2)
  })
})
