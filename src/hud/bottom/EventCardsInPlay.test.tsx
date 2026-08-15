// @vitest-environment jsdom
/**
 * EventCardsInPlay.test.tsx — Iteration 14, M7 (docs .../iteration14/04-cards-piles-hand.md §5,
 * 06-milestones.md M7's done-when).
 *
 * Renders the REAL `<EventCardsInPlay>` through `react-dom/client` + `act` (this repo's own
 * no-testing-library idiom — see `DrawDiscardPiles.test.tsx`, `CommandsArea.test.tsx`), seeded
 * with the shared `mockPlayerView`/`mockCatalog` fixtures (`eventCardsInPlay: [101, 102, 103]`, the
 * same reference fixture `verify-geometry.mjs` and `04-cards-piles-hand.md` cite).
 *
 * What this pins, each to a specific M7 done-when item:
 *  1. The strip's own footprint (`.hud-event-cards`'s inline `height`) is the RESTING visible
 *     height, unaffected by hover; each card's `translateY` — now on the bottom-anchored
 *     `.hud-event-cards__card-shift` child, not the flex-item frame itself (the "in-play strips
 *     under-visible" fix: `EventCardsInPlay.css`'s `frame`/`shift` split, same mechanism
 *     `DrawDiscardPiles` uses) — is `hiddenPx` at `'rest'` normally and at `'clusterHover'` once the
 *     pointer enters the strip's own hit area — "overflow at rest and lift on cluster hover".
 *     `enlargeOnHover={false}` is pinned as a SOURCE assertion (the "SOURCE OF TRUTH" idiom
 *     `cardEnlargeStacking.test.tsx` already uses for a claim jsdom's stylesheet-free rendering
 *     cannot otherwise prove — jsdom applies no CSS, so a hover timer firing a portal-enlarge cannot
 *     be distinguished from one that never fires by DOM shape alone without also disproving the SAME
 *     shared timer path `Card.test`-equivalent files don't cover either; the source text is the
 *     honest instrument here).
 *  2. Clicking a card opens the SAME `'prompt'`-anchored overlay a hand card does
 *     (`.hud-card-enlarged--prompt`) and clears a selection made elsewhere (one global slot,
 *     `useCardSelection` — hazard H4).
 *  3. The scroll wrapper (`.hud-event-cards`) never needs to clip vertically: its `padding-top`
 *     equals `visiblePx(h, IN_PLAY_OVERFLOW, 'clusterHover') - visiblePx(h, IN_PLAY_OVERFLOW, 'rest')`
 *     — the room the bottom-anchored frame needs ABOVE its rest-sized footprint for `clusterHover`'s
 *     extra revealed sliver (hazard H3, 04 §5.3, reworked for the bottom-anchor fix — see
 *     `EventCardsInPlay.tsx`'s header for why `padding-top` and not the old `padding-bottom`).
 *  5. `<Card>`'s own `enlargeOnHover` default is untouched (still `true`) — a SOURCE assertion
 *     against `Card.tsx` itself, not just this file.
 *
 * A separate `describe` block below ("the card is actually ON SCREEN") is the REGRESSION test for
 * the under-visible bug itself — see its own header comment for why the numbers above were not
 * enough to catch it.
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mockCatalog } from '../../engine/fixtures/catalog'
import { mockPlayerView } from '../../engine/fixtures/playerView'
import { cardId } from '../../engine/types'
import { useGameStore } from '../../state/gameStore'
import { useUiStore } from '../../state/uiStore'
import { computeUiScale, useUiScaleStore } from '../../state/uiScale'
import { inPlayCardWidthPx } from '../common/bottomCardSizes'
import { IN_PLAY_OVERFLOW, hiddenPx, visiblePx } from '../common/bottomOverflow'
import { CARD_ASPECT } from '../common/cardGeometry'
import { PopLayerProvider } from '../common/PopLayer'
import { EventCardsInPlay } from './EventCardsInPlay'

const HERE = dirname(fileURLToPath(import.meta.url))
const SRC_ROOT = resolve(HERE, '..', '..')

let container: HTMLDivElement
let root: Root

beforeEach(() => {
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
  useUiScaleStore.setState({ scale: 1 })
  useUiStore.getState().setSelectedCardId(null)
})

function render() {
  act(() => {
    root.render(
      <PopLayerProvider>
        <EventCardsInPlay />
      </PopLayerProvider>,
    )
  })
}

/** React derives `onPointerEnter`/`onPointerLeave` from the BUBBLING `pointerover`/`pointerout`
 *  pair, not from a bare (non-bubbling) `pointerenter`/`pointerleave` dispatch — see
 *  `CardHand.test.tsx`'s own note, same idiom reused verbatim here. */
function pointerEnterFromOutside(target: Element): void {
  act(() => {
    target.dispatchEvent(
      new PointerEvent('pointerover', { bubbles: true, pointerType: 'mouse', relatedTarget: null }),
    )
  })
}
function pointerLeaveToOutside(target: Element): void {
  act(() => {
    target.dispatchEvent(
      new PointerEvent('pointerout', { bubbles: true, pointerType: 'mouse', relatedTarget: document.body }),
    )
  })
}

function expectedGeometry() {
  const w = inPlayCardWidthPx(1280, 720, 1)
  const h = Math.round(w * CARD_ASPECT)
  const frameHeight = visiblePx(h, IN_PLAY_OVERFLOW, 'rest')
  return {
    h,
    frameHeight,
    // [fix, "in-play strips under-visible"] Bottom-anchoring flips the H3 pad from `padding-bottom`
    // (room below, for a downward push that no longer happens) to `padding-top` (room above, for
    // the extra sliver `clusterHover` reveals beyond `rest`) — see `EventCardsInPlay.tsx`'s header.
    topPad: visiblePx(h, IN_PLAY_OVERFLOW, 'clusterHover') - frameHeight,
  }
}

describe('geometry — footprint, scroll padding, per-card translateY (done-when 1, 3)', () => {
  it('renders one card per eventCardsInPlay entry (fixture: 3)', () => {
    render()
    expect(mockPlayerView.localPlayer.eventCardsInPlay.length).toBe(3)
    expect(container.querySelectorAll('.hud-event-cards__card').length).toBe(3)
  })

  it('.hud-event-cards height is the RESTING visible height; padding-top is the extra room clusterHover needs above it (hazard H3)', () => {
    render()
    const { frameHeight, topPad } = expectedGeometry()
    const strip = container.querySelector('.hud-event-cards') as HTMLElement
    expect(strip.style.height).toBe(`${frameHeight}px`)
    expect(strip.style.paddingTop).toBe(`${topPad}px`)
  })

  it('at rest, every card-shift translateY equals hiddenPx(h, IN_PLAY_OVERFLOW, "rest")', () => {
    render()
    const { h } = expectedGeometry()
    const expected = hiddenPx(h, IN_PLAY_OVERFLOW, 'rest')
    const shifts = container.querySelectorAll('.hud-event-cards__card-shift')
    expect(shifts.length).toBe(3)
    for (const shift of Array.from(shifts)) {
      expect((shift as HTMLElement).style.transform).toBe(`translateY(${expected}px)`)
    }
  })

  it('hovering the strip lifts every card-shift to hiddenPx(h, IN_PLAY_OVERFLOW, "clusterHover") — "slightly moved up"', () => {
    render()
    const { h } = expectedGeometry()
    const strip = container.querySelector('.hud-event-cards') as HTMLElement
    pointerEnterFromOutside(strip)
    const expected = hiddenPx(h, IN_PLAY_OVERFLOW, 'clusterHover')
    const shifts = container.querySelectorAll('.hud-event-cards__card-shift')
    expect(shifts.length).toBeGreaterThan(0)
    for (const shift of Array.from(shifts)) {
      expect((shift as HTMLElement).style.transform).toBe(`translateY(${expected}px)`)
    }
  })

  it('leaving the strip returns every card-shift to the resting translateY', () => {
    render()
    const { h } = expectedGeometry()
    const strip = container.querySelector('.hud-event-cards') as HTMLElement
    pointerEnterFromOutside(strip)
    pointerLeaveToOutside(strip)
    const expected = hiddenPx(h, IN_PLAY_OVERFLOW, 'rest')
    const shift = container.querySelector('.hud-event-cards__card-shift') as HTMLElement
    expect(shift.style.transform).toBe(`translateY(${expected}px)`)
  })

  it('clusterHover hides LESS than rest — hovering reveals more, not less', () => {
    const { h } = expectedGeometry()
    expect(hiddenPx(h, IN_PLAY_OVERFLOW, 'clusterHover')).toBeLessThan(hiddenPx(h, IN_PLAY_OVERFLOW, 'rest'))
  })
})

describe('click opens the prompt-anchored prominent display and clears another selection (done-when 2)', () => {
  it('clicking a card selects it (uiStore.selectedCardId) and renders .hud-card-enlarged--prompt', () => {
    render()
    const firstCard = container.querySelector('.hud-event-cards__card') as HTMLElement
    act(() => firstCard.click())
    expect(useUiStore.getState().selectedCardId).toBe(cardId(101))
    const enlarged = document.querySelector('.hud-card-enlarged')
    expect(enlarged).not.toBeNull()
    expect(enlarged?.className).toContain('hud-card-enlarged--prompt')
  })

  it('clicking a card here REPLACES a selection made elsewhere — one global slot', () => {
    // Simulate a hand card already selected before this strip's own click handler runs.
    act(() => useUiStore.getState().setSelectedCardId(cardId(0)))
    render()
    expect(useUiStore.getState().selectedCardId).toBe(cardId(0))

    const firstCard = container.querySelector('.hud-event-cards__card') as HTMLElement
    act(() => firstCard.click())
    expect(useUiStore.getState().selectedCardId).toBe(cardId(101))
  })

  it('clicking the same card again deselects it (toggle)', () => {
    render()
    const firstCard = container.querySelector('.hud-event-cards__card') as HTMLElement
    act(() => firstCard.click())
    expect(useUiStore.getState().selectedCardId).toBe(cardId(101))
    act(() => firstCard.click())
    expect(useUiStore.getState().selectedCardId).toBeNull()
  })
})

// ═══════════════════════════════════════════════════════════════════════════════════════════════
// REGRESSION — "in-play strips under-visible" (same shape of bug as the piles' "invisible" report,
// `DrawDiscardPiles.test.tsx`'s own REGRESSION block — read that one first, this mirrors it)
// ═══════════════════════════════════════════════════════════════════════════════════════════════
//
// The block above pins NUMBERS (the strip's height, the padding, each card-shift's translateY) and
// all of them were, and still are, correct in isolation — which is exactly why a purely computed
// assertion did not catch the double-application bug this fixes. What was wrong was where those
// numbers were applied FROM: `.hud-event-cards__card` used to be a plain, top-anchored flex item
// (no frame/shift split) carrying `translateY(hiddenPx)` directly. The container was already sized
// to the RESTING visible height, which a top-anchored card ALREADY showed correctly with zero
// transform; `translateY(hiddenPx(state))` then pushed it down a SECOND time, under-showing the
// card at every state (≈39% visible instead of 70% at rest, at 1280×720).
//
// So this block asserts the thing the numbers could not: RESOLVE the card's box against the
// viewport's bottom edge (through the real `.hud-bottom-hud` cluster chain) and require the visible
// band equals `visiblePx(...)` — not just that a `translateY` value matches, but that it PAINTS the
// right amount on screen, ACCOUNTING for the scroll container's own clip box (the padding-box this
// strip's `overflow-x: auto` clips against — hazard H3), not just the viewport edge. The shipped
// stylesheets are injected into jsdom and read back through `getComputedStyle`, so the anchoring
// half of the model comes from the real cascade rather than a copy of it here.

/** Injects the two shipped stylesheets that decide where this strip's cards land on screen. Tagged
 *  so the shared `afterEach` can remove them (mirrors `DrawDiscardPiles.test.tsx`'s own helper). */
function injectHudCss(): void {
  const style = document.createElement('style')
  style.setAttribute('data-test-css', 'event-cards-in-play')
  style.textContent = [
    readFileSync(resolve(SRC_ROOT, 'hud/bottom/BottomHud.css'), 'utf8'),
    readFileSync(resolve(SRC_ROOT, 'hud/bottom/EventCardsInPlay.css'), 'utf8'),
  ].join('\n')
  document.head.appendChild(style)
}

describe('the card is actually ON SCREEN — resolved against the viewport bottom edge', () => {
  afterEach(() => {
    document.head.querySelectorAll('style[data-test-css]').forEach((n) => n.remove())
  })

  describe.each([
    { name: '1280x720', w: 1280, h: 720 },
    { name: '1920x1080', w: 1920, h: 1080 },
    { name: '393x852', w: 393, h: 852 },
    { name: '852x393', w: 852, h: 393 }, // hazard H9 — --ui-scale is 0.546 here, not 0.5
  ])('at $name', ({ w, h }) => {
    it('shows the RIGHT visible band at rest, and MORE (not less, not the same) at clusterHover', () => {
      injectHudCss()
      Object.defineProperty(window, 'innerWidth', { value: w, writable: true, configurable: true })
      Object.defineProperty(window, 'innerHeight', { value: h, writable: true, configurable: true })
      const scale = computeUiScale(w, h)
      useUiScaleStore.setState({ scale })

      act(() =>
        root.render(
          <PopLayerProvider>
            {/* The real container chain from `BottomHud.tsx`: this strip only ever renders inside
                the centre cluster. `bottom: 0` stands in for `centreClusterInsets(...).bottom`
                (`BottomHud.tsx`'s own inline style) — this test is about the STRIP's own geometry
                relative to ITS cluster, not `centreClusterInsets`'s arithmetic (a different file's
                job, and not in this file's scope). A single child of a `bottom: 0` cluster is
                flush with the anchor line regardless of the shared `align-items: center` rule — the
                one child DEFINES the cluster's own auto height, so centering it is a no-op. */}
            <div className="hud-bottom-hud">
              <div className="hud-bottom-hud__cluster hud-bottom-hud__cluster--centre" style={{ bottom: 0 }}>
                <EventCardsInPlay />
              </div>
            </div>
          </PopLayerProvider>,
        ),
      )

      const cardWidth = inPlayCardWidthPx(w, h, scale)
      const cardHeight = Math.round(cardWidth * CARD_ASPECT)

      // ── the premises of the model below, each read off the SHIPPED css/DOM, not assumed ────────
      const cluster = container.querySelector('.hud-bottom-hud__cluster--centre') as HTMLElement
      expect(window.getComputedStyle(cluster).position).toBe('absolute')
      const strip = container.querySelector('.hud-event-cards') as HTMLElement
      const frames = Array.from(container.querySelectorAll('.hud-event-cards__card'))
      expect(frames.length).toBe(3)

      const frameHeight = Number.parseFloat(strip.style.height)
      const topPad = Number.parseFloat(strip.style.paddingTop)
      expect(Number.isFinite(frameHeight)).toBe(true)
      expect(Number.isFinite(topPad)).toBe(true)
      // Anchor line, in viewport y (down from the top): the strip's own bottom edge. `SAFE_BOTTOM
      // = 0` (`env(safe-area-inset-bottom, 0px)` on every device without a home indicator), and a
      // single child of the `bottom: 0` cluster is flush with it (see the JSX comment above).
      const anchorY = h
      // The scrollport's own clip box (hazard H3) — `.hud-event-cards`'s padding box. Top edge is
      // `topPad` above the content box; there is no padding-bottom any more (this fix's own change
      // — see `EventCardsInPlay.tsx`'s header for why `padding-top`, not `padding-bottom`, is now
      // what's load-bearing).
      const clipTop = anchorY - frameHeight - topPad
      const clipBottom = anchorY

      function visibleBandFor(shift: HTMLElement): number {
        const translateY = Number.parseFloat(
          /translateY\((-?[\d.]+)px\)/.exec(shift.style.transform)?.[1] ?? 'NaN',
        )
        expect(Number.isFinite(translateY)).toBe(true)
        const cardBottomY = anchorY + translateY
        const cardTopY = cardBottomY - cardHeight
        const lo = Math.max(cardTopY, clipTop, 0)
        const hi = Math.min(cardBottomY, clipBottom, h)
        return Math.max(0, hi - lo)
      }

      for (const frameNode of frames) {
        const frame = frameNode as HTMLElement
        expect(window.getComputedStyle(frame).position).toBe('relative')
        const shift = frame.querySelector('.hud-event-cards__card-shift') as HTMLElement
        expect(shift).not.toBeNull()
        const shiftCss = window.getComputedStyle(shift)
        // THE bit that was wrong. `translateY` means "how much of this card is hidden" only if the
        // card's bottom edge starts ON the anchor line (`bottomOverflow.ts`'s diagram; the same
        // `position: absolute; bottom: 0` `.hud-hand__card`/`.hud-draw-discard__shift` use).
        expect(shiftCss.position).toBe('absolute')
        expect(Number.parseFloat(shiftCss.bottom)).toBe(0)

        // 1. At rest: exactly the resting visible fraction — not zero, not the double-hidden
        //    remnant the bug produced.
        const restVisible = visibleBandFor(shift)
        expect(restVisible).toBe(visiblePx(cardHeight, IN_PLAY_OVERFLOW, 'rest'))
      }

      // 2. Hovering the strip reveals MORE (not the same, not less) — and by exactly the spec'd
      //    amount. This is what the old `padding-bottom` could not have delivered even if the
      //    anchor itself were fixed: `clusterHover`'s larger visible slice needs room ABOVE the
      //    frame's rest-sized footprint, which only `padding-top` provides (this fix's own change).
      pointerEnterFromOutside(strip)
      for (const frameNode of frames) {
        const shift = (frameNode as HTMLElement).querySelector('.hud-event-cards__card-shift') as HTMLElement
        const hoverVisible = visibleBandFor(shift)
        expect(hoverVisible).toBe(visiblePx(cardHeight, IN_PLAY_OVERFLOW, 'clusterHover'))
        expect(hoverVisible).toBeGreaterThan(visiblePx(cardHeight, IN_PLAY_OVERFLOW, 'rest'))
      }
    })
  })
})

describe('SOURCE OF TRUTH — enlargeOnHover / enlargeAnchor wiring (done-when 1, 5)', () => {
  it('EventCardsInPlay.tsx passes enlargeOnHover={false} and enlargeAnchor="prompt" to <Card>', () => {
    const tsx = readFileSync(resolve(SRC_ROOT, 'hud/bottom/EventCardsInPlay.tsx'), 'utf8')
    expect(tsx).toMatch(/enlargeOnHover=\{false\}/)
    expect(tsx).toMatch(/enlargeAnchor="prompt"/)
  })

  it("<Card>'s own enlargeOnHover default is untouched — still true — and no other call site was edited by this file", () => {
    const cardTsx = readFileSync(resolve(SRC_ROOT, 'hud/common/Card.tsx'), 'utf8')
    expect(cardTsx).toMatch(/enlargeOnHover\s*=\s*true/)
  })
})
