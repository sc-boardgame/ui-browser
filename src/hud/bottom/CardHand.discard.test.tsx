// @vitest-environment jsdom
/**
 * CardHand.discard.test.tsx — the hand's half of the Regrouping Step 9 discard hookup.
 *
 * Its own file rather than more cases in `CardHand.test.tsx`, on this folder's existing precedent
 * (`CardHand.touch.test.tsx` is M9's own file for the same reason): this behaviour needs a whole
 * live-mode fixture — `consoleStore` in live mode, `liveStore` carrying an offer and a wire view —
 * that every pre-existing case in that file must NOT have, and keeping the two apart is what keeps
 * "the mock path is untouched" checkable at a glance.
 *
 * The pure resolver has its own tests (`live/handDiscard.test.ts`), and it owns everything
 * server-shaped: where Y comes from, what composes into a command, how stale picks degrade. What
 * genuinely cannot be pulled into a pure function — and is therefore what this file covers, per the
 * hookup guide §4.4's "a component test is acceptable when the logic can't be extracted" — is the
 * REBINDING of a gesture that already meant something else:
 *
 *  1. in mock mode, and in live mode with no discard owed, a click still opens the prominent
 *     display and nothing is marked — the regression guarantee (§3.4);
 *  2. while a discard IS owed, a click marks instead, and does not open the display;
 *  3. the mark is the same set the pure resolver reports (the §5.2 property, at the DOM);
 *  4. the picks are a THIRD, independent selection cursor — `uiStore.selectedCardId` is untouched.
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Command, PlayerView as WirePlayerView } from 'sc-console/core'
import { mockCatalog } from '../../engine/fixtures/catalog'
import { mockPlayerView } from '../../engine/fixtures/playerView'
import { cardId } from '../../engine/types'
import { useGameStore } from '../../state/gameStore'
import { useUiStore } from '../../state/uiStore'
import { useUiScaleStore } from '../../state/uiScale'
import { useConsoleStore } from '../../console/consoleStore'
import { useLiveStore } from '../../live/liveStore'
import { useHandDiscardStore } from '../../live/hud/handDiscardStore'
import { PopLayerProvider } from '../common/PopLayer'
import { handCardWidthPx } from '../common/bottomCardSizes'
import { DEFAULT_HAND_CONFIG, handHoverShiftPx, handHoverStep, handMaxFanWidthPx } from '../common/handLayout'
import { CardHand } from './CardHand'

/** The fixture hand, `[0..6]` — the same seven cards every other CardHand test is written against. */
const HAND = mockPlayerView.localPlayer.hand.map((id) => id as unknown as number)

let container: HTMLDivElement
let root: Root

/** `useHoverCapable()`'s query. `true` is the desktop tier (like `CardHand.test.tsx`); `false` is
 *  the touch tier, which the mobile-lock block at the bottom of this file needs. */
function stubHoverCapable(capable = true): void {
  vi.stubGlobal(
    'matchMedia',
    (query: string) =>
      ({
        media: query,
        matches: query.includes('hover: hover') ? capable : false,
        onchange: null,
        addEventListener: () => {},
        removeEventListener: () => {},
        addListener: () => {},
        removeListener: () => {},
        dispatchEvent: () => false,
      }) as unknown as MediaQueryList,
  )
}

/** A `PlayerView` carrying only what `cardSetChoices` reads — this seat's own hand. */
function wireView(hand: number[] = HAND): WirePlayerView {
  return { player: 'p1', state: { players: [{ key: 'p1', value: { hand } }] } } as unknown as WirePlayerView
}

/** The server's canonical Step 9 offer: `cards.length` is what the player owes. */
function discardOffer(cards: number[]): Command {
  return { '@type': 'DiscardCombatCards', player: 'p1', cards } as unknown as Command
}

/** Put the app in live mode with `legal`/`wireView` cached, exactly as `liveWiring` would. */
function seedLive(legal: Command[], view: WirePlayerView | null = wireView()): void {
  useConsoleStore.setState({ activeSeat: 'p1', mapLive: true })
  useLiveStore.setState({ legal, wireView: view, legalSeq: 1, legalSeat: 'p1' })
}

beforeEach(() => {
  useGameStore.getState().seed(mockPlayerView, mockCatalog)
  useUiStore.getState().setSelectedCardId(null)
  useUiScaleStore.setState({ scale: 1 })
  useHandDiscardStore.setState({ selected: new Set() })
  // Mock mode is the DEFAULT for every case below that does not call `seedLive` itself.
  useConsoleStore.setState({ activeSeat: null, mapLive: false })
  useLiveStore.getState().clear()
  stubHoverCapable()
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  useUiStore.getState().setSelectedCardId(null)
  useHandDiscardStore.setState({ selected: new Set() })
  useConsoleStore.setState({ activeSeat: null, mapLive: false })
  useLiveStore.getState().clear()
  vi.unstubAllGlobals()
})

function render(): void {
  act(() =>
    root.render(
      <PopLayerProvider>
        <CardHand />
      </PopLayerProvider>,
    ),
  )
}

function cardEls(): HTMLElement[] {
  return [...container.querySelectorAll<HTMLElement>('.hud-hand__card')]
}

function clickCard(index: number): void {
  act(() => {
    cardEls()[index]!.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  })
}

function pickedIndexes(): number[] {
  return cardEls()
    .map((el, i) => (el.classList.contains('hud-hand__card--discard-picked') ? i : -1))
    .filter((i) => i >= 0)
}

// ─────────────────────────────────────────────────────────────────────────────────────────────
// 1 — the regression guarantee (hookup guide §3.4): nothing changes until a discard is owed
// ─────────────────────────────────────────────────────────────────────────────────────────────

describe('the pre-existing click behaviour is untouched wherever no discard is owed', () => {
  it('mock mode: a click still opens the prominent display and marks nothing', () => {
    render()
    clickCard(2)
    expect(useUiStore.getState().selectedCardId).toBe(HAND[2])
    expect(pickedIndexes()).toEqual([])
    expect(useHandDiscardStore.getState().selected.size).toBe(0)
  })

  it('live mode with no DiscardCombatCards on offer: identical — the offer is the ONLY gate', () => {
    seedLive([{ '@type': 'PassMobilizeStep', player: 'p1' } as unknown as Command])
    render()
    clickCard(2)
    expect(useUiStore.getState().selectedCardId).toBe(HAND[2])
    expect(pickedIndexes()).toEqual([])
  })

  it('renders no aria-pressed attribute at all outside the discard step', () => {
    render()
    for (const el of cardEls()) expect(el.hasAttribute('aria-pressed')).toBe(false)
  })
})

// ─────────────────────────────────────────────────────────────────────────────────────────────
// 2/3 — while a discard IS owed, a click picks, and the mark is what the resolver says
// ─────────────────────────────────────────────────────────────────────────────────────────────

describe('while the server is asking this seat to discard', () => {
  beforeEach(() => {
    // Two owed — the offer's own `cards.length`, not anything derived from the 7-card hand.
    seedLive([discardOffer([HAND[0]!, HAND[1]!])])
  })

  it('a click picks the card and marks it, instead of opening the prominent display', () => {
    render()
    clickCard(3)
    expect(pickedIndexes()).toEqual([3])
    expect(useUiStore.getState().selectedCardId).toBeNull()
  })

  it('clicking a picked card again un-picks it', () => {
    render()
    clickCard(3)
    clickCard(3)
    expect(pickedIndexes()).toEqual([])
  })

  it('picks accumulate — a discard is a SET, not a single-selection cursor', () => {
    render()
    clickCard(1)
    clickCard(4)
    clickCard(6)
    expect(pickedIndexes()).toEqual([1, 4, 6])
  })

  it('marks exactly the cards the store holds — the §5.2 property, at the DOM', () => {
    render()
    clickCard(0)
    clickCard(5)
    const marked = new Set(pickedIndexes().map((i) => HAND[i]!))
    expect(marked).toEqual(new Set([...useHandDiscardStore.getState().selected].map((id) => id as unknown as number)))
  })

  it('reflects each pick in aria-pressed, so the state is not colour-only', () => {
    render()
    clickCard(2)
    expect(cardEls()[2]!.getAttribute('aria-pressed')).toBe('true')
    expect(cardEls()[3]!.getAttribute('aria-pressed')).toBe('false')
  })

  /**
   * The third independent selection cursor, on `eventCardPlayStore`'s own precedent: picking a card
   * for the pile must not disturb `uiStore.selectedCardId` (the enlarge cursor), and vice versa —
   * one shared bit would make "look at this card" and "throw this card away" clobber each other.
   */
  it('does not touch uiStore.selectedCardId, the hand\'s unrelated enlarge cursor', () => {
    render()
    clickCard(1)
    clickCard(2)
    expect(useUiStore.getState().selectedCardId).toBeNull()
    expect(useHandDiscardStore.getState().selected.size).toBe(2)
  })

  // Click re-bound ⇒ an overlay open when the step begins would have no in-hand dismissal left, so
  // the step's opening edge clears it. See `CardHand.tsx`'s own header (the two divergences).
  it('dismisses an already-open prominent display when the step opens', () => {
    useUiStore.getState().setSelectedCardId(cardId(HAND[4]!))
    render()
    expect(useUiStore.getState().selectedCardId).toBeNull()
  })
})

// ─────────────────────────────────────────────────────────────────────────────────────────────
// 4 — the closing edge
// ─────────────────────────────────────────────────────────────────────────────────────────────

describe('the step closing drops the picks', () => {
  it('clears the selection when the offer goes away, so it cannot leak into the next round', () => {
    seedLive([discardOffer([HAND[0]!])])
    render()
    clickCard(2)
    expect(useHandDiscardStore.getState().selected.size).toBe(1)

    // The re-seed that resolves the discard: the offer is simply no longer in `legal`.
    act(() => {
      useLiveStore.setState({ legal: [], legalSeq: 2 })
    })
    expect(useHandDiscardStore.getState().selected.size).toBe(0)
    expect(pickedIndexes()).toEqual([])
  })

  it('clears when the map leaves live mode', () => {
    seedLive([discardOffer([HAND[0]!])])
    render()
    clickCard(2)
    act(() => {
      useConsoleStore.setState({ activeSeat: null, mapLive: false })
    })
    expect(useHandDiscardStore.getState().selected.size).toBe(0)
  })
})

// ─────────────────────────────────────────────────────────────────────────────────────────────
// 5 — the mobile lock
// ─────────────────────────────────────────────────────────────────────────────────────────────

/**
 * [Live feedback] *"The discard combat card 'click to select' overlaps with the click to enlarge on
 * mobile. On mobile lock the card hand to always 'enlarged' while the discard phase is active."*
 *
 * On touch the hand's own gestures are a tap (lift the cluster) and a hold (open the prominent
 * display). Making a tap ALSO pick a card gave the tap a third meaning: picking a card toggled the
 * fan back down under the player's own finger, so the cards moved as they were aimed at.
 *
 * Locking the fan open removes the conflict instead of arbitrating it. Asserted through the rendered
 * geometry — the lifted tier's `translateY` — rather than through internal state, because "the hand
 * is open" is a claim about what is on screen.
 */
describe('on touch, the hand stays lifted for the whole discard step', () => {
  /** Every card's `translateY`, parsed out of the one pinned transform string. */
  function translateYs(): number[] {
    return cardEls().map((el) => {
      const m = el.style.transform.match(/translate\([^,]+,\s*(-?[\d.]+)px\)/)
      expect(m, `no translateY in "${el.style.transform}"`).not.toBeNull()
      return Number(m![1])
    })
  }

  it('renders the lifted tier with no interaction at all, while a discard is owed', () => {
    stubHoverCapable(false) // touch
    seedLive([discardOffer([HAND[0]!, HAND[1]!])])
    render()
    const lifted = translateYs()

    // Every card is nearer the top of the screen than it would be at rest — the whole point of the
    // lock. `translateY` is "how much of this card is hidden", so lifted means strictly smaller.
    act(() => {
      useLiveStore.setState({ legal: [], legalSeq: 2 })
    })
    const resting = translateYs()
    expect(lifted).toHaveLength(resting.length)
    for (let i = 0; i < lifted.length; i++) {
      expect(lifted[i]!, `card ${i}`).toBeLessThan(resting[i]!)
    }
  })

  it('does not lock on a hover-capable device — the desktop keeps every tier it had', () => {
    stubHoverCapable(true) // mouse
    seedLive([discardOffer([HAND[0]!])])
    render()
    const duringDiscard = translateYs()

    act(() => {
      useLiveStore.setState({ legal: [], legalSeq: 2 })
    })
    // Identical: the desktop hand rests until the pointer actually enters it, discard or not.
    expect(duringDiscard).toEqual(translateYs())
  })

  it('releases the lock when the step closes, in the same frame the offer goes', () => {
    stubHoverCapable(false)
    seedLive([discardOffer([HAND[0]!])])
    render()
    const lifted = translateYs()

    act(() => {
      useLiveStore.setState({ legal: [], legalSeq: 2 })
    })
    // Not merely "different" — strictly lower, i.e. actually back at rest rather than stuck part-way.
    for (let i = 0; i < lifted.length; i++) expect(translateYs()[i]!).toBeGreaterThan(lifted[i]!)
  })
})

// ─────────────────────────────────────────────────────────────────────────────────────────────
// 6 — issue #105: a touch pick lands on the card the finger LIFTS OFF, not the one it pressed
// ─────────────────────────────────────────────────────────────────────────────────────────────

/**
 * *"When discarding combat cards, on mobile, when swiping the thumb left and right on the card hand
 * and then releasing, not the card where the thumb left is selected, but the card where it first
 * started."*
 *
 * Implicit touch pointer capture pins `pointerup` and `click` to the card the press started on, so
 * the release card is found from geometry. jsdom has no layout, so the hand's rect is stubbed and
 * the finger is placed with the same fan maths the component renders with (the touch hand is
 * locked lifted during a discard, hence the hover step and shift).
 */
describe('on touch, a slide-and-release picks the card under the release point', () => {
  const VW = 1280
  const VH = 720
  const RECT = { left: 400, top: 500, width: 300, height: 120 }
  const CENTRE_X = RECT.left + RECT.width / 2
  const COUNT = HAND.length

  function cfg() {
    return { ...DEFAULT_HAND_CONFIG, cardWidth: handCardWidthPx(VW, VH, 1), maxFanWidthPx: handMaxFanWidthPx(VW) }
  }

  /** A clientX squarely on card `index`'s visible strip of the lifted fan. */
  function xOnCard(index: number): number {
    const c = cfg()
    const step = handHoverStep(COUNT, c)
    return CENTRE_X + handHoverShiftPx(COUNT, c) + (index - (COUNT - 1) / 2) * step - c.cardWidth / 2 + step / 2
  }

  function pointer(el: Element, name: string, x: number): void {
    act(() => {
      el.dispatchEvent(
        new PointerEvent(name, { bubbles: true, cancelable: true, pointerId: 1, pointerType: 'touch', clientX: x, clientY: RECT.top }),
      )
    })
  }

  beforeEach(() => {
    Object.defineProperty(window, 'innerWidth', { value: VW, writable: true, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: VH, writable: true, configurable: true })
    stubHoverCapable(false)
    seedLive([discardOffer([HAND[0]!, HAND[1]!])])
    render()
    const hand = container.querySelector('.hud-hand') as HTMLElement
    hand.getBoundingClientRect = () =>
      ({ ...RECT, right: RECT.left + RECT.width, bottom: RECT.top + RECT.height, x: RECT.left, y: RECT.top, toJSON: () => ({}) }) as DOMRect
  })

  /** One touch gesture as the browser delivers it: every event lands on the START card. */
  function swipe(from: number, to: number): void {
    const start = cardEls()[from]!
    pointer(start, 'pointerdown', xOnCard(from))
    pointer(start, 'pointermove', xOnCard(to))
    pointer(start, 'pointerup', xOnCard(to))
    act(() => {
      start.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })
  }

  it('picks the card the thumb left, not the card it started on', () => {
    swipe(1, 5)
    expect(pickedIndexes()).toEqual([5])
  })

  it('works sliding left as well', () => {
    swipe(6, 2)
    expect(pickedIndexes()).toEqual([2])
  })

  it('a plain tap still picks the tapped card, exactly once', () => {
    swipe(3, 3)
    expect(pickedIndexes()).toEqual([3])
    swipe(3, 3)
    expect(pickedIndexes()).toEqual([])
  })

  it('still picks when the browser sends no click after a moved touch', () => {
    const start = cardEls()[0]!
    pointer(start, 'pointerdown', xOnCard(0))
    pointer(start, 'pointerup', xOnCard(4))
    expect(pickedIndexes()).toEqual([4])
    // …and the next ordinary tap is not swallowed by the previous gesture.
    swipe(2, 2)
    expect(pickedIndexes()).toEqual([2, 4])
  })
})
