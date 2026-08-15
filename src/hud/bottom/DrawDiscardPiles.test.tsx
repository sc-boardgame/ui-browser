// @vitest-environment jsdom
/**
 * DrawDiscardPiles.test.tsx — Iteration 14, M5 (docs .../iteration14/04-cards-piles-hand.md §3,
 * 06-milestones.md M5's done-when).
 *
 * Renders the REAL `<DrawDiscardPiles>` through `react-dom/client` + `act` (this repo's own
 * no-testing-library idiom — see `CommandsArea.test.tsx`, `CombatHands.test.tsx`), seeded with
 * the shared `mockPlayerView`/`mockCatalog` fixtures (draw 9, discard top `cardId(4)`, discard
 * count 3 — the same reference fixture `verify-geometry.mjs` and `04-cards-piles-hand.md` cite).
 *
 * What this pins, each to a specific M5 done-when item:
 *  1. `Draw`/`Discard` are the FIRST DOM child of their `.hud-draw-discard__pile`.
 *  2. `.hud-cardback__count` has exactly one `count`-passing consumer in this codebase
 *     (`DrawDiscardPiles`'s draw pile) — grepped, not assumed; see the commit message for the
 *     grep transcript.
 *  3. The pile wrapper's height (`.hud-draw-discard__frame`) equals
 *     `visiblePx(pileHeight, PILE_OVERFLOW, 'rest')` and the card's `translateY`
 *     (`.hud-draw-discard__shift`) equals `hiddenPx(...)`, at 1280×720 AND 393×852 — the two
 *     viewports the milestone names, computed via the real `pileCardWidthPx`/`computeUiScale`,
 *     never hand-derived (hazard H9).
 *  4. `.hud-cardback` keeps `overflow: hidden` (CardBack.css, unaffected by the M5 rework).
 *  5. Q5's default (08-open-questions.md) — a count badge on the non-empty discard — renders.
 */
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mockCatalog } from '../../engine/fixtures/catalog'
import { mockPlayerView } from '../../engine/fixtures/playerView'
import { useGameStore } from '../../state/gameStore'
import { computeUiScale, useUiScaleStore } from '../../state/uiScale'
import { pileCardWidthPx } from '../common/bottomCardSizes'
import { PILE_OVERFLOW, hiddenPx, visiblePx } from '../common/bottomOverflow'
import { CARD_ASPECT } from '../common/cardGeometry'
import { PopLayerProvider } from '../common/PopLayer'
import { DrawDiscardPiles } from './DrawDiscardPiles'

const HERE = dirname(fileURLToPath(import.meta.url))

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  useGameStore.getState().seed(mockPlayerView, mockCatalog)
  useUiScaleStore.setState({ scale: 1 })
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  document.head.querySelectorAll('style[data-test-css]').forEach((n) => n.remove())
  // Restore the real viewport so a later test file's `window.innerWidth` reads aren't polluted.
  Object.defineProperty(window, 'innerWidth', { value: 1024, writable: true, configurable: true })
  Object.defineProperty(window, 'innerHeight', { value: 768, writable: true, configurable: true })
  useUiScaleStore.setState({ scale: 1 })
})

function setViewport(w: number, h: number) {
  Object.defineProperty(window, 'innerWidth', { value: w, writable: true, configurable: true })
  Object.defineProperty(window, 'innerHeight', { value: h, writable: true, configurable: true })
  useUiScaleStore.setState({ scale: computeUiScale(w, h) })
}

describe('DOM order — Draw/Discard label is the FIRST child of its pile (done-when 1)', () => {
  it('renders <span class="hud-draw-discard__label"> before the card frame in both piles', () => {
    setViewport(1280, 720)
    act(() =>
      root.render(
        <PopLayerProvider>
          <DrawDiscardPiles />
        </PopLayerProvider>,
      ),
    )

    const piles = container.querySelectorAll('.hud-draw-discard__pile')
    expect(piles.length).toBe(2)
    for (const pile of piles) {
      const first = pile.firstElementChild
      expect(first).not.toBeNull()
      expect(first?.className).toBe('hud-draw-discard__label')
      expect(first?.tagName).toBe('SPAN')
    }
    const labels = Array.from(container.querySelectorAll('.hud-draw-discard__label')).map((n) => n.textContent)
    expect(labels).toEqual(['Draw', 'Discard'])
  })
})

describe.each([
  { name: '1280x720', w: 1280, h: 720 },
  { name: '393x852', w: 393, h: 852 },
])('pile overflow geometry at $name (done-when 3)', ({ w, h }) => {
  it('frame height = visiblePx(pileHeight, PILE_OVERFLOW, "rest"); shift translateY = hiddenPx(...)', () => {
    setViewport(w, h)
    act(() =>
      root.render(
        <PopLayerProvider>
          <DrawDiscardPiles />
        </PopLayerProvider>,
      ),
    )

    const scale = computeUiScale(w, h)
    const pileWidth = pileCardWidthPx(w, h, scale)
    const pileHeight = Math.round(pileWidth * CARD_ASPECT)
    const expectedFrameHeight = visiblePx(pileHeight, PILE_OVERFLOW, 'rest')
    const expectedShiftY = hiddenPx(pileHeight, PILE_OVERFLOW, 'rest')

    const frames = container.querySelectorAll('.hud-draw-discard__frame')
    const shifts = container.querySelectorAll('.hud-draw-discard__shift')
    expect(frames.length).toBe(2) // draw pile + discard pile
    expect(shifts.length).toBe(2)

    for (const frame of Array.from(frames)) {
      expect((frame as HTMLElement).style.height).toBe(`${expectedFrameHeight}px`)
      expect((frame as HTMLElement).style.width).toBe(`${pileWidth}px`)
    }
    for (const shift of Array.from(shifts)) {
      expect((shift as HTMLElement).style.transform).toBe(`translateY(${expectedShiftY}px)`)
    }
  })
})

// ═══════════════════════════════════════════════════════════════════════════════════════════════
// REGRESSION — "draw and discard piles are invisible" (live bug report on the finished iteration)
// ═══════════════════════════════════════════════════════════════════════════════════════════════
//
// The block above pins two NUMBERS (frame height, translateY) and both were, and still are,
// correct — which is exactly why it did not catch this. What was wrong was where those numbers were
// applied FROM: `.hud-draw-discard__shift` sat in normal flow, so its top edge was the frame's top
// edge. The frame is bottom-anchored to the screen's bottom edge and is only `visiblePx` (h/3)
// tall, so a top-anchored card was ALREADY showing exactly its top third with no transform at all;
// `translateY(hiddenPx)` (2h/3) then applied the same overflow a second time and pushed the card's
// top h/3 BELOW the bottom of the screen. Zero pixels of either pile on screen, at every viewport.
//
// So this block asserts the thing the numbers could not: RESOLVE the pile's box against the
// viewport's bottom edge and require that a non-zero, correct band of it is actually on screen.
// The shipped stylesheets are injected into jsdom and read back through `getComputedStyle`, so the
// anchoring half of the model comes from the real cascade rather than from a copy of it here.

/** Injects the two shipped stylesheets that decide where a pile lands on screen. Tagged so the
 *  shared `afterEach` can remove them. */
function injectHudCss(): void {
  const srcRoot = resolve(HERE, '../..')
  const style = document.createElement('style')
  style.setAttribute('data-test-css', 'bottom-hud')
  style.textContent = [
    readFileSync(resolve(srcRoot, 'hud/bottom/BottomHud.css'), 'utf8'),
    readFileSync(resolve(srcRoot, 'hud/bottom/DrawDiscardPiles.css'), 'utf8'),
  ].join('\n')
  document.head.appendChild(style)
}

/** `env(safe-area-inset-bottom, 0px)` — `0px` on every device without a home indicator, desktop
 *  included (`index.css`'s `--safe-bottom`). The clusters anchor to `bottom: var(--safe-bottom)`,
 *  so this is the y (from the top) of the line every bottom-HUD cluster sits on. */
const SAFE_BOTTOM_PX = 0

describe('the pile is actually ON SCREEN — resolved against the viewport bottom edge', () => {
  describe.each([
    { name: '1280x720', w: 1280, h: 720 },
    { name: '1920x1080', w: 1920, h: 1080 },
    { name: '393x852', w: 393, h: 852 },
    { name: '852x393', w: 852, h: 393 },
  ])('at $name', ({ w, h }) => {
    it('renders a non-zero visible band inside the viewport, exactly the resting visible third', () => {
      injectHudCss()
      setViewport(w, h)
      act(() =>
        root.render(
          <PopLayerProvider>
            {/* The real container chain from `BottomHud.tsx`: the piles only ever render inside the
                bottom-anchored right cluster, and it is that anchor the assertion resolves against. */}
            <div className="hud-bottom-hud">
              <div className="hud-bottom-hud__cluster hud-bottom-hud__cluster--right">
                <DrawDiscardPiles />
              </div>
            </div>
          </PopLayerProvider>,
        ),
      )

      const scale = computeUiScale(w, h)
      const cardHeight = Math.round(pileCardWidthPx(w, h, scale) * CARD_ASPECT)

      // ── the premises of the model below, each read off the SHIPPED css/DOM, not assumed ────────
      const cluster = container.querySelector('.hud-bottom-hud__cluster--right') as HTMLElement
      const clusterCss = window.getComputedStyle(cluster)
      // Bottom-anchored, and bottom-ALIGNED: the frame's bottom edge is the cluster's bottom edge.
      expect(clusterCss.position).toBe('absolute')
      expect(clusterCss.alignItems).toBe('flex-end')
      const row = container.querySelector('.hud-draw-discard') as HTMLElement
      expect(window.getComputedStyle(row).alignItems).toBe('flex-end')
      const pile = container.querySelector('.hud-draw-discard__pile') as HTMLElement
      expect(window.getComputedStyle(pile).flexDirection).toBe('column')
      // ...and the frame is that column's LAST child, so nothing sits between it and that edge.
      expect(pile.lastElementChild?.className).toBe('hud-draw-discard__frame')

      const frames = Array.from(container.querySelectorAll('.hud-draw-discard__frame'))
      expect(frames.length).toBe(2)

      for (const frameNode of frames) {
        const frame = frameNode as HTMLElement
        const shift = frame.querySelector('.hud-draw-discard__shift') as HTMLElement
        const frameHeight = Number.parseFloat(frame.style.height)
        const translateY = Number.parseFloat(
          /translateY\((-?[\d.]+)px\)/.exec(shift.style.transform)?.[1] ?? 'NaN',
        )
        expect(Number.isFinite(frameHeight)).toBe(true)
        expect(Number.isFinite(translateY)).toBe(true)

        // THE bit that was wrong. `translateY` means "how much of this card is hidden" only if the
        // card's bottom edge starts ON the anchor line (`bottomOverflow.ts`'s diagram; the same
        // `position: absolute; bottom: 0` `.hud-hand__card` uses). Read from the real cascade.
        const shiftCss = window.getComputedStyle(shift)
        const bottomAnchored =
          shiftCss.position === 'absolute' && Number.parseFloat(shiftCss.bottom) === 0

        // Viewport coordinates, y measured DOWN from the top of the screen.
        const anchorY = h - SAFE_BOTTOM_PX // the line every cluster sits on = the frame's bottom
        const cardTopY =
          (bottomAnchored ? anchorY - cardHeight : anchorY - frameHeight) + translateY
        const cardBottomY = cardTopY + cardHeight
        const visiblePxOnScreen = Math.max(0, Math.min(cardBottomY, h) - Math.max(cardTopY, 0))

        // 1. Something is on screen at all. This is the assertion the bug report is.
        expect(visiblePxOnScreen).toBeGreaterThan(0)
        // 2. The card's top edge is inside the viewport, not below its bottom edge.
        expect(cardTopY).toBeLessThan(h)
        // 3. And it is the RIGHT amount — the resting visible third, i.e. the frame's own height:
        //    still ~2/3 overflowed off the bottom (README commitment 2), not "fixed" to fit.
        expect(visiblePxOnScreen).toBe(frameHeight)
        expect(visiblePxOnScreen).toBe(visiblePx(cardHeight, PILE_OVERFLOW, 'rest'))
        // 4. ...and the hidden remainder really is below the screen's bottom edge.
        expect(cardBottomY - h).toBe(hiddenPx(cardHeight, PILE_OVERFLOW, 'rest'))
      }
    })
  })
})

describe('count badges are top-anchored, not bottom (done-when 2)', () => {
  it('.hud-cardback__count (draw pile) has no other count-passing consumer in src/ — grep confirmed', () => {
    // Mirrors the grep run for the commit message: `<CardBack ... count=` appears exactly once
    // in src/**, at DrawDiscardPiles.tsx's draw pile. `CombatHands.tsx`'s two `<CardBack>` call
    // sites never pass `count`. If a second `count`-passing caller is ever added, this grep (and
    // the milestone's own instruction) says it must switch to a modifier class instead of editing
    // `.hud-cardback__count` directly.
    const srcRoot = resolve(HERE, '../..')
    const drawDiscardTsx = readFileSync(resolve(srcRoot, 'hud/bottom/DrawDiscardPiles.tsx'), 'utf8')
    const combatHandsTsx = readFileSync(resolve(srcRoot, 'hud/combat/CombatHands.tsx'), 'utf8')
    expect(drawDiscardTsx).toMatch(/<CardBack\s+count=/)
    expect(combatHandsTsx).not.toMatch(/<CardBack[^>]*\scount=/)
  })

  it('.hud-cardback__count is top-anchored, not bottom (CardBack.css)', () => {
    const srcRoot = resolve(HERE, '../..')
    const css = readFileSync(resolve(srcRoot, 'hud/common/CardBack.css'), 'utf8')
    const block = css.match(/\.hud-cardback__count\s*\{([\s\S]*?)\}/)?.[1] ?? ''
    expect(block).toMatch(/top:\s*3px;/)
    expect(block).not.toMatch(/bottom:\s*3px;/)
  })

  it('.hud-draw-discard__empty-count is top-anchored, not bottom (DrawDiscardPiles.css)', () => {
    const srcRoot = resolve(HERE, '../..')
    const css = readFileSync(resolve(srcRoot, 'hud/bottom/DrawDiscardPiles.css'), 'utf8')
    const block = css.match(/\.hud-draw-discard__empty-count\s*\{([\s\S]*?)\}/)?.[1] ?? ''
    expect(block).toMatch(/top:\s*calc\(3px \* var\(--ui-scale\)\);/)
    expect(block).not.toMatch(/bottom:\s*calc\(3px \* var\(--ui-scale\)\);/)
  })
})

describe('.hud-cardback keeps overflow: hidden (done-when 4)', () => {
  it('CardBack.css — the back-art clip is untouched by the M5 overflow rework', () => {
    const srcRoot = resolve(HERE, '../..')
    const css = readFileSync(resolve(srcRoot, 'hud/common/CardBack.css'), 'utf8')
    const block = css.match(/\.hud-cardback\s*\{([\s\S]*?)\}/)?.[1] ?? ''
    expect(block).toMatch(/overflow:\s*hidden;/)
  })
})

describe('Q5 default — a count badge on the non-empty discard (done-when 5)', () => {
  it('the discard pile (discardTopId present, discardCount 3 in the fixture) renders a .hud-draw-discard__count badge reading 3', () => {
    setViewport(1280, 720)
    act(() =>
      root.render(
        <PopLayerProvider>
          <DrawDiscardPiles />
        </PopLayerProvider>,
      ),
    )

    expect(mockPlayerView.localPlayer.discardTopId).toBeDefined()
    expect(mockPlayerView.localPlayer.discardCount).toBe(3)

    const badge = container.querySelector('.hud-draw-discard__count')
    expect(badge).not.toBeNull()
    expect(badge?.textContent).toBe('3')

    // It overlays the real <Card> (`.hud-card`), not a second card-back — the discard is
    // public/face-up (DrawDiscardPiles.tsx's own header comment).
    const discardCardWrap = badge?.closest('.hud-draw-discard__discard-card')
    expect(discardCardWrap?.querySelector('.hud-card')).not.toBeNull()
  })

  it('is NOT implemented via a <Card count> prop — the shared card component stays free of pile-specific chrome', () => {
    const srcRoot = resolve(HERE, '../..')
    const cardTsx = readFileSync(resolve(srcRoot, 'hud/common/Card.tsx'), 'utf8')
    expect(cardTsx).not.toMatch(/count/)
  })
})
