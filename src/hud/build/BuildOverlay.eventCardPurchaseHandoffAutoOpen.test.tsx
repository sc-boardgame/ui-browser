// @vitest-environment jsdom
/**
 * `<BuildOverlay>` + `<CommandsArea>` together — the FULL M12 loop (Iteration 12, M12; doc
 * `.../iteration12/01-event-card-action-matrix.md` §4.5, `04-milestones.md` §2.6 M12).
 *
 * `EventCardOptionsRow.test.tsx` (`src/live/hud/`) pins the TRIGGER half in isolation — selecting a
 * purchase-handoff card bumps `uiStore.buildOverlayOpenRequest`, and an unrelated re-render does
 * not bump it again. `BuildOverlay.eventCardHandoff.test.tsx` pins the RECEIVER half in isolation —
 * a bump of that same field flips `buildStore.open`, and closing it does not spring back open on
 * an unrelated re-render. Neither file proves the two halves chained together actually behave —
 * that selecting the card in a REAL tray/bar tree opens the REAL overlay, and that closing the
 * REAL overlay while the card stays selected does not reopen it — which is exactly the "open/close
 * loop" hazard this milestone's own brief names as the most likely way this change goes wrong. This
 * file mounts both real components in one tree and drives that loop end to end.
 *
 * Mock mode is enough for this: `useOverlayPage()`/`useCardFundedTechnologiesOnOffer()` both
 * degrade to `null`/`[]` regardless of session state (as `BuildOverlay.eventCardHandoff.test.tsx`'s
 * own header notes), so this is a pure test of the trigger→open→close→no-reopen chain, not of
 * which Build overlay PAGE it lands on.
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Command, EventCardDefJson, PlayerView as WirePlayerView, SubmitResult } from 'sc-console/core'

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
import { useBuildStore } from './buildStore'
import { BuildOverlay } from './BuildOverlay'

const cmd = (o: Record<string, unknown>): Command => o as unknown as Command

const TECHNOLOGICAL_ADVANCE = 33 // bucket C — `GrantsTechnology(false)`, the technology handoff
const BASE_CONSTRUCTION = 36 // bucket C — `GrantsBuildingOrModule(false)`, the buildings handoff

const UI: Record<number, CardId> = {
  [TECHNOLOGICAL_ADVANCE]: cardId(uiEventCardId(TECHNOLOGICAL_ADVANCE)),
  [BASE_CONSTRUCTION]: cardId(uiEventCardId(BASE_CONSTRUCTION)),
}

function def(id: number, printedName: string, effects: EventCardDefJson['effects']): EventCardDefJson {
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

function recordingSession(result: SubmitResult = { ok: true, events: [] } as unknown as SubmitResult) {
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
          { '@kind': 'RegroupingFrame', step: 'PLAY_EVENT_CARDS', owesDiscard: [], pendingStrategyChoices: [] },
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
// `EventCardOptionsRow.test.tsx`'s sibling `seed()`, which never mounts that far). Only
// `resourceCardIdByUiId` is exercised by anything this file's cards reach
// (`resourceTypeByWireCardKey` in `technologyCost.ts`/`cardFundedPurchase.ts`), so an otherwise-
// empty index is enough — never `{}`, which is truthy but has no map to iterate.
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
  useConsoleStore.setState({ activeSeat: 'p1', mapLive: true, pendingConfirm: null, open: false, notices: [] })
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
    // The bar offers only the way back.
    expect([...container.querySelectorAll('.live-commands__row')].map((r) => r.textContent)).toEqual(['Back'])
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
    expect([...container.querySelectorAll('.live-commands__row')].map((r) => r.textContent)).toEqual(['Back'])
  })

  it('ordinary purchases are unaffected: the manual open path (no event card selected) still works, untouched', () => {
    setLiveSession(null) // mock mode — no event-card plan can exist at all
    useUiStore.setState({ buildOverlayOpenRequest: 0 })

    render()
    // Nothing selected, no live session: the event-card machinery never fires, and the overlay
    // stays closed until the player (or, here, the manual "Build" button's own action) asks for it
    // — proving this milestone added a NEW trigger without touching the existing one.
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
