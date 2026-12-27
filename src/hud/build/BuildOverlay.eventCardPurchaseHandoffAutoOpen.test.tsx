// @vitest-environment jsdom
/** `<BuildOverlay>` + `<CommandsArea>` together — the FULL M12 loop. */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  Command,
  EventCardDefJson,
  PlayerView as WirePlayerView,
  SubmitResult,
} from 'sc-console/core'

// Same stub as `BuildOverlay.eventCardHandoff.test.tsx`, for the same reason: once open, this
// overlay's Inventory tiles each frame a real 3D asset in a mini `<Canvas>`, and jsdom has no
// WebGL/`ResizeObserver`. Nothing this file asserts on lives inside the canvas.
vi.mock('@react-three/fiber', () => ({
  Canvas: () => null,
  useFrame: () => {},
  useThree: () => ({}),
  useLoader: () => null,
}))

import { useConsoleStore } from '../../console/consoleStore'
import { useGameStore } from '../../state/gameStore'
import { useUiStore } from '../../state/uiStore'
import { cardId } from '../../engine/types'
import type { CardId } from '../../engine/types'
import { useLiveStore } from '../../live/liveStore'
import { setLiveSession } from '../../live/sessionRegistry'
import { uiEventCardId } from '../../live/projection/projectCatalog'
import { useEventCardPlayStore } from '../../live/hud/eventCardPlayStore'
import { useLiveToastStore } from '../../live/hud/liveToasts'
import { CommandsArea } from '../../live/hud/CommandsArea'
import { PopLayerProvider } from '../common/PopLayer'
import { useActionSlotStore } from '../../live/hud/actionSlotStore'
import { useBuildStore } from './buildStore'
import { BuildOverlay } from './BuildOverlay'

const cmd = (o: Record<string, unknown>): Command => o as unknown as Command

const TECHNOLOGICAL_ADVANCE = 33 // bucket C — `GrantsTechnology(false)`, the technology handoff
const BASE_CONSTRUCTION = 36 // bucket C — `GrantsBuildingOrModule(false)`, the buildings handoff

const UI: Record<number, CardId> = {
  [TECHNOLOGICAL_ADVANCE]: cardId(uiEventCardId(TECHNOLOGICAL_ADVANCE)),
  [BASE_CONSTRUCTION]: cardId(uiEventCardId(BASE_CONSTRUCTION)),
}

function def(
  id: number,
  printedName: string,
  effects: EventCardDefJson['effects'],
): EventCardDefJson {
  return {
    id,
    printedName,
    kind: 'NORMAL',
    stage: 'I',
    keepInPlayArea: false,
    cardText: '',
    abilities: [],
    strategy: false,
    effects,
  } as unknown as EventCardDefJson
}

const DEFS: Record<number, EventCardDefJson> = {
  [TECHNOLOGICAL_ADVANCE]: def(TECHNOLOGICAL_ADVANCE, 'Technological Advance', [
    { kind: 'GrantsTechnology', free: false },
  ]),
  [BASE_CONSTRUCTION]: def(BASE_CONSTRUCTION, 'Base Construction', [
    { kind: 'GrantsBuildingOrModule', free: false },
  ]),
}

function recordingSession(
  result: SubmitResult = { ok: true, events: [] } as unknown as SubmitResult,
) {
  const submit = vi.fn(async (_cmd: Command | Record<string, unknown>) => result)
  const catalog = {
    eventCardDef: (id: number) => DEFS[id],
    eventCardName: (id: number) => DEFS[id]?.printedName ?? `event card #${id}`,
    planetName: (id: string) => id,
    resourceDef: () => undefined,
    buildingDef: () => undefined,
  }
  return { session: { submit, catalog } as never, submit }
}

function regroupingWireView(): WirePlayerView {
  return {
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
  } as unknown as WirePlayerView
}

function play(cards: number[]): Command {
  return cmd({ '@type': 'PlayEventCard', player: 'p1', cards, resolutions: [] })
}

function setHand(cards: CardId[]) {
  useGameStore.setState((s) => ({ localPlayer: { ...s.localPlayer, eventCardsInHand: cards } }))
}

// A REAL `<BuildOverlay>` mounts `<BuildingModal>`, which reads `liveStore.index` (unlike
// `EventCardOptionsRow.test.tsx`'s sibling `seed`, which never mounts that far).
const MINIMAL_INDEX = { resourceCardIdByUiId: new Map() } as unknown as never

/** Live at Step 8, with `cards` in hand, `legal` offered, and `selected` picked in the tray. */
function seed(cards: number[], legal: Command[], selected: number | null) {
  useLiveStore.getState().setProjection(regroupingWireView(), MINIMAL_INDEX)
  useLiveStore.getState().setLegal(legal, 1, 'p1')
  setHand(cards.map((c) => UI[c]!))
  useEventCardPlayStore.setState({ selectedCardId: selected === null ? null : UI[selected]! })
}

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  useConsoleStore.setState({
    activeSeat: 'p1',
    mapLive: true,
    pendingConfirm: null,
    open: false,
    notices: [],
  })
  useLiveStore.getState().clear()
  useLiveToastStore.setState({ toasts: [] })
  useEventCardPlayStore.setState({ selectedCardId: null, trayHidden: false })
  useUiStore.setState({ buildOverlayOpenRequest: 0 })
  useBuildStore.setState({ open: false, items: [] })
  setHand([])
  setLiveSession(null)
  container = document.createElement('div')
  document.body.appendChild(container)
})

afterEach(() => {
  act(() => {
    root.unmount()
  })
  container.remove()
  useLiveStore.getState().clear()
})

function render() {
  act(() => {
    root = createRoot(container)
    root.render(
      <PopLayerProvider>
        <CommandsArea />
        <BuildOverlay />
      </PopLayerProvider>,
    )
  })
}

describe('<BuildOverlay> + <CommandsArea> — the purchase handoff opens itself (Iteration 12, M12)', () => {
  it('selecting Technological Advance opens the REAL Build overlay with no button press', () => {
    const { session } = recordingSession()
    setLiveSession(session)
    seed([TECHNOLOGICAL_ADVANCE], [play([TECHNOLOGICAL_ADVANCE])], TECHNOLOGICAL_ADVANCE)

    expect(useBuildStore.getState().open).toBe(false)
    render()

    expect(useBuildStore.getState().open).toBe(true)
    expect(container.querySelector('.build-modal')).not.toBeNull()
    expect(container.querySelector('.live-commands')).toBeNull()
  })

  it('cancelling the overlay does not immediately reopen it — the hazard this milestone names by name', () => {
    const { session } = recordingSession()
    setLiveSession(session)
    seed([TECHNOLOGICAL_ADVANCE], [play([TECHNOLOGICAL_ADVANCE])], TECHNOLOGICAL_ADVANCE)

    render()
    expect(useBuildStore.getState().open).toBe(true)

    // The player cancels — the overlay's own `×`, `closeOverlay()` (`BuildOverlay.tsx`'s `<Modal
    // onClose={closeOverlay}>`). The card is still selected in the tray; the plan is still the
    // exact same `{kind:'handoff', target:'overlayTechnology'}` it was a moment ago.
    act(() => {
      useBuildStore.getState().closeOverlay()
    })
    expect(useBuildStore.getState().open).toBe(false)

    // A later, unrelated re-render (a fresh `legal` frame, same content) must not spring it back —
    // this is the property an over-eager trigger (bumping the request on every render rather than
    // only on the selection EDGE) would break.
    act(() => {
      useLiveStore.getState().setLegal([play([TECHNOLOGICAL_ADVANCE])], 2, 'p1')
    })
    expect(useBuildStore.getState().open).toBe(false)

    // ...and simply letting time pass (another commit with nothing selection-relevant changed)
    // doesn't either.
    act(() => {
      useGameStore.setState((s) => ({ localPlayer: { ...s.localPlayer } }))
    })
    expect(useBuildStore.getState().open).toBe(false)
  })

  it('leaves the player in a sensible state: deselecting and reselecting the card reopens it', () => {
    const { session } = recordingSession()
    setLiveSession(session)
    seed([TECHNOLOGICAL_ADVANCE], [play([TECHNOLOGICAL_ADVANCE])], TECHNOLOGICAL_ADVANCE)

    render()
    act(() => {
      useBuildStore.getState().closeOverlay()
    })
    expect(useBuildStore.getState().open).toBe(false)

    // The way back — exactly what a `handoff` plan's own "no Cancel row" leaves the player with
    // (`EventCardOptionsRow.tsx`'s header): work the tray, not a second in-bar affordance.
    act(() => {
      useEventCardPlayStore.getState().clearSelection()
    })
    expect(useBuildStore.getState().open).toBe(false)

    act(() => {
      useEventCardPlayStore.getState().select(UI[TECHNOLOGICAL_ADVANCE]!)
    })
    expect(useBuildStore.getState().open).toBe(true)
  })

  it('Base Construction (overlayUpgrades) opens the SAME real overlay through the SAME bridge', () => {
    const { session } = recordingSession()
    setLiveSession(session)
    seed([BASE_CONSTRUCTION], [play([BASE_CONSTRUCTION])], BASE_CONSTRUCTION)

    render()

    expect(useBuildStore.getState().open).toBe(true)
    expect(container.querySelector('.live-commands')).toBeNull()
  })

  describe('nothing lies over the Inventory while the card is being paid for', () => {
    const upgrade = cmd({
      '@type': 'PlayEventCard',
      player: 'p1',
      cards: [BASE_CONSTRUCTION],
      resolutions: [
        {
          key: BASE_CONSTRUCTION,
          value: {
            '@kind': 'PurchaseBuildingOrModuleChoice',
            upgrade: { '@kind': 'Module', id: { race: 'TERRAN', type: 'SUPPLY' } },
            payment: { workers: [], tokens: [] },
          },
        },
      ],
    })
    let strip: HTMLDivElement
    const back = () => container.querySelector<HTMLButtonElement>('.build-modal__back')

    beforeEach(() => {
      strip = document.body.appendChild(document.createElement('div'))
      setLiveSession(recordingSession().session)
      seed([BASE_CONSTRUCTION], [upgrade], BASE_CONSTRUCTION)
      const id = UI[BASE_CONSTRUCTION]!
      useGameStore.setState((s) => ({
        catalog: {
          ...s.catalog,
          cards: { ...s.catalog.cards, [id]: { id, name: 'Base Construction' } as never },
        },
      }))
      render()
    })

    afterEach(() => {
      useActionSlotStore.setState({ slot: null })
      strip.remove()
    })

    it('the Inventory names the card and has the way back itself', () => {
      expect(container.querySelector('.live-commands')).toBeNull()
      expect(container.querySelector('.build-modal__title')!.textContent).toBe('Base Construction')
      expect(back()).not.toBeNull()
    })

    it('Back closes the Inventory and drops the card', () => {
      act(() => back()!.click())
      expect(useBuildStore.getState().open).toBe(false)
      expect(useEventCardPlayStore.getState().selectedCardId).toBeNull()
    })

    it('closes when the card is played, and leaves no button over the board', () => {
      act(() => useEventCardPlayStore.getState().clearSelection())
      expect(useBuildStore.getState().open).toBe(false)
      act(() => useBuildStore.getState().openOverlay())
      expect(container.querySelector('.live-commands')).toBeNull()
    })

    it('closing the Inventory keeps the card, and the phase strip leads back in', () => {
      act(() => {
        useBuildStore.getState().closeOverlay()
        useActionSlotStore.setState({ slot: strip })
      })
      expect(container.querySelector('.live-commands')).toBeNull()
      expect(strip.textContent).toContain('Base Construction')
      const buttons = [...strip.querySelectorAll('button')]
      expect(buttons.map((b) => b.textContent)).toEqual(['Back', 'Inventory'])
      act(() => buttons[1]!.click())
      expect(useBuildStore.getState().open).toBe(true)
    })
  })

  it('ordinary purchases are unaffected: the manual open path (no event card selected) still works, untouched', () => {
    setLiveSession(null) // mock mode — no event-card plan can exist at all
    useUiStore.setState({ buildOverlayOpenRequest: 0 })

    render()
    expect(useBuildStore.getState().open).toBe(false)

    act(() => {
      useBuildStore.getState().openOverlay()
    })
    expect(useBuildStore.getState().open).toBe(true)

    act(() => {
      useBuildStore.getState().closeOverlay()
    })
    expect(useBuildStore.getState().open).toBe(false)
  })
})
