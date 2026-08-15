// @vitest-environment jsdom
/**
 * `useClusterLift.test.tsx` — Iteration 14, **M9** (docs
 * `.../iteration14/05-prominent-display-and-touch.md` §4, `06-milestones.md` M9 done-when #2, #3,
 * #5; hazards H4, H5, H6).
 *
 * The gesture table in 05 §4.5, executed. Everything is driven through the REAL
 * `<EventCardsInPlay>` — a genuine cluster wired exactly as the hand and `<TechnologiesInPlay>` are
 * (`useClusterLift` on the container, `useLongPressHover({ pressMs: SELECT_PRESS_MS })` per card,
 * `useCardSelection` for the slot) — rather than through a hand-written harness, because a harness
 * proves the hook and this milestone's actual risk is the WIRING: which handler sits on which
 * element, and what a browser's real pointerdown → pointerup → click sequence does to the pair of
 * them. Same reason `06-milestones.md` M9 done-when #3 says "through the same component".
 *
 * ## The matrix (done-when #2 and #3, one `describe` each)
 *
 * | gesture (`pointerType`)              | lifts? | selects? |
 * |--------------------------------------|--------|----------|
 * | tap the cluster (`touch`)            | yes    | no       |
 * | tap it again (`touch`)               | drops  | no       |
 * | hold a card 700 ms (`touch`)         | no¹    | yes      |
 * | tap a card, then its click (`touch`) | yes    | **no** (H5) |
 * | drag past the threshold (`touch`)    | no     | no       |
 * | pointer enters/leaves (`mouse`)      | yes/drops | no    |
 * | press+release the cluster (`mouse`)  | no     | no       |
 * | click a card (`mouse`)               | —      | yes      |
 *
 * ¹ the release after a hold that opened a card is not a tap — `cancelTap()`, 05 §4.1's "and no
 * long-press select fired on this pointer".
 *
 * `pointerType: 'touch'` is dispatched on real `PointerEvent`s; nothing here stubs a viewport
 * width, a user agent, or `ontouchstart`, because none of those is what any of this is gated on
 * (hazard H6).
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mockCatalog } from '../../engine/fixtures/catalog'
import { mockPlayerView } from '../../engine/fixtures/playerView'
import { CLICK_TRAVEL_THRESHOLD_PX } from '../../scene/sceneConstants'
import { useGameStore } from '../../state/gameStore'
import { useUiStore } from '../../state/uiStore'
import { useUiScaleStore } from '../../state/uiScale'
import { CardHand } from '../bottom/CardHand'
import { EventCardsInPlay } from '../bottom/EventCardsInPlay'
import { handCardWidthPx, inPlayCardWidthPx } from './bottomCardSizes'
import { HAND_OVERFLOW, IN_PLAY_OVERFLOW, hiddenPx } from './bottomOverflow'
import { CARD_ASPECT } from './cardGeometry'
import { DEFAULT_HAND_CONFIG, handCardHeight, handMaxFanWidthPx } from './handLayout'
import { PopLayerProvider } from './PopLayer'
import { SELECT_PRESS_MS } from './useLongPressHover'

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  vi.useFakeTimers()
  useGameStore.getState().seed(mockPlayerView, mockCatalog)
  useUiScaleStore.setState({ scale: 1 })
  useUiStore.getState().setSelectedCardId(null)
  Object.defineProperty(window, 'innerWidth', { value: 1280, writable: true, configurable: true })
  Object.defineProperty(window, 'innerHeight', { value: 720, writable: true, configurable: true })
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
        <EventCardsInPlay />
      </PopLayerProvider>,
    )
  })
}

const stripEl = () => container.querySelector('.hud-event-cards') as HTMLElement
const cardEls = () => Array.from(container.querySelectorAll('.hud-event-cards__card')) as HTMLElement[]

/** The two `translateY` values this strip can ever paint — its own `hiddenPx` at the two states.
 *  Reading them from `bottomOverflow.ts` rather than hard-coding pixels keeps this file honest if
 *  M7's fractions are ever retuned. */
function liftGeometry() {
  const h = Math.round(inPlayCardWidthPx(1280, 720, 1) * CARD_ASPECT)
  return {
    rest: `translateY(${hiddenPx(h, IN_PLAY_OVERFLOW, 'rest')}px)`,
    lifted: `translateY(${hiddenPx(h, IN_PLAY_OVERFLOW, 'clusterHover')}px)`,
  }
}

/** Every card's transform, so "the cluster lifted" is asserted for the CLUSTER and not for one
 *  card that happened to move. [fix, "in-play strips under-visible"] The `translateY` lives on
 *  `.hud-event-cards__card-shift` now, not on `.hud-event-cards__card` itself — the bottom-anchored
 *  `frame`/`shift` split `EventCardsInPlay.css` uses (same mechanism `DrawDiscardPiles` uses for the
 *  piles). `cardEls()` still targets the FRAME on purpose: every pointer/click dispatch below is
 *  aimed at the same element `EventCardsInPlay.tsx` attaches its handlers to, which did not move. */
const transforms = () =>
  cardEls().map((el) => (el.querySelector('.hud-event-cards__card-shift') as HTMLElement).style.transform)

function isLifted(): boolean {
  const { lifted } = liftGeometry()
  return transforms().every((t) => t === lifted)
}

function isAtRest(): boolean {
  const { rest } = liftGeometry()
  return transforms().every((t) => t === rest)
}

interface PointerOpts {
  type?: string
  id?: number
  x?: number
  y?: number
}

function dispatchPointer(el: Element, name: string, opts: PointerOpts = {}): void {
  const { type = 'touch', id = 1, x = 0, y = 0 } = opts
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

/** A browser's full tap: pointerdown, pointerup, and the `click` it synthesises afterwards — the
 *  sequence hazard H5 is about. jsdom does not synthesise the click, so the test does. */
function tap(el: Element, opts: PointerOpts = {}): void {
  dispatchPointer(el, 'pointerdown', opts)
  dispatchPointer(el, 'pointerup', opts)
  act(() => {
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  })
}

function advance(ms: number): void {
  act(() => {
    vi.advanceTimersByTime(ms)
  })
}

/** React derives `onPointerEnter`/`onPointerLeave` from the BUBBLING `pointerover`/`pointerout`
 *  pair — `CardHand.test.tsx`'s note, reused verbatim. */
function mouseEnterFromOutside(target: Element): void {
  act(() => {
    target.dispatchEvent(
      new PointerEvent('pointerover', { bubbles: true, pointerType: 'mouse', relatedTarget: null }),
    )
  })
}
function mouseLeaveToOutside(target: Element): void {
  act(() => {
    target.dispatchEvent(
      new PointerEvent('pointerout', {
        bubbles: true,
        pointerType: 'mouse',
        relatedTarget: document.body,
      }),
    )
  })
}

const selected = () => useUiStore.getState().selectedCardId

// ─────────────────────────────────────────────────────────────────────────────────────────────
// Done-when #2 — the whole touch matrix
// ─────────────────────────────────────────────────────────────────────────────────────────────

describe('touch (done-when #2) — tap the cluster lifts it, tap again drops it (05 §4.1)', () => {
  it('starts at rest', () => {
    render()
    expect(cardEls().length).toBe(3)
    expect(isAtRest()).toBe(true)
  })

  it('a tap on the cluster LIFTS it', () => {
    render()
    tap(stripEl())
    expect(isLifted()).toBe(true)
  })

  it('a second tap DROPS it', () => {
    render()
    tap(stripEl())
    expect(isLifted()).toBe(true)
    tap(stripEl())
    expect(isAtRest()).toBe(true)
  })

  it('a tap ON A CARD lifts the cluster too — the ask\'s gesture is "the general card area"', () => {
    render()
    tap(cardEls()[0]!)
    expect(isLifted()).toBe(true)
  })

  it('a pointerdown outside the cluster drops the lift (the shared listener, H4)', () => {
    render()
    tap(stripEl())
    expect(isLifted()).toBe(true)

    const outside = document.createElement('div')
    document.body.appendChild(outside)
    dispatchPointer(outside, 'pointerdown')
    expect(isAtRest()).toBe(true)
    outside.remove()
  })
})

describe('touch (done-when #2) — hold a card for SELECT_PRESS_MS opens the prominent display (05 §4.2)', () => {
  it('selects the held card after SELECT_PRESS_MS', () => {
    render()
    dispatchPointer(cardEls()[0]!, 'pointerdown')
    expect(selected()).toBeNull()
    advance(SELECT_PRESS_MS)
    expect(selected()).toBe(mockPlayerView.localPlayer.eventCardsInPlay[0])
  })

  it('does NOT select before SELECT_PRESS_MS elapses', () => {
    render()
    dispatchPointer(cardEls()[0]!, 'pointerdown')
    advance(SELECT_PRESS_MS - 1)
    expect(selected()).toBeNull()
  })

  it('selects the card that was actually held, not the first one', () => {
    render()
    dispatchPointer(cardEls()[2]!, 'pointerdown')
    advance(SELECT_PRESS_MS)
    expect(selected()).toBe(mockPlayerView.localPlayer.eventCardsInPlay[2])
  })

  it('the selection SURVIVES the pointerup — the no-op onHoverEnd, not a retraction', () => {
    render()
    dispatchPointer(cardEls()[0]!, 'pointerdown')
    advance(SELECT_PRESS_MS)
    dispatchPointer(cardEls()[0]!, 'pointerup')
    expect(selected()).toBe(mockPlayerView.localPlayer.eventCardsInPlay[0])
  })

  it('the release after a hold does NOT also toggle the cluster lift (cancelTap, 05 §4.1)', () => {
    render()
    dispatchPointer(cardEls()[0]!, 'pointerdown')
    advance(SELECT_PRESS_MS)
    dispatchPointer(cardEls()[0]!, 'pointerup')
    expect(isAtRest()).toBe(true)
  })

  it('a pointercancel mid-hold opens nothing', () => {
    render()
    dispatchPointer(cardEls()[0]!, 'pointerdown')
    advance(SELECT_PRESS_MS / 2)
    dispatchPointer(cardEls()[0]!, 'pointercancel')
    advance(SELECT_PRESS_MS)
    expect(selected()).toBeNull()
  })
})

describe('touch (done-when #2) — a TAP on a card must not select (hazard H5, 05 §4.3)', () => {
  it('tap → pointerup → the browser`s click: still nothing selected', () => {
    render()
    tap(cardEls()[0]!)
    expect(selected()).toBeNull()
  })

  it('the same tap DID lift the cluster — the two halves of §4.1/§4.3 in one gesture', () => {
    render()
    tap(cardEls()[0]!)
    expect(selected()).toBeNull()
    expect(isLifted()).toBe(true)
  })

  it('a short press well under SELECT_PRESS_MS selects nothing either', () => {
    render()
    dispatchPointer(cardEls()[1]!, 'pointerdown')
    advance(SELECT_PRESS_MS / 2)
    dispatchPointer(cardEls()[1]!, 'pointerup')
    act(() => {
      cardEls()[1]!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    })
    expect(selected()).toBeNull()
  })
})

describe('touch (done-when #2) — a drag past CLICK_TRAVEL_THRESHOLD_PX neither lifts nor selects', () => {
  const past = CLICK_TRAVEL_THRESHOLD_PX + 1

  it('dragging across the cluster does not lift it', () => {
    render()
    dispatchPointer(stripEl(), 'pointerdown', { x: 0, y: 0 })
    dispatchPointer(stripEl(), 'pointermove', { x: past, y: 0 })
    dispatchPointer(stripEl(), 'pointerup', { x: past, y: 0 })
    expect(isAtRest()).toBe(true)
  })

  it('dragging off a card does not open it, however long the pointer stays down', () => {
    render()
    dispatchPointer(cardEls()[0]!, 'pointerdown', { x: 0, y: 0 })
    dispatchPointer(cardEls()[0]!, 'pointermove', { x: 0, y: past })
    advance(SELECT_PRESS_MS * 3)
    expect(selected()).toBeNull()
  })

  it('one drag gesture on a card does NEITHER — the single travel boundary (done-when #2)', () => {
    render()
    dispatchPointer(cardEls()[0]!, 'pointerdown', { x: 0, y: 0 })
    dispatchPointer(cardEls()[0]!, 'pointermove', { x: past, y: past })
    advance(SELECT_PRESS_MS * 3)
    dispatchPointer(cardEls()[0]!, 'pointerup', { x: past, y: past })
    expect(selected()).toBeNull()
    expect(isAtRest()).toBe(true)
  })

  it('travel WITHIN the threshold is still a tap — the boundary is not "any movement at all"', () => {
    render()
    dispatchPointer(stripEl(), 'pointerdown', { x: 0, y: 0 })
    dispatchPointer(stripEl(), 'pointermove', { x: CLICK_TRAVEL_THRESHOLD_PX, y: 0 })
    dispatchPointer(stripEl(), 'pointerup', { x: CLICK_TRAVEL_THRESHOLD_PX, y: 0 })
    expect(isLifted()).toBe(true)
  })

  it('a drag that returns to its origin never re-arms the tap', () => {
    render()
    dispatchPointer(stripEl(), 'pointerdown', { x: 0, y: 0 })
    dispatchPointer(stripEl(), 'pointermove', { x: past * 10, y: 0 })
    dispatchPointer(stripEl(), 'pointermove', { x: 0, y: 0 })
    dispatchPointer(stripEl(), 'pointerup', { x: 0, y: 0 })
    expect(isAtRest()).toBe(true)
  })
})

describe('touch — one pointer owns the press', () => {
  it("a second finger's up does not toggle the first finger's press", () => {
    render()
    dispatchPointer(stripEl(), 'pointerdown', { id: 1 })
    dispatchPointer(stripEl(), 'pointerup', { id: 2 })
    expect(isAtRest()).toBe(true)
    dispatchPointer(stripEl(), 'pointerup', { id: 1 })
    expect(isLifted()).toBe(true)
  })
})

// ─────────────────────────────────────────────────────────────────────────────────────────────
// Done-when #3 — mouse is exactly what it was
// ─────────────────────────────────────────────────────────────────────────────────────────────

describe('mouse (done-when #3) — today`s behaviour, unchanged', () => {
  it('entering the strip lifts it; leaving drops it (M7`s own behaviour, untouched)', () => {
    render()
    mouseEnterFromOutside(stripEl())
    expect(isLifted()).toBe(true)
    mouseLeaveToOutside(stripEl())
    expect(isAtRest()).toBe(true)
  })

  it('a mouse press+release on the cluster toggles NOTHING — there is no mouse tap path', () => {
    render()
    dispatchPointer(stripEl(), 'pointerdown', { type: 'mouse' })
    dispatchPointer(stripEl(), 'pointerup', { type: 'mouse' })
    expect(isAtRest()).toBe(true)
  })

  it('a held mouse press never opens a card, however long it is held', () => {
    render()
    dispatchPointer(cardEls()[0]!, 'pointerdown', { type: 'mouse' })
    advance(SELECT_PRESS_MS * 10)
    expect(selected()).toBeNull()
  })

  it('a full mouse click on a card selects it — the prominent display still opens', () => {
    render()
    tap(cardEls()[0]!, { type: 'mouse' })
    expect(selected()).toBe(mockPlayerView.localPlayer.eventCardsInPlay[0])
  })

  it('clicking the same card again deselects it (toggle), as before', () => {
    render()
    tap(cardEls()[0]!, { type: 'mouse' })
    tap(cardEls()[0]!, { type: 'mouse' })
    expect(selected()).toBeNull()
  })

  it('a synthetic click with no pointerdown at all still selects — keyboard `Enter`, `el.click()` (05 §4.3`s `mouse` default)', () => {
    render()
    act(() => cardEls()[0]!.click())
    expect(selected()).toBe(mockPlayerView.localPlayer.eventCardsInPlay[0])
  })

  it('a mouse pointerdown outside changes nothing a mouse can reach — it has already left the strip, so the lift is already dropped', () => {
    render()
    mouseEnterFromOutside(stripEl())
    mouseLeaveToOutside(stripEl())
    const outside = document.createElement('div')
    document.body.appendChild(outside)
    dispatchPointer(outside, 'pointerdown', { type: 'mouse' })
    expect(isAtRest()).toBe(true)
    // …and the mouse can still lift it again afterwards: nothing got wedged.
    mouseEnterFromOutside(stripEl())
    expect(isLifted()).toBe(true)
    outside.remove()
  })

  it('a MOUSE pointerdown outside also drops a lift a FINGER produced — the hybrid case 05 §4.1`s dismissal is ungated for', () => {
    render()
    tap(stripEl())
    expect(isLifted()).toBe(true)
    const outside = document.createElement('div')
    document.body.appendChild(outside)
    dispatchPointer(outside, 'pointerdown', { type: 'mouse' })
    expect(isAtRest()).toBe(true)
    outside.remove()
  })
})

// ─────────────────────────────────────────────────────────────────────────────────────────────
// Done-when #5 — exactly ONE document-level pointerdown listener serves BOTH dismissals
// ─────────────────────────────────────────────────────────────────────────────────────────────

// ─────────────────────────────────────────────────────────────────────────────────────────────
// The same matrix through the HAND — the ask's primary surface, and the one cluster whose lift is
// a tri-state (`CardId | 'cluster' | null`) rather than a boolean. Three headline cases, so a
// future edit to `CardHand`'s own wiring cannot pass by only satisfying the strips'.
// ─────────────────────────────────────────────────────────────────────────────────────────────

describe('touch — the hand (CardHand), same three hooks, tri-state lift', () => {
  const handEl = () => container.querySelector('.hud-hand') as HTMLElement
  const handCards = () =>
    Array.from(container.querySelectorAll('.hud-hand__card')) as HTMLElement[]
  /** The hand encodes its lift in each card's `translateY` term, inside the pinned
   *  `translate(...) rotate(...)` transform — parsed rather than reconstructed so this assertion
   *  does not have to re-derive M6's fan geometry. */
  const liftYs = () =>
    handCards().map((el) => Number(/,\s*(-?[\d.]+)px\)/.exec(el.style.transform)?.[1] ?? NaN))

  function renderHand(): void {
    act(() => {
      root.render(
        <PopLayerProvider>
          <CardHand />
        </PopLayerProvider>,
      )
    })
  }

  function handLiftPx(state: 'rest' | 'clusterHover'): number {
    const cfg = {
      ...DEFAULT_HAND_CONFIG,
      cardWidth: handCardWidthPx(1280, 720, 1),
      maxFanWidthPx: handMaxFanWidthPx(1280),
    }
    return hiddenPx(Math.round(handCardHeight(cfg)), HAND_OVERFLOW, state)
  }

  it('a tap on the hand lifts every card to the clusterHover tier; a second tap drops them', () => {
    renderHand()
    expect(handCards().length).toBeGreaterThan(0)
    expect(liftYs()).toEqual(Array(handCards().length).fill(handLiftPx('rest')))

    tap(handEl())
    expect(liftYs()).toEqual(Array(handCards().length).fill(handLiftPx('clusterHover')))

    tap(handEl())
    expect(liftYs()).toEqual(Array(handCards().length).fill(handLiftPx('rest')))
  })

  it('holding a hand card for SELECT_PRESS_MS opens it; a tap on one opens nothing (H5)', () => {
    renderHand()
    tap(handCards()[2]!)
    expect(selected()).toBeNull()

    dispatchPointer(handCards()[2]!, 'pointerdown')
    advance(SELECT_PRESS_MS)
    expect(selected()).toBe(mockPlayerView.localPlayer.hand[2])
  })

  it('a touch never reaches the per-card `cardHover` tier, even with hover capability stubbed ON (05 §4.4)', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ media: query, matches: true, onchange: null, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false }) as unknown as MediaQueryList)
    renderHand()
    tap(handEl())
    // A touch pointer moving onto one card would drive `'cardHover'` if the per-card handler were
    // not ALSO pointer-type gated. Every card must still sit at the cluster tier.
    //
    // ⚠ React derives `onPointerEnter` from the `pointerout` of the element being LEFT, whose
    // `relatedTarget` is the element being entered — dispatching `pointerover` on the new element
    // is silently a no-op (`CardHand.test.tsx`'s own note, which this idiom is copied from).
    act(() => {
      handEl().dispatchEvent(
        new PointerEvent('pointerout', {
          bubbles: true,
          pointerType: 'touch',
          relatedTarget: handCards()[3]!,
        }),
      )
    })
    expect(liftYs()).toEqual(Array(handCards().length).fill(handLiftPx('clusterHover')))
    vi.unstubAllGlobals()
  })
})

describe('done-when #5 — one document listener, two jobs (05 §4.1, hazard H4)', () => {
  it('a cluster that uses BOTH useCardSelection and useClusterLift installs exactly one pointerdown listener', () => {
    const addSpy = vi.spyOn(document, 'addEventListener')
    render()
    const pointerdownCalls = addSpy.mock.calls.filter(([type]) => type === 'pointerdown')
    expect(pointerdownCalls).toHaveLength(1)
    addSpy.mockRestore()
  })

  it('that one listener performs both dismissals in a single outside pointerdown', () => {
    render()
    // Lifted AND selected at once: hold a card open, then tap the strip to lift it.
    dispatchPointer(cardEls()[0]!, 'pointerdown')
    advance(SELECT_PRESS_MS)
    dispatchPointer(cardEls()[0]!, 'pointerup')
    tap(stripEl())
    expect(selected()).toBe(mockPlayerView.localPlayer.eventCardsInPlay[0])
    expect(isLifted()).toBe(true)

    const outside = document.createElement('div')
    document.body.appendChild(outside)
    dispatchPointer(outside, 'pointerdown')
    expect(selected()).toBeNull()
    expect(isAtRest()).toBe(true)
    outside.remove()
  })

  it('a pointerdown inside `.hud-card-enlarged` dismisses NEITHER — the shared exemption', () => {
    render()
    dispatchPointer(cardEls()[0]!, 'pointerdown')
    advance(SELECT_PRESS_MS)
    dispatchPointer(cardEls()[0]!, 'pointerup')
    tap(stripEl())
    expect(isLifted()).toBe(true)

    const enlarged = document.createElement('div')
    enlarged.className = 'hud-card-enlarged'
    document.body.appendChild(enlarged)
    dispatchPointer(enlarged, 'pointerdown')
    expect(selected()).toBe(mockPlayerView.localPlayer.eventCardsInPlay[0])
    expect(isLifted()).toBe(true)
    enlarged.remove()
  })

  it('unmounting removes the listener again (no leak across the three clusters mounting/unmounting)', () => {
    const removeSpy = vi.spyOn(document, 'removeEventListener')
    render()
    act(() => root.unmount())
    const pointerdownCalls = removeSpy.mock.calls.filter(([type]) => type === 'pointerdown')
    expect(pointerdownCalls).toHaveLength(1)
    removeSpy.mockRestore()
    root = createRoot(container)
  })
})
