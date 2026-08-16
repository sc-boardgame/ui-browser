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
 *  2. the hovered fan never reaches `DrawDiscardPiles`, at all four viewports;
 *  3. the three deleted `--hand-*` tokens (also pinned from the CSS side in `BottomBar.test.ts`);
 *  4. ONE `transform` string per card, pinned term order `translate(…) rotate(…)`;
 *  5. clicking a card still writes `uiStore.selectedCardId` and opens the prominent display.
 *
 * Desktop only — the tap/press-and-hold path is M9's (`CardHand.touch.test.tsx`, 07 §4).
 *
 * ## Two live-feedback changes this file also covers
 *
 * > the hand combat cards on the normal ui should be closer to the draw pile on the right (when
 * > hovering the card hand should expand to the left)
 *
 * Done-when 2's invariant is unchanged in SUBSTANCE — the hovered fan must never overlap
 * `DrawDiscardPiles` — but its expression is: the fan no longer spreads symmetrically and the hand
 * no longer reserves the per-side overshoot as a permanent right margin. It now reads *"the hovered
 * fan's right edge never passes the resting footprint's right edge plus `margin-right`"*, with the
 * margin pinned to `handHoverRightReservePx` (0-1px) by exact equality, exactly as it used to be
 * pinned to `handHoverOvershootPx`.
 *
 * > On the desktop (not on mobile), when hovering over a specific combat card, the card needs to
 * > move up HIGHER (1/2 of a card higher!). The then created space below the card should still
 * > count towards it for the hover mechanism.
 *
 * The `'cardHover'` tier's `translateY` is now NEGATIVE (`-cardLiftPx`), and the vacated strip is
 * re-claimed as hit area by `.hud-hand__card--lifted::after`, sized from the same `cardLiftPx`.
 * Both are asserted below, including the property that makes the second one safe: the card plus
 * its band occupy exactly the box the un-lifted card would.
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
import {
  HAND_OVERFLOW,
  cardLiftPx,
  hiddenPx,
  overflowTranslateYPx,
  visiblePx,
} from '../common/bottomOverflow'
import { PopLayerProvider } from '../common/PopLayer'
import {
  DEFAULT_HAND_CONFIG,
  computeHandLayout,
  handCardHeight,
  handContainerWidth,
  handHoverOvershootPx,
  handHoverRightReservePx,
  handHoverShiftPx,
  handHoverStep,
  handMaxFanWidthPx,
  handRestStep,
} from '../common/handLayout'
import type { HandLayoutConfig } from '../common/handLayout'
import { CardHand } from './CardHand'

const HERE = dirname(fileURLToPath(import.meta.url))
const HAND_SIZE = mockPlayerView.localPlayer.hand.length

/**
 * Every px literal that is NOT inside a `calc(…)` — the same definition of "bare" that
 * `bottomHudScaling.test.ts`'s own `barePxLiterals`/`stripCalc` pair uses, restated here rather
 * than exported across two test files.
 *
 * The distinction is the whole point of both alarms: a literal inside `calc(Npx * var(--ui-scale))`
 * is a SCALED dimension, which is what every dimension under `hud/bottom/` is required to be after
 * the live-device defect that iteration 14 M5 fixed; a bare one is an unscaled mirror of a number
 * that lives in TS, which is hazard H1. This assertion has always meant the latter — it just used
 * to be able to spell it as a plain regex, because at the time this stylesheet contained no `calc()`
 * at all. `.hud-hand__card--discard-picked`'s scaled ring is the first one, so the spelling caught
 * up; the strictness did not change.
 *
 * One level of nesting is enough for this file (`calc(2px * var(--ui-scale))`).
 */
function barePxLiterals(css: string): string[] {
  return css.replace(/calc\((?:[^()]|\([^()]*\))*\)/g, '').match(/[0-9.]+px/g) ?? []
}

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

/** The `Xpx` term of a `translate(calc(-50% + Xpx), Npx) rotate(Ddeg)` transform — the card's
 *  centre, in px from the fan's centre. Since the live-feedback change it carries the hovered
 *  fan's leftward shift as well as `computeHandLayout`'s own offset, which is exactly why the
 *  clearance assertions below read it off the DOM instead of recomputing it. */
function translateXOf(el: HTMLElement): number {
  const m = el.style.transform.match(/translate\(\s*calc\(-50% \+ (-?[0-9.]+)px\)/)
  expect(m, `no translate(calc(-50% + …px), …) in "${el.style.transform}"`).not.toBeNull()
  return Number(m![1])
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
    const rest = overflowTranslateYPx(cardHeight, HAND_OVERFLOW, 'rest')
    const cluster = overflowTranslateYPx(cardHeight, HAND_OVERFLOW, 'clusterHover')
    const card = overflowTranslateYPx(cardHeight, HAND_OVERFLOW, 'cardHover')

    // The three states are genuinely distinct — this is the assertion that fails first if a
    // future edit collapses two tiers into one (e.g. by "simplifying" HAND_OVERFLOW).
    expect(new Set([rest, cluster, card]).size).toBe(3)
    expect(rest).toBeGreaterThan(cluster)
    expect(cluster).toBeGreaterThan(card)
    // ⚠ AMENDED, not broken. The ask's *"fully visible (no overflow)"* — `translateY(0)`, flush
    // with the bottom edge — was superseded by later feedback from the same user: *"when hovering
    // over a specific combat card, the card needs to move up HIGHER (1/2 of a card higher!)"*. The
    // card is still fully visible (`hiddenPx` is still 0); it now floats a quarter card ABOVE the
    // line (halved again from the shipped half card by a follow-up live feedback, *"goes up a bit
    // too much. Half that distance it goes up!"*), which is what makes this term negative.
    expect(hiddenPx(cardHeight, HAND_OVERFLOW, 'cardHover')).toBe(0)
    expect(card).toBe(-cardLiftPx(cardHeight, HAND_OVERFLOW, 'cardHover'))
    expect(card).toBe(-39) // 156px card at 1280x720, a quarter of it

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
    const cluster = overflowTranslateYPx(cardHeight, HAND_OVERFLOW, 'clusterHover')

    pointerEnterFromOutside(handEl())
    pointerMove(handEl(), cardEls()[3]!)

    // Still the cluster tier for EVERY card, including the one under the pointer: without
    // `(hover: hover)` there is no per-card hover effect at all (05 §4.4).
    expect(cardEls().map(translateYOf)).toEqual(Array(HAND_SIZE).fill(cluster))
    expect(cardEls().map(translateYOf)).not.toContain(
      overflowTranslateYPx(cardHeight, HAND_OVERFLOW, 'cardHover'),
    )
    // …and no card gets the taller lift, or the hit-area band that goes with it — the *"on the
    // desktop (not on mobile)"* half of the live ask, gated on capability, never on width (H6).
    expect(container.querySelectorAll('.hud-hand__card--lifted')).toHaveLength(0)
    expect(cardEls().map((el) => el.style.getPropertyValue('--hand-card-lift'))).toEqual(
      Array(HAND_SIZE).fill(''),
    )
  })
})

// ─────────────────────────────────────────────────────────────────────────────────────────────
// [Live feedback] *"On the desktop (not on mobile), when hovering over a specific combat card, the
// card needs to move up HIGHER (1/2 of a card higher!). The then created space below the card
// should still count towards it for the hover mechanism."*
//
// [Live feedback follow-up] *"the individual card that's hovered over goes up a bit too much. Half
// that distance it goes up!"* — the lift itself (`HAND_OVERFLOW.cardHoverLift`) went 0.5 -> 0.25,
// so the card now floats a QUARTER card above the line, not half.
// ─────────────────────────────────────────────────────────────────────────────────────────────

describe.each(VIEWPORTS)('the per-card hover lifts a quarter card higher at $name', ({ w, h }) => {
  it('the hovered card`s translateY is exactly a quarter card ABOVE the bottom edge, not flush with it', () => {
    setViewport(w, h)
    render()

    const cfg = configFor(w, h)
    const cardHeight = Math.round(handCardHeight(cfg))
    const lift = cardLiftPx(cardHeight, HAND_OVERFLOW, 'cardHover')

    pointerEnterFromOutside(handEl())
    pointerMove(handEl(), cardEls()[3]!)

    // A quarter of a card, rounded to the pixel like every other term here.
    expect(lift).toBe(Math.round(cardHeight / 4))
    expect(lift).toBeGreaterThan(0)
    // The pre-change behaviour — and the thing the feedback supersedes — was `translateY(0)`.
    expect(translateYOf(cardEls()[3]!)).toBe(-lift)
    expect(translateYOf(cardEls()[3]!)).toBeLessThan(0)
  })
})

describe('the space the lift vacates still counts as the card`s own hover area', () => {
  it('the lifted card carries a hit-area band exactly as tall as the lift, hanging from its bottom edge', () => {
    setViewport(1280, 720)
    render()

    const cfg = configFor(1280, 720)
    const cardHeight = Math.round(handCardHeight(cfg))
    const lift = cardLiftPx(cardHeight, HAND_OVERFLOW, 'cardHover')

    pointerEnterFromOutside(handEl())
    pointerMove(handEl(), cardEls()[3]!)

    const hoveredEl = cardEls()[3]!
    expect(hoveredEl.className).toContain('hud-hand__card--lifted')
    // THE identity the whole mechanism rests on: the band is exactly as tall as the card rose, so
    // `card ∪ band` is precisely the box the card would occupy with no lift at all. A band that
    // were shorter would leave a dead strip the pointer falls into (flicker); a taller one would
    // claim pixels below the card's un-lifted bottom edge (a click sponge over the map).
    expect(hoveredEl.style.getPropertyValue('--hand-card-lift')).toBe(`${lift}px`)
    expect(lift).toBe(-translateYOf(hoveredEl))

    // Nobody else has one.
    expect(container.querySelectorAll('.hud-hand__card--lifted')).toHaveLength(1)
    for (const [i, el] of cardEls().entries()) {
      if (i === 3) continue
      expect(el.style.getPropertyValue('--hand-card-lift')).toBe('')
    }
  })

  it('CardHand.css realises that band as a pseudo-element of the CARD — which is why no pointerleave is generated at all', () => {
    const css = readFileSync(resolve(HERE, 'CardHand.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')

    // Attached to the card, not to a sibling element or to `.hud-hand`: hit-testing a
    // pseudo-element resolves to its ORIGINATING element, so the browser never fires the
    // `pointerout` that would drop the hover in the first place. No JS, no extra listener (H4).
    expect(css).toMatch(/\.hud-hand__card--lifted::after\s*\{/)
    const rule = css.slice(css.indexOf('.hud-hand__card--lifted::after'))
    const body = rule.slice(rule.indexOf('{'), rule.indexOf('}'))
    expect(body).toMatch(/content:\s*''/)
    expect(body).toMatch(/position:\s*absolute/)
    // Downward from the card's own bottom edge, exactly `--hand-card-lift` tall — never a fixed
    // size, never a negative `bottom`/`margin` that would reach past it.
    expect(body).toMatch(/top:\s*100%/)
    expect(body).toMatch(/height:\s*var\(--hand-card-lift, 0\)/)
    expect(body).not.toMatch(/bottom:/)
    // Invisible: it must not paint anything over the map or over the cards it overlaps.
    expect(body).not.toMatch(/background/)
    expect(body).not.toMatch(/border/)
    // Hazard H1: the SIZE is `CardHand.tsx`'s (`cardLiftPx`), handed in as a custom property. The
    // stylesheet must not mirror it with a literal of its own — the drift-alarm row in
    // `bottomHudScaling.test.ts` still counts exactly one bare px literal in this file.
    expect(barePxLiterals(css)).toEqual(['6px'])
  })

  it('cannot swallow a map click: the band exists ONLY while that card is hovered, and never reaches below where the card already was', () => {
    setViewport(1280, 720)
    render()

    const cfg = configFor(1280, 720)
    const cardHeight = Math.round(handCardHeight(cfg))
    const lift = cardLiftPx(cardHeight, HAND_OVERFLOW, 'cardHover')

    // 1. At rest — the state the map is clicked in — there is no band at all.
    expect(container.querySelectorAll('.hud-hand__card--lifted')).toHaveLength(0)

    // 2. On CLUSTER hover — the pointer is in the hand but on no card — still none.
    pointerEnterFromOutside(handEl())
    expect(container.querySelectorAll('.hud-hand__card--lifted')).toHaveLength(0)

    // 3. On card hover, the union `card ∪ band` has its bottom edge exactly where the un-lifted
    //    card's bottom edge would be: `translateY + cardHeight + band === 0 + cardHeight`. So the
    //    hand claims no pixel it did not already claim before this change — the extra hit area is
    //    entirely ABOVE, in the pixels the card is now visibly drawn on.
    pointerMove(handEl(), cardEls()[3]!)
    const y = translateYOf(cardEls()[3]!)
    const bandPx = Number.parseFloat(cardEls()[3]!.style.getPropertyValue('--hand-card-lift'))
    expect(y + cardHeight + bandPx).toBe(
      hiddenPx(cardHeight, HAND_OVERFLOW, 'cardHover') + cardHeight,
    )
    expect(bandPx).toBe(lift)

    // 4. …and it is gone again the moment the pointer leaves the card.
    pointerMove(cardEls()[3]!, handEl())
    expect(container.querySelectorAll('.hud-hand__card--lifted')).toHaveLength(0)
    pointerMove(handEl(), null)
    expect(container.querySelectorAll('.hud-hand__card--lifted')).toHaveLength(0)
  })

  it.each(VIEWPORTS)(
    '$name: the union covers EVERY pixel the pointer could have been on when it triggered the hover — the no-flicker property',
    ({ w, h }) => {
      setViewport(w, h)
      render()

      const cfg = configFor(w, h)
      const cardHeight = Math.round(handCardHeight(cfg))

      // Heights measured ABOVE the bottom anchor line (positive up), which is where the pointer
      // lives — nothing on screen is below it.
      const clusterTop = cardHeight - hiddenPx(cardHeight, HAND_OVERFLOW, 'clusterHover')
      // A pointer can only be on the card, and only above the line, so the interval that can
      // possibly have produced `setHovered(id)` is [0, clusterTop].
      pointerEnterFromOutside(handEl())
      pointerMove(handEl(), cardEls()[3]!)

      const y = translateYOf(cardEls()[3]!)
      const band = Number.parseFloat(cardEls()[3]!.style.getPropertyValue('--hand-card-lift'))
      const unionBottom = -y - band // card bottom (= -translateY, above-line), minus the band
      const unionTop = -y + cardHeight

      // The union's bottom edge lands exactly ON the anchor line — because `hiddenPx` at
      // `cardHover` is 0 and the band is exactly the lift. So there is no pixel of screen below
      // the lifted card that the card does not still own, and the pointer that triggered the
      // hover is necessarily still inside it: no `pointerleave`, no drop, no oscillation.
      expect(unionBottom).toBe(0)
      expect(unionTop).toBeGreaterThanOrEqual(clusterTop)
    },
  )

  it('the hand`s own box is unchanged by the lift — no taller hit area, so no new blocking over the map', () => {
    setViewport(1280, 720)
    render()

    const before = { width: handEl().style.width, height: handEl().style.height }
    pointerEnterFromOutside(handEl())
    pointerMove(handEl(), cardEls()[3]!)
    expect({ width: handEl().style.width, height: handEl().style.height }).toEqual(before)
    // `.hud-hand`'s height is still the RESTING visible slice, not the lifted card's reach.
    const cfg = configFor(1280, 720)
    expect(handEl().style.height).toBe(
      `${visiblePx(Math.round(handCardHeight(cfg)), HAND_OVERFLOW, 'rest')}px`,
    )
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

    // `shiftX` is the hovered fan's leftward shift (0 at rest) — the live-feedback change that
    // makes the hover expansion one-sided.
    const expected = (step: number, y: number, shiftX: number) =>
      Array.from({ length: HAND_SIZE }, (_, i) => {
        const l = computeHandLayout(HAND_SIZE, i, cfg, step)
        return `translate(calc(-50% + ${l.translateX + shiftX}px), ${y}px) rotate(${l.rotateDeg}deg)`
      })

    expect(cardEls().map((el) => el.style.transform)).toEqual(
      expected(handRestStep(HAND_SIZE, cfg), overflowTranslateYPx(cardHeight, HAND_OVERFLOW, 'rest'), 0),
    )

    pointerEnterFromOutside(handEl())
    expect(cardEls().map((el) => el.style.transform)).toEqual(
      expected(
        handHoverStep(HAND_SIZE, cfg),
        overflowTranslateYPx(cardHeight, HAND_OVERFLOW, 'clusterHover'),
        handHoverShiftPx(HAND_SIZE, cfg),
      ),
    )
  })
})

// ─────────────────────────────────────────────────────────────────────────────────────────────
// Done-when 2 — the hovered fan never reaches DrawDiscardPiles
// ─────────────────────────────────────────────────────────────────────────────────────────────

describe.each(VIEWPORTS)(
  'the hovered fan clears DrawDiscardPiles at $name (done-when 2, re-stated for the one-sided spread)',
  ({ w, h }) => {
    it('THE INVARIANT: the hovered fan`s right edge never passes the resting footprint`s right edge + margin-right', () => {
      setViewport(w, h)
      render()

      const cfg = configFor(w, h)
      const appliedMarginRight = Number.parseFloat(handEl().style.marginRight)
      expect(Number.isNaN(appliedMarginRight), 'no margin-right applied to .hud-hand').toBe(false)

      // Measured on the DOM, not asserted from the formula: every card's rendered `translateX`
      // (which already carries the hover shift) plus half a card is its right edge, relative to
      // the fan's centre. The piles begin at the footprint's right edge plus this margin plus the
      // cluster's own `--hud-gap`, so this is the whole clearance question.
      pointerEnterFromOutside(handEl())
      pointerMove(handEl(), cardEls()[HAND_SIZE - 1]!)
      const halfFootprint = handContainerWidth(HAND_SIZE, cfg) / 2
      const rightEdges = cardEls().map((el) => translateXOf(el) + cfg.cardWidth / 2)
      expect(Math.max(...rightEdges)).toBeLessThanOrEqual(halfFootprint + appliedMarginRight)
    })

    it('the margin is `handHoverRightReservePx` EXACTLY — rounding slack (0-1px), not the old symmetric overshoot', () => {
      setViewport(w, h)
      render()

      const cfg = configFor(w, h)
      const reserve = handHoverRightReservePx(HAND_SIZE, cfg)
      const appliedMarginRight = Number.parseFloat(handEl().style.marginRight)

      // Exact equality in BOTH directions, as before: the hand's footprint is what the right
      // cluster's width is computed from (04 §2.3), so a padded margin would push the whole
      // cluster left for no reason — and a short one would let the fan touch the piles.
      expect(appliedMarginRight).toBe(reserve)
      expect(reserve).toBeLessThanOrEqual(1)
      // [Live feedback, *"should be closer to the draw pile on the right"*] The number this
      // replaces, and by how much the hand moved toward the piles at this viewport.
      expect(handHoverOvershootPx(HAND_SIZE, cfg) - reserve).toBeGreaterThan(20)
    })

    it('…and the spread it no longer takes on the right is taken on the LEFT instead — twice over', () => {
      setViewport(w, h)
      render()

      const cfg = configFor(w, h)
      const overshoot = handHoverOvershootPx(HAND_SIZE, cfg)
      const halfFootprint = handContainerWidth(HAND_SIZE, cfg) / 2

      const restLeft = Math.min(...cardEls().map((el) => translateXOf(el) - cfg.cardWidth / 2))
      pointerEnterFromOutside(handEl())
      const hoverLeft = Math.min(...cardEls().map((el) => translateXOf(el) - cfg.cardWidth / 2))

      // At rest the fan fills its footprint and no more; hovered, it reaches 2x the per-side
      // overshoot past the footprint's left edge — into the map space, over the (display-only,
      // DOM-earlier) centre cluster. *"When hovering the card hand should expand to the left."*
      expect(restLeft).toBeGreaterThanOrEqual(-halfFootprint - 1)
      // Within a pixel: `handHoverOvershootPx` rounds, the fan's own span does not.
      expect(Math.abs(-halfFootprint - hoverLeft - 2 * overshoot)).toBeLessThanOrEqual(1)
      expect(overshoot).toBeGreaterThan(0)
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
    // Hazard H1: the sizes live in TS. The only BARE px literal left in this stylesheet is the
    // selected card's decorative drop-shadow blur (pinned separately by bottomHudScaling.test.ts).
    expect(barePxLiterals(css)).toEqual(['6px'])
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
