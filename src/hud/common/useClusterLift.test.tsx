// @vitest-environment jsdom
/**
 * `useClusterLift.test.tsx` — Iteration 14, **M9** (docs
 * `.../iteration14/05-prominent-display-and-touch.md` §4, `06-milestones.md` M9 done-when #2, #3,
 * #5; hazards H4, H5, H6).
 *
 * [In-play card panels] The bottom in-play strips this file used to drive the matrix through are
 * gone (their cards live in the in-play panel beside the player card now), so what remains is the
 * matrix through the HAND, the one cluster that still uses the hook.
 *
 * The gesture table in 05 §4.5, executed. Everything is driven through the REAL
 * `<CardHand>` — a genuine cluster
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
import { useGameStore } from '../../state/gameStore'
import { useUiStore } from '../../state/uiStore'
import { useUiScaleStore } from '../../state/uiScale'
import { CardHand } from '../bottom/CardHand'
import { handCardWidthPx } from './bottomCardSizes'
import { HAND_OVERFLOW, hiddenPx } from './bottomOverflow'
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

const selected = () => useUiStore.getState().selectedCardId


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
