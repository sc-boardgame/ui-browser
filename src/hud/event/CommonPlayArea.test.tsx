// @vitest-environment jsdom
/**
 * <CommonPlayArea> — the M6 top-left corner (iteration 12, R-B, doc
 * `.../iteration12/03-new-surfaces.md` §2.2). Two things this milestone's own bar calls out by
 * name (doc `.../iteration12/05-testing.md` §2, M5/M6 row):
 *
 *  1. "zero common cards ⇒ the component renders `null`, not an empty box" — R-B's own wording.
 *  2. THE MANDATORY H8 ASSERTION: "a common-play-area card appears top-left and NOT in the
 *     bottom-bar strip." A test that only checks the new corner INCLUDES a common card would stay
 *     green even if `eventCardsInPlay` still carried it too (the exact double-render defect H8
 *     names) — so this file renders `<CommonPlayArea>` and `<EventCardsInPlay>` SIDE BY SIDE off
 *     the same store and asserts the card is in exactly one of the two DOM trees, never both.
 *
 * Uses `react-dom/client` + `react`'s own `act` directly (no testing-library — not a repo
 * dependency), mirroring `EventCardTray.test.tsx`/`RetreatPicker.test.tsx`/`CommandsArea.test.tsx`.
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { useGameStore } from '../../state/gameStore'
import { CommonPlayArea } from './CommonPlayArea'
import { EventCardsInPlay } from '../bottom/EventCardsInPlay'
import type { CardId } from '../../engine/types'
import { cardId } from '../../engine/types'

const COMMON_CARD = cardId(901)
const IN_PLAY_CARD = cardId(902)

function catalogWithCards(ids: CardId[]) {
  return {
    units: {},
    cards: Object.fromEntries(ids.map((id) => [id, { id, name: `Card ${id}` }])),
    cardBackArt: '',
    planetsMeta: {},
    resourceHeaders: { crystal: '', gas: '' },
    buildTracks: { terran: [], protoss: [], zerg: [] },
    raceBuildCosts: {
      terran: { worker: { crystal: 0, gas: 0 }, transport: { crystal: 0, gas: 0 }, base: { crystal: 0, gas: 0 } },
      protoss: { worker: { crystal: 0, gas: 0 }, transport: { crystal: 0, gas: 0 }, base: { crystal: 0, gas: 0 } },
      zerg: { worker: { crystal: 0, gas: 0 }, transport: { crystal: 0, gas: 0 }, base: { crystal: 0, gas: 0 } },
    },
    buildings: {},
    modules: {},
  } as unknown as ReturnType<typeof useGameStore.getState>['catalog']
}

function setLocalPlayerEventCards(opts: { eventCardsInPlay: CardId[]; eventCardsInCommonPlay?: CardId[] }) {
  useGameStore.setState((s) => ({
    localPlayer: {
      ...s.localPlayer,
      eventCardsInPlay: opts.eventCardsInPlay,
      eventCardsInCommonPlay: opts.eventCardsInCommonPlay,
    },
  }))
}

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  useGameStore.setState({ catalog: catalogWithCards([COMMON_CARD, IN_PLAY_CARD]) })
  container = document.createElement('div')
  document.body.appendChild(container)
})

afterEach(() => {
  act(() => {
    root.unmount()
  })
  container.remove()
})

function mountCommonPlayAreaOnly() {
  act(() => {
    root = createRoot(container)
    root.render(<CommonPlayArea />)
  })
}

function mountBoth() {
  act(() => {
    root = createRoot(container)
    root.render(
      <>
        <CommonPlayArea />
        <EventCardsInPlay />
      </>,
    )
  })
}

function corner() {
  return container.querySelector('.common-play-area')
}
function strip() {
  return container.querySelector('.hud-event-cards')
}

describe('<CommonPlayArea> — empty gate (R-B: "only when there is actually something in the common playarea")', () => {
  it('renders null when eventCardsInCommonPlay is absent (mock fixtures / pre-i12 literals)', () => {
    setLocalPlayerEventCards({ eventCardsInPlay: [], eventCardsInCommonPlay: undefined })
    mountCommonPlayAreaOnly()
    expect(corner()).toBeNull()
  })

  it('renders null when eventCardsInCommonPlay is an empty array', () => {
    setLocalPlayerEventCards({ eventCardsInPlay: [], eventCardsInCommonPlay: [] })
    mountCommonPlayAreaOnly()
    expect(corner()).toBeNull()
  })
})

describe('<CommonPlayArea> — renders the corner when non-empty', () => {
  it('renders one card preview per id in eventCardsInCommonPlay', () => {
    setLocalPlayerEventCards({ eventCardsInPlay: [], eventCardsInCommonPlay: [COMMON_CARD] })
    mountCommonPlayAreaOnly()
    const el = corner()
    expect(el).not.toBeNull()
    expect(el!.querySelectorAll('[role="img"]').length).toBe(1)
    expect(el!.querySelector(`[aria-label="Card ${COMMON_CARD}"]`)).not.toBeNull()
  })
})

// [H8, the mandatory assertion] The exact defect: a filter that ADDS `InCommonPlayArea` to the new
// field WITHOUT REMOVING it from `eventCardsInPlay`'s allowlist draws every common card twice.
// This is proven at the RENDER layer, not just the projection layer — both components read off
// the SAME `localPlayer` snapshot, exactly as they do in the real HudOverlay tree.
describe('<CommonPlayArea> + <EventCardsInPlay> — H8: exactly one place each card renders', () => {
  it('a common-play-area card appears in the top-left corner and is ABSENT from the bottom-bar strip', () => {
    setLocalPlayerEventCards({ eventCardsInPlay: [IN_PLAY_CARD], eventCardsInCommonPlay: [COMMON_CARD] })
    mountBoth()

    expect(corner()!.querySelector(`[aria-label="Card ${COMMON_CARD}"]`)).not.toBeNull()
    expect(strip()!.querySelector(`[aria-label="Card ${COMMON_CARD}"]`)).toBeNull()
  })

  it('an ordinary in-play-area card appears in the bottom-bar strip and is ABSENT from the top-left corner', () => {
    setLocalPlayerEventCards({ eventCardsInPlay: [IN_PLAY_CARD], eventCardsInCommonPlay: [COMMON_CARD] })
    mountBoth()

    expect(strip()!.querySelector(`[aria-label="Card ${IN_PLAY_CARD}"]`)).not.toBeNull()
    expect(corner()!.querySelector(`[aria-label="Card ${IN_PLAY_CARD}"]`)).toBeNull()
  })
})
