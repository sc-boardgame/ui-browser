// @vitest-environment jsdom
/**
 * `CardHand.scrub.test.tsx` — the hand's two live-feedback touch changes, driven through the REAL
 * `<CardHand>` with real `PointerEvent`s.
 *
 * > on mobile device the "hold" on a combat card is way too long. […] Additionally, once held […]
 * > on one card, I want to be able to swipe my thumb left and right on the card hand to immediately
 * > swap between the card that is shown prominently.
 * >
 * > — and the correction that landed on top of it: *"Actually make the hold duration the same as on
 * > the event cards (inventory view)."*
 *
 * Two things, one gesture:
 *
 *  1. **The hold duration.** `SELECT_PRESS_MS` is now an ALIAS of `LONG_PRESS_MS` (400ms — what
 *     `<Card>`'s own long-press-to-enlarge has always used, i.e. what every card in the Inventory /
 *     common play area / combat hands answers to), not the 700 it shipped as. Pinned as an
 *     EQUALITY below, not as a literal: the point of the change is that the two can never drift,
 *     and a test asserting `=== 400` would pass just as happily if someone re-inlined a copy.
 *  2. **The scrub.** Keep the finger down after the hold and slide: the prominent display swaps to
 *     whichever card the finger is over, in a box that does not move.
 *
 * ## What this file goes out of its way to prove
 *
 * - The prominent box is **stationary**. `enlargeAnchor="prompt"` means one fixed rect for every
 *   card (`promptEnlargedRect`), so a scrub changes the card INSIDE the frame. The full
 *   `{left, top, width, height}` is snapshotted before the scrub and re-asserted after every step.
 * - **No second document listener** (hazard H4). The scrub rides the card's own `onPointerMove` —
 *   touch's implicit pointer capture delivers every move of the gesture to the element the
 *   `pointerdown` landed on — and writes through `useCardSelection`'s `select`.
 * - **Mouse is untouched**: a held mouse button still opens nothing, and therefore scrubs nothing;
 *   a mouse click still selects.
 *
 * Nothing here stubs a viewport width, a user agent or `ontouchstart` — every gate under test is a
 * `pointerType` gate (hazard H6). The one thing that IS stubbed is `getBoundingClientRect` on the
 * hand container, because jsdom has no layout at all and the scrub's arithmetic needs a real fan
 * centre to measure from; the expected indices are then derived from the same pure
 * `handCardIndexAtOffsetX` the component uses, which carries its own direct unit tests in
 * `handLayout.test.ts`.
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mockCatalog } from '../../engine/fixtures/catalog'
import { mockPlayerView } from '../../engine/fixtures/playerView'
import { useGameStore } from '../../state/gameStore'
import { useUiStore } from '../../state/uiStore'
import { useUiScaleStore } from '../../state/uiScale'
import { handCardWidthPx } from '../common/bottomCardSizes'
import { HAND_OVERFLOW, hiddenPx } from '../common/bottomOverflow'
import {
  DEFAULT_HAND_CONFIG,
  handCardHeight,
  handHoverShiftPx,
  handHoverStep,
  handMaxFanWidthPx,
  handRestStep,
} from '../common/handLayout'
import type { HandLayoutConfig } from '../common/handLayout'
import { PopLayerProvider } from '../common/PopLayer'
import { LONG_PRESS_MS, SELECT_PRESS_MS } from '../common/useLongPressHover'
import { CardHand } from './CardHand'

const VW = 1280
const VH = 720

/** The hand fixture is seven combat cards, ids 0..6 — enough for a scrub to cross several of them
 *  in both directions without hitting the clamp. */
const HAND = mockPlayerView.localPlayer.hand
const COUNT = HAND.length

/** Where the test pretends the hand's box is. Any values do; these are only meaningful relative to
 *  `FAN_CENTRE_X`, which is what the component captures when the scrub begins. */
const HAND_RECT = { left: 400, top: 500, width: 300, height: 120 }
const FAN_CENTRE_X = HAND_RECT.left + HAND_RECT.width / 2

let container: HTMLDivElement
let root: Root

function handConfig(): HandLayoutConfig {
  return {
    ...DEFAULT_HAND_CONFIG,
    cardWidth: handCardWidthPx(VW, VH, 1),
    maxFanWidthPx: handMaxFanWidthPx(VW),
  }
}

beforeEach(() => {
  vi.useFakeTimers()
  useGameStore.getState().seed(mockPlayerView, mockCatalog)
  useUiScaleStore.setState({ scale: 1 })
  useUiStore.getState().setSelectedCardId(null)
  Object.defineProperty(window, 'innerWidth', { value: VW, writable: true, configurable: true })
  Object.defineProperty(window, 'innerHeight', { value: VH, writable: true, configurable: true })
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  useUiStore.getState().setSelectedCardId(null)
  useUiScaleStore.setState({ scale: 1 })
  vi.useRealTimers()
})

function render(): void {
  act(() => {
    root.render(
      <PopLayerProvider>
        <CardHand />
      </PopLayerProvider>,
    )
  })
  // jsdom reports a zero rect for everything; the scrub measures the fan's centre from this one.
  const el = handEl()
  el.getBoundingClientRect = () =>
    ({
      ...HAND_RECT,
      right: HAND_RECT.left + HAND_RECT.width,
      bottom: HAND_RECT.top + HAND_RECT.height,
      x: HAND_RECT.left,
      y: HAND_RECT.top,
      toJSON: () => ({}),
    }) as DOMRect
}

const handEl = () => container.querySelector('.hud-hand') as HTMLElement
const handCards = () => Array.from(container.querySelectorAll('.hud-hand__card')) as HTMLElement[]
const selected = () => useUiStore.getState().selectedCardId

/** The portaled prominent display, and the art it is currently showing. */
const enlargedEl = () => document.querySelector('.hud-card-enlarged') as HTMLElement | null
const enlargedSrc = () => enlargedEl()?.querySelector('img')?.getAttribute('src') ?? null
const enlargedRect = () => {
  const el = enlargedEl()
  if (!el) return null
  const { left, top, width, height } = el.style
  return { left, top, width, height }
}

/** Which cards claim the `--selected` modifier — proof the FAN agrees with the store, not just the
 *  store with itself. */
const selectedIndices = () =>
  handCards().flatMap((el, i) => (el.classList.contains('hud-hand__card--selected') ? [i] : []))

interface PointerOpts {
  type?: string
  id?: number
  x?: number
  y?: number
}

function dispatchPointer(el: Element, name: string, opts: PointerOpts = {}): void {
  const { type = 'touch', id = 1, x = FAN_CENTRE_X, y = HAND_RECT.top } = opts
  act(() => {
    el.dispatchEvent(
      new PointerEvent(name, {
        bubbles: true,
        cancelable: true,
        pointerId: id,
        pointerType: type,
        clientX: x,
        clientY: y,
      }),
    )
  })
}

function advance(ms: number): void {
  act(() => {
    vi.advanceTimersByTime(ms)
  })
}

function clickOn(el: Element): void {
  act(() => {
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  })
}

/** The lift tier every card in the fan is currently painting, parsed out of the pinned
 *  `translate(x, y) rotate(d)` transform (the same reader `useClusterLift.test.tsx` uses). */
function liftYs(): number[] {
  return handCards().map((el) => Number(/,\s*(-?[\d.]+)px\)/.exec(el.style.transform)?.[1] ?? NaN))
}
function liftPx(state: 'rest' | 'clusterHover'): number {
  return hiddenPx(Math.round(handCardHeight(handConfig())), HAND_OVERFLOW, state)
}

/**
 * A clientX that lands squarely on card `index`'s VISIBLE strip — half a step past its own left
 * edge, which under any overlap is a point card `index` is the frontmost card over. Derived from
 * the same fan geometry the component renders with, so this file never hard-codes a pixel.
 *
 * (`handCardIndexAtOffsetX`'s own unit tests prove the mapping; this only has to place the finger.)
 */
function xOnCard(
  index: number,
  step = handRestStep(COUNT, handConfig()),
  shiftX = 0,
): number {
  const cfg = handConfig()
  const centreOffset = (index - (COUNT - 1) / 2) * step
  // `shiftX` is the hovered fan's leftward offset ([live feedback] *"when hovering the card hand
  // should expand to the left"* — `handHoverShiftPx`). It is 0 for a resting fan, which is the
  // state every case below but the tap-lifted one is in; where it is not 0, the finger has to be
  // placed against the fan that is actually on screen, not against a notionally centred one.
  return FAN_CENTRE_X + shiftX + centreOffset - cfg.cardWidth / 2 + step / 2
}

/** Press and hold card `index` until the prominent display opens, leaving the finger DOWN. */
function holdOpen(index: number, id = 1): void {
  dispatchPointer(handCards()[index]!, 'pointerdown', { id, x: xOnCard(index) })
  advance(SELECT_PRESS_MS)
}

// ─────────────────────────────────────────────────────────────────────────────────────────────
// 1. The hold duration
// ─────────────────────────────────────────────────────────────────────────────────────────────

describe('the hold duration is the same one every other card in the app uses', () => {
  it('SELECT_PRESS_MS IS LONG_PRESS_MS — one constant, not two that can drift', () => {
    // The live ask: *"make the hold duration the same as on the event cards (inventory view)"*.
    // That surface is `<Card enlargeOnHover>` at `useLongPressHover`'s DEFAULT `pressMs`, i.e.
    // `LONG_PRESS_MS` — the Inventory's `TechnologyTile`, `CommonPlayArea`, `CombatHands` and
    // `CombatCardSlots` all sit on it. Asserted as an identity rather than as `=== 400`: a literal
    // would still pass if the alias were replaced by a copy of the number, which is the exact
    // regression this pin exists to catch.
    expect(SELECT_PRESS_MS).toBe(LONG_PRESS_MS)
  })

  it('a hold of exactly SELECT_PRESS_MS opens the pressed card', () => {
    render()
    holdOpen(3)
    expect(selected()).toBe(HAND[3])
    expect(enlargedEl()).not.toBeNull()
  })

  it('a hold one millisecond short of it opens nothing — and releasing still LIFTS the cluster', () => {
    render()
    dispatchPointer(handCards()[3]!, 'pointerdown', { x: xOnCard(3) })
    advance(SELECT_PRESS_MS - 1)
    expect(selected()).toBeNull()

    dispatchPointer(handCards()[3]!, 'pointerup', { x: xOnCard(3) })
    clickOn(handCards()[3]!)
    // The short press was a TAP: it lifts the hand and selects nothing (H5, 05 §4.3).
    expect(selected()).toBeNull()
    expect(liftYs()).toEqual(Array(COUNT).fill(liftPx('clusterHover')))
  })
})

// ─────────────────────────────────────────────────────────────────────────────────────────────
// 2. The scrub
// ─────────────────────────────────────────────────────────────────────────────────────────────

describe('swipe-to-scrub — sliding after the hold swaps which card is prominent', () => {
  it('sliding LEFT walks the prominent display down the fan; sliding RIGHT walks it back', () => {
    render()
    holdOpen(4)
    expect(selected()).toBe(HAND[4])

    // Left, one card at a time.
    for (const target of [3, 2, 1, 0]) {
      dispatchPointer(handCards()[4]!, 'pointermove', { x: xOnCard(target) })
      expect(selected()).toBe(HAND[target])
      expect(selectedIndices()).toEqual([target])
    }

    // …and right again, back past where it started.
    for (const target of [1, 2, 3, 4, 5, 6]) {
      dispatchPointer(handCards()[4]!, 'pointermove', { x: xOnCard(target) })
      expect(selected()).toBe(HAND[target])
      expect(selectedIndices()).toEqual([target])
    }
  })

  it('the ART in the prominent display changes with it — it is a different card, not just a class', () => {
    render()
    holdOpen(1)
    expect(enlargedSrc()).toBe(`/assets/cards/combat/${HAND[1]}.jpg`)

    dispatchPointer(handCards()[1]!, 'pointermove', { x: xOnCard(5) })
    expect(enlargedSrc()).toBe(`/assets/cards/combat/${HAND[5]}.jpg`)
  })

  it('the prominent display`s RECT is byte-identical at every step — the box does not move', () => {
    render()
    holdOpen(2)
    const rect = enlargedRect()
    expect(rect).not.toBeNull()

    for (const target of [0, 3, 6, 1, 4]) {
      dispatchPointer(handCards()[2]!, 'pointermove', { x: xOnCard(target) })
      expect(selected()).toBe(HAND[target])
      // `promptEnlargedRect` takes only the viewport and the ui-scale, so every card opens in the
      // SAME fixed frame — the scrub swaps the card inside a stationary box (iteration 14 item 4's
      // *"this prominent display position should be fixed"*, which the scrub must not undo).
      expect(enlargedRect()).toEqual(rect)
    }
  })

  it('clamps at both ends rather than closing — sliding off the fan keeps the outermost card open', () => {
    render()
    holdOpen(3)

    dispatchPointer(handCards()[3]!, 'pointermove', { x: FAN_CENTRE_X - 5000 })
    expect(selected()).toBe(HAND[0])

    dispatchPointer(handCards()[3]!, 'pointermove', { x: FAN_CENTRE_X + 5000 })
    expect(selected()).toBe(HAND[COUNT - 1])
  })

  it('scrubbing back over the card the hold opened re-shows it — a scrub SETS, it never toggles', () => {
    render()
    holdOpen(2)
    dispatchPointer(handCards()[2]!, 'pointermove', { x: xOnCard(5) })
    expect(selected()).toBe(HAND[5])

    dispatchPointer(handCards()[2]!, 'pointermove', { x: xOnCard(2) })
    expect(selected()).toBe(HAND[2])
    expect(enlargedEl()).not.toBeNull()
  })

  it('RELEASE ends the scrub and leaves the last-scrubbed card selected', () => {
    render()
    holdOpen(1)
    dispatchPointer(handCards()[1]!, 'pointermove', { x: xOnCard(5) })
    expect(selected()).toBe(HAND[5])

    dispatchPointer(handCards()[1]!, 'pointerup', { x: xOnCard(5) })
    clickOn(handCards()[1]!)
    expect(selected()).toBe(HAND[5])

    // The finger is up: further movement over the hand must not drag the selection with it.
    dispatchPointer(handCards()[1]!, 'pointermove', { x: xOnCard(0) })
    expect(selected()).toBe(HAND[5])
  })

  it('pointercancel ends it too, keeping the last card', () => {
    render()
    holdOpen(6)
    dispatchPointer(handCards()[6]!, 'pointermove', { x: xOnCard(2) })
    expect(selected()).toBe(HAND[2])

    dispatchPointer(handCards()[6]!, 'pointercancel', { x: xOnCard(2) })
    dispatchPointer(handCards()[6]!, 'pointermove', { x: xOnCard(5) })
    expect(selected()).toBe(HAND[2])
  })

  it('a press that never reached the hold threshold does NOT scrub — sliding selects nothing', () => {
    render()
    dispatchPointer(handCards()[3]!, 'pointerdown', { x: xOnCard(3) })
    advance(SELECT_PRESS_MS - 1)
    dispatchPointer(handCards()[3]!, 'pointermove', { x: xOnCard(0) })
    expect(selected()).toBeNull()

    // …and the travel past `CLICK_TRAVEL_THRESHOLD_PX` cancelled the timer (H5), so waiting the
    // rest of the hold out opens nothing either: a swipe is not a hold that happens to be moving.
    advance(SELECT_PRESS_MS)
    expect(selected()).toBeNull()
  })

  it('a SECOND finger`s moves are ignored — one pointer owns the scrub', () => {
    render()
    holdOpen(4, 1)
    expect(selected()).toBe(HAND[4])

    dispatchPointer(handCards()[4]!, 'pointermove', { id: 2, x: xOnCard(0) })
    expect(selected()).toBe(HAND[4])

    dispatchPointer(handCards()[4]!, 'pointermove', { id: 1, x: xOnCard(0) })
    expect(selected()).toBe(HAND[0])
  })

  it('scrubs against the HOVER fan when the hand was tap-lifted first — the geometry on screen wins', () => {
    render()
    // Tap the hand: it lifts, and the fan re-spreads to `handHoverStep`.
    dispatchPointer(handEl(), 'pointerdown', { x: FAN_CENTRE_X })
    dispatchPointer(handEl(), 'pointerup', { x: FAN_CENTRE_X })
    clickOn(handEl())
    expect(liftYs()).toEqual(Array(COUNT).fill(liftPx('clusterHover')))

    const hoverStep = handHoverStep(COUNT, handConfig())
    // …and it also SHIFTS LEFT by the per-side overshoot ([live feedback] *"when hovering the card
    // hand should expand to the left"*). Both terms have to be fed in, or the finger is placed
    // against a fan that is not on screen — which is exactly the bug this case now catches: with
    // only the step corrected, a mid-fan x lands a whole card off (the shift is 66px against a
    // 62.5px hover step at 1280×720).
    const shiftX = handHoverShiftPx(COUNT, handConfig())
    expect(shiftX).toBeLessThan(0)

    holdOpen(3)
    expect(selected()).toBe(HAND[3])
    for (const target of [6, 1, 4, 0, 5]) {
      dispatchPointer(handCards()[3]!, 'pointermove', { x: xOnCard(target, hoverStep, shiftX) })
      expect(selected()).toBe(HAND[target])
    }
  })
})

// ─────────────────────────────────────────────────────────────────────────────────────────────
// 3. The two things the scrub was not allowed to break
// ─────────────────────────────────────────────────────────────────────────────────────────────

describe('mouse behaviour is unchanged', () => {
  it('a held mouse button opens nothing, and therefore scrubs nothing', () => {
    render()
    dispatchPointer(handCards()[3]!, 'pointerdown', { type: 'mouse', x: xOnCard(3) })
    advance(SELECT_PRESS_MS * 10)
    expect(selected()).toBeNull()

    dispatchPointer(handCards()[3]!, 'pointermove', { type: 'mouse', x: xOnCard(0) })
    expect(selected()).toBeNull()
  })

  it('a mouse CLICK still selects the clicked card', () => {
    render()
    dispatchPointer(handCards()[2]!, 'pointerdown', { type: 'mouse', x: xOnCard(2) })
    dispatchPointer(handCards()[2]!, 'pointerup', { type: 'mouse', x: xOnCard(2) })
    clickOn(handCards()[2]!)
    expect(selected()).toBe(HAND[2])
  })

  it('a mouse click on the already-selected card still TOGGLES it closed', () => {
    render()
    dispatchPointer(handCards()[2]!, 'pointerdown', { type: 'mouse', x: xOnCard(2) })
    clickOn(handCards()[2]!)
    expect(selected()).toBe(HAND[2])
    clickOn(handCards()[2]!)
    expect(selected()).toBeNull()
  })
})

describe('hazard H4 — the scrub adds no listener of its own', () => {
  it('the hand still installs exactly ONE document-level pointerdown listener', () => {
    const addSpy = vi.spyOn(document, 'addEventListener')
    render()
    expect(addSpy.mock.calls.filter(([type]) => type === 'pointerdown')).toHaveLength(1)
    addSpy.mockRestore()
  })

  it('a whole hold-and-scrub gesture adds none either', () => {
    render()
    const addSpy = vi.spyOn(document, 'addEventListener')
    holdOpen(2)
    dispatchPointer(handCards()[2]!, 'pointermove', { x: xOnCard(5) })
    dispatchPointer(handCards()[2]!, 'pointerup', { x: xOnCard(5) })
    expect(addSpy.mock.calls.filter(([type]) => type === 'pointerdown')).toHaveLength(0)
    addSpy.mockRestore()
  })

  it('the shared click-away still dismisses a scrubbed-to selection', () => {
    render()
    holdOpen(0)
    dispatchPointer(handCards()[0]!, 'pointermove', { x: xOnCard(4) })
    dispatchPointer(handCards()[0]!, 'pointerup', { x: xOnCard(4) })
    expect(selected()).toBe(HAND[4])

    const outside = document.createElement('div')
    document.body.appendChild(outside)
    dispatchPointer(outside, 'pointerdown')
    expect(selected()).toBeNull()
    outside.remove()
  })
})
