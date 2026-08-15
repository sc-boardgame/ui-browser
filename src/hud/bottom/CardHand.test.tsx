// @vitest-environment jsdom
/**
 * CardHand.test.tsx — Iteration 14, **M6** (docs .../iteration14/04-cards-piles-hand.md §4,
 * 06-milestones.md M6's done-when).
 *
 * Renders the REAL `<CardHand>` through `react-dom/client` + `act` (this repo's own
 * no-testing-library idiom — see `DrawDiscardPiles.test.tsx`, `CombatHands.test.tsx`), seeded with
 * the shared `mockPlayerView`/`mockCatalog` fixtures: a 7-card hand (`fixtures/playerView.ts`),
 * which is the reference hand every number in 04 is quoted at.
 *
 * Every expectation below is computed from the same pure modules the component uses
 * (`bottomCardSizes.ts`, `bottomOverflow.ts`, `handLayout.ts`, `computeUiScale`) rather than
 * hand-derived — hazard H9, and the reason `verify-geometry.mjs` exists. The four reference
 * viewports are 1280×720, 1920×1080, 393×852 and 852×393; the last resolves to `--ui-scale`
 * **0.546**, not 0.5, which is why the scale comes from `computeUiScale` and never from a literal.
 *
 * Mapped to M6's done-when list:
 *  1. three discrete states → three distinct `translateY`s, and `'cardHover'` is unreachable
 *     unless the hover-capability gate says so;
 *  2. `handHoverOvershootPx(7, cfg) <= ` the hand's applied `margin-right`, at all four viewports;
 *  3. the three deleted `--hand-*` tokens (also pinned from the CSS side in `BottomBar.test.ts`);
 *  4. ONE `transform` string per card, pinned term order `translate(…) rotate(…)`;
 *  5. clicking a card still writes `uiStore.selectedCardId` and opens the prominent display.
 *
 * Desktop only — the tap/press-and-hold path is M9's (`CardHand.touch.test.tsx`, 07 §4).
 */
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mockCatalog } from '../../engine/fixtures/catalog'
import { mockPlayerView } from '../../engine/fixtures/playerView'
import { useGameStore } from '../../state/gameStore'
import { useUiStore } from '../../state/uiStore'
import { computeUiScale, useUiScaleStore } from '../../state/uiScale'
import { handCardWidthPx } from '../common/bottomCardSizes'
import { HAND_OVERFLOW, hiddenPx, visiblePx } from '../common/bottomOverflow'
import { PopLayerProvider } from '../common/PopLayer'
import {
  DEFAULT_HAND_CONFIG,
  computeHandLayout,
  handCardHeight,
  handContainerWidth,
  handHoverOvershootPx,
  handHoverStep,
  handMaxFanWidthPx,
  handRestStep,
} from '../common/handLayout'
import type { HandLayoutConfig } from '../common/handLayout'
import { CardHand } from './CardHand'

const HERE = dirname(fileURLToPath(import.meta.url))
const HAND_SIZE = mockPlayerView.localPlayer.hand.length

/** The four reference viewports of 04 §2.2. `--ui-scale` is derived, never written down. */
const VIEWPORTS = [
  { name: '1280x720', w: 1280, h: 720 },
  { name: '1920x1080', w: 1920, h: 1080 },
  { name: '393x852', w: 393, h: 852 },
  { name: '852x393', w: 852, h: 393 },
] as const

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  useGameStore.getState().seed(mockPlayerView, mockCatalog)
  useUiStore.getState().setSelectedCardId(null)
  useUiScaleStore.setState({ scale: 1 })
  stubHoverCapable(true)
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  useUiStore.getState().setSelectedCardId(null)
  Object.defineProperty(window, 'innerWidth', { value: 1024, writable: true, configurable: true })
  Object.defineProperty(window, 'innerHeight', { value: 768, writable: true, configurable: true })
  useUiScaleStore.setState({ scale: 1 })
  vi.unstubAllGlobals()
})

/** jsdom has no real media-feature matching (`hoverMediaQuery.test.ts`'s header says so at
 *  length), so the `(hover: hover)` capability gate is stubbed explicitly in BOTH directions —
 *  which is the only way to prove done-when 1's "unreachable unless" half rather than assume it. */
function stubHoverCapable(matches: boolean): void {
  vi.stubGlobal(
    'matchMedia',
    (query: string) =>
      ({
        media: query,
        matches: query.includes('hover: hover') ? matches : false,
        onchange: null,
        addEventListener: () => {},
        removeEventListener: () => {},
        addListener: () => {},
        removeListener: () => {},
        dispatchEvent: () => false,
      }) as unknown as MediaQueryList,
  )
}

function setViewport(w: number, h: number): void {
  Object.defineProperty(window, 'innerWidth', { value: w, writable: true, configurable: true })
  Object.defineProperty(window, 'innerHeight', { value: h, writable: true, configurable: true })
  useUiScaleStore.setState({ scale: computeUiScale(w, h) })
}

function render(): void {
  act(() =>
    root.render(
      <PopLayerProvider>
        <CardHand />
      </PopLayerProvider>,
    ),
  )
}

/** The config the component derives for a given viewport — the same three lines `useHandConfig`
 *  runs, so an expectation can never drift from the implementation's inputs. */
function configFor(w: number, h: number): HandLayoutConfig {
  const scale = computeUiScale(w, h)
  return {
    ...DEFAULT_HAND_CONFIG,
    cardWidth: handCardWidthPx(w, h, scale),
    maxFanWidthPx: handMaxFanWidthPx(w),
  }
}

function handEl(): HTMLElement {
  const el = container.querySelector<HTMLElement>('.hud-hand')
  expect(el, '.hud-hand not rendered').not.toBeNull()
  return el!
}

function cardEls(): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>('.hud-hand__card'))
}

/** React derives `onPointerEnter`/`onPointerLeave` from the BUBBLING `pointerover`/`pointerout`
 *  pair (the same way it derives `onMouseEnter` from `mouseover`) — see
 *  `StagingModal.longPressHover.test.tsx`'s own note. A real pointer never delivers a bare
 *  `pointerenter` to a delegated React handler either.
 *
 *  ⚠ Two entry points, not one, because React's enter/leave plugin **ignores `pointerover`
 *  entirely when `relatedTarget` is inside a React tree** — a move WITHIN the tree is computed
 *  from the `pointerout` of the element being left, whose `relatedTarget` is the element being
 *  entered. Dispatching `pointerover` on the new element instead is silently a no-op, which is
 *  exactly the shape of test that passes for the wrong reason. */

/** The pointer arrives from outside the app entirely. */
function pointerEnterFromOutside(target: Element): void {
  act(() => {
    target.dispatchEvent(
      new PointerEvent('pointerover', { bubbles: true, pointerType: 'mouse', relatedTarget: null }),
    )
  })
}

/** The pointer moves from one element to another; `to === null` means it left the app. */
function pointerMove(from: Element, to: Element | null): void {
  act(() => {
    from.dispatchEvent(
      new PointerEvent('pointerout', {
        bubbles: true,
        pointerType: 'mouse',
        relatedTarget: to ?? document.body,
      }),
    )
  })
}

/** The `Npx` term of a `translate(calc(-50% + Xpx), Npx) rotate(Ddeg)` transform. */
function translateYOf(el: HTMLElement): number {
  const m = el.style.transform.match(/translate\(\s*calc\([^)]*\)\s*,\s*(-?[0-9.]+)px\s*\)/)
  expect(m, `no translate(…, …px) in "${el.style.transform}"`).not.toBeNull()
  return Number(m![1])
}

// ─────────────────────────────────────────────────────────────────────────────────────────────
// Done-when 1 — three discrete states, three distinct translateYs
// ─────────────────────────────────────────────────────────────────────────────────────────────

describe('three discrete overflow states render three distinct translateYs (done-when 1)', () => {
  it('rest → clusterHover → cardHover are hiddenPx at each state, and all three differ', () => {
    setViewport(1280, 720)
    render()

    const cfg = configFor(1280, 720)
    const cardHeight = Math.round(handCardHeight(cfg))
    const rest = hiddenPx(cardHeight, HAND_OVERFLOW, 'rest')
    const cluster = hiddenPx(cardHeight, HAND_OVERFLOW, 'clusterHover')
    const card = hiddenPx(cardHeight, HAND_OVERFLOW, 'cardHover')

    // The three states are genuinely distinct — this is the assertion that fails first if a
    // future edit collapses two tiers into one (e.g. by "simplifying" HAND_OVERFLOW).
    expect(new Set([rest, cluster, card]).size).toBe(3)
    expect(rest).toBeGreaterThan(cluster)
    expect(cluster).toBeGreaterThan(card)
    expect(card).toBe(0) // "fully visible (no overflow)", quoted from the ask

    // rest: every card hangs off the bottom by the same amount.
    expect(cardEls().map(translateYOf)).toEqual(Array(HAND_SIZE).fill(rest))

    // clusterHover: pointer anywhere in the hand's hit area lifts ALL of them, equally.
    pointerEnterFromOutside(handEl())
    expect(cardEls().map(translateYOf)).toEqual(Array(HAND_SIZE).fill(cluster))

    // cardHover: the hovered card alone goes to fully visible; the rest stay at 4/5.
    const hovered = 3
    pointerMove(handEl(), cardEls()[hovered]!)
    expect(cardEls().map(translateYOf)).toEqual(
      Array.from({ length: HAND_SIZE }, (_, i) => (i === hovered ? card : cluster)),
    )

    // Leaving the card drops it back to the cluster tier, NOT to rest — the pointer is still in
    // the hand.
    pointerMove(cardEls()[hovered]!, handEl())
    expect(cardEls().map(translateYOf)).toEqual(Array(HAND_SIZE).fill(cluster))

    // Leaving the hand entirely returns every card to rest.
    pointerMove(handEl(), null)
    expect(cardEls().map(translateYOf)).toEqual(Array(HAND_SIZE).fill(rest))
  })

  it('the individually-hovered card is stacked above the whole fan, not left under its neighbours', () => {
    setViewport(1280, 720)
    render()

    const restZ = cardEls().map((el) => Number(el.style.zIndex))
    pointerEnterFromOutside(handEl())
    pointerMove(handEl(), cardEls()[0]!)
    const z = cardEls().map((el) => Number(el.style.zIndex))

    // Card 0 is the BOTTOM of the natural stacking order at rest — the case a z-bump is needed for.
    expect(restZ[0]).toBe(Math.min(...restZ))
    expect(z[0]).toBe(Math.max(...z))
  })

  it("'cardHover' is UNREACHABLE when the hover capability gate is false (done-when 1, item 4's mobile clause)", () => {
    stubHoverCapable(false)
    setViewport(1280, 720)
    render()

    const cfg = configFor(1280, 720)
    const cardHeight = Math.round(handCardHeight(cfg))
    const cluster = hiddenPx(cardHeight, HAND_OVERFLOW, 'clusterHover')

    pointerEnterFromOutside(handEl())
    pointerMove(handEl(), cardEls()[3]!)

    // Still the cluster tier for EVERY card, including the one under the pointer: without
    // `(hover: hover)` there is no per-card hover effect at all (05 §4.4).
    expect(cardEls().map(translateYOf)).toEqual(Array(HAND_SIZE).fill(cluster))
    expect(cardEls().map(translateYOf)).not.toContain(hiddenPx(cardHeight, HAND_OVERFLOW, 'cardHover'))
  })
})

// ─────────────────────────────────────────────────────────────────────────────────────────────
// Done-when 4 — one transform string per card, pinned term order
// ─────────────────────────────────────────────────────────────────────────────────────────────

describe('one transform string per card, term order translate → rotate (done-when 4)', () => {
  it('each card carries exactly one transform, shaped `translate(calc(-50% + Xpx), Ypx) rotate(Ddeg)`', () => {
    setViewport(1280, 720)
    render()

    const SHAPE = /^translate\(calc\(-50% \+ (-?[0-9.]+)px\), (-?[0-9.]+)px\) rotate\((-?[0-9.]+)deg\)$/

    for (const el of cardEls()) {
      const t = el.style.transform
      expect(t, `"${t}" is not the pinned transform shape`).toMatch(SHAPE)
      // Exactly one of each term — not a second `translateY(...)` appended later, and not a
      // rotation applied before the translation.
      expect(t.match(/translate\(/g)).toHaveLength(1)
      expect(t.match(/rotate\(/g)).toHaveLength(1)
      expect(t.indexOf('translate(')).toBeLessThan(t.indexOf('rotate('))
      expect(t.indexOf('translate(')).toBe(0)
    }
  })

  it('the transform terms are exactly the pure modules\' outputs, at rest and on cluster hover', () => {
    setViewport(1280, 720)
    render()

    const cfg = configFor(1280, 720)
    const cardHeight = Math.round(handCardHeight(cfg))

    const expected = (step: number, y: number) =>
      Array.from({ length: HAND_SIZE }, (_, i) => {
        const l = computeHandLayout(HAND_SIZE, i, cfg, step)
        return `translate(calc(-50% + ${l.translateX}px), ${y}px) rotate(${l.rotateDeg}deg)`
      })

    expect(cardEls().map((el) => el.style.transform)).toEqual(
      expected(handRestStep(HAND_SIZE, cfg), hiddenPx(cardHeight, HAND_OVERFLOW, 'rest')),
    )

    pointerEnterFromOutside(handEl())
    expect(cardEls().map((el) => el.style.transform)).toEqual(
      expected(handHoverStep(HAND_SIZE, cfg), hiddenPx(cardHeight, HAND_OVERFLOW, 'clusterHover')),
    )
  })
})

// ─────────────────────────────────────────────────────────────────────────────────────────────
// Done-when 2 — the hovered fan never reaches DrawDiscardPiles
// ─────────────────────────────────────────────────────────────────────────────────────────────

describe.each(VIEWPORTS)(
  'the hovered fan clears DrawDiscardPiles at $name (done-when 2)',
  ({ w, h }) => {
    it('handHoverOvershootPx(7, cfg) <= the hand\'s applied margin-right', () => {
      setViewport(w, h)
      render()

      const cfg = configFor(w, h)
      const overshoot = handHoverOvershootPx(HAND_SIZE, cfg)
      const appliedMarginRight = Number.parseFloat(handEl().style.marginRight)

      expect(Number.isNaN(appliedMarginRight), 'no margin-right applied to .hud-hand').toBe(false)
      expect(overshoot).toBeLessThanOrEqual(appliedMarginRight)
      // …and the applied margin is not gratuitously larger than it needs to be: the hand's
      // footprint is what the right cluster's width is computed from (04 §2.3), so a padded
      // margin would push the whole cluster left for no reason.
      expect(appliedMarginRight).toBe(overshoot)
    })

    it('the hand\'s own box is its RESTING footprint — hover changes neither width nor height', () => {
      setViewport(w, h)
      render()

      const cfg = configFor(w, h)
      const expectedWidth = handContainerWidth(HAND_SIZE, cfg)
      const expectedHeight = visiblePx(Math.round(handCardHeight(cfg)), HAND_OVERFLOW, 'rest')

      const before = {
        width: handEl().style.width,
        height: handEl().style.height,
        marginRight: handEl().style.marginRight,
      }
      expect(before.width).toBe(`${expectedWidth}px`)
      expect(before.height).toBe(`${expectedHeight}px`)

      pointerEnterFromOutside(handEl())
      pointerMove(handEl(), cardEls()[6]!)
      expect(handEl().style.width).toBe(before.width)
      expect(handEl().style.height).toBe(before.height)
      expect(handEl().style.marginRight).toBe(before.marginRight)
    })
  },
)

// ─────────────────────────────────────────────────────────────────────────────────────────────
// Done-when 3 — the deleted tokens (the TSX/CSS side; BottomBar.test.ts pins index.css)
// ─────────────────────────────────────────────────────────────────────────────────────────────

describe('--hand-shift-left and the two size mirrors are gone from the hand itself (done-when 3)', () => {
  it('CardHand.css declares no dimension of its own and reads none of the deleted tokens', () => {
    const css = readFileSync(resolve(HERE, 'CardHand.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
    expect(css).not.toMatch(/var\(--hand-shift-left\)/)
    expect(css).not.toMatch(/var\(--hand-card-w\)/)
    expect(css).not.toMatch(/var\(--hand-max-fan-w\)/)
    // Hazard H1: the sizes live in TS. The only px literal left in this stylesheet is the
    // selected card's decorative drop-shadow blur (pinned separately by bottomBarScaling.test.ts).
    expect(css.match(/[0-9.]+px/g)).toEqual(['6px'])
  })

  it('the hand\'s width/height/margin all come from the pure modules at runtime, not from CSS', () => {
    setViewport(1280, 720)
    render()
    const style = handEl().style
    for (const prop of ['width', 'height', 'marginRight'] as const) {
      expect(style[prop], `${prop} should be set inline`).toMatch(/^[0-9.]+px$/)
    }
  })
})

// ─────────────────────────────────────────────────────────────────────────────────────────────
// Done-when 5 — clicking still opens the prominent display
// ─────────────────────────────────────────────────────────────────────────────────────────────

describe('clicking a card still opens the prominent display via uiStore.selectedCardId (done-when 5)', () => {
  it('click selects, click again clears, and a second card replaces the first', () => {
    setViewport(1280, 720)
    render()

    const ids = mockPlayerView.localPlayer.hand
    expect(useUiStore.getState().selectedCardId).toBeNull()

    act(() => cardEls()[2]!.dispatchEvent(new MouseEvent('click', { bubbles: true })))
    expect(useUiStore.getState().selectedCardId).toBe(ids[2])
    expect(cardEls()[2]!.className).toContain('hud-hand__card--selected')

    act(() => cardEls()[5]!.dispatchEvent(new MouseEvent('click', { bubbles: true })))
    expect(useUiStore.getState().selectedCardId).toBe(ids[5])

    act(() => cardEls()[5]!.dispatchEvent(new MouseEvent('click', { bubbles: true })))
    expect(useUiStore.getState().selectedCardId).toBeNull()
  })

  it('the enlarged overlay renders, and at the FIXED prompt anchor — the same rect for every card', () => {
    setViewport(1280, 720)
    render()

    const rects: string[] = []
    for (const index of [0, 3, 6]) {
      act(() => cardEls()[index]!.dispatchEvent(new MouseEvent('click', { bubbles: true })))
      const overlay = document.querySelector<HTMLElement>('.hud-card-enlarged')
      expect(overlay, `no prominent display for card ${index}`).not.toBeNull()
      // `enlargeAnchor="prompt"` — the position must not depend on which card was clicked, which
      // is the ask's actual complaint ("currently it is slightly relative to the cards position
      // in the hand"). M8 owns the rect itself (`promptEnlargedRect`); this pins that the hand
      // asks for it.
      expect(overlay!.className).toContain('hud-card-enlarged--prompt')
      rects.push(
        [overlay!.style.left, overlay!.style.top, overlay!.style.width, overlay!.style.height].join('|'),
      )
    }
    expect(new Set(rects).size).toBe(1)
  })
})
