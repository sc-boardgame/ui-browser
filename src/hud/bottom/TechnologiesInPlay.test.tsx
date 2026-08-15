// @vitest-environment jsdom
/**
 * TechnologiesInPlay.test.tsx — Iteration 14, M7 (docs .../iteration14/04-cards-piles-hand.md §5,
 * 06-milestones.md M7's done-when). Mirrors `EventCardsInPlay.test.tsx`'s shape — see that file's
 * header for the full rationale of each assertion — minus the scroll-wrapper/H3 checks, which do
 * not apply here: this strip is `flex: 0 0 auto` / `overflow: visible` and never scrolls (doc
 * §5.3's own closing line — a player's play-area technologies are bounded by their faction's
 * pool). Fixture: `playAreaTechnologies: [201, 202]`.
 *
 * [Fix, "in-play strips under-visible"] Each card's `translateY` now lives on the bottom-anchored
 * `.hud-technologies-in-play__card-shift` child, not the flex-item frame itself — the same
 * `frame`/`shift` split `EventCardsInPlay`/`DrawDiscardPiles` use. A separate `describe` block below
 * ("the card is actually ON SCREEN") is the REGRESSION test for the under-visible bug itself.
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
import { TechnologiesInPlay } from './TechnologiesInPlay'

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
        <TechnologiesInPlay />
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

function expectedGeometry() {
  const w = inPlayCardWidthPx(1280, 720, 1)
  const h = Math.round(w * CARD_ASPECT)
  return { h, frameHeight: visiblePx(h, IN_PLAY_OVERFLOW, 'rest') }
}

describe('geometry — footprint and per-card translateY (done-when 1)', () => {
  it('renders one card per playAreaTechnologies entry (fixture: 2)', () => {
    render()
    expect(mockPlayerView.localPlayer.playAreaTechnologies.length).toBe(2)
    expect(container.querySelectorAll('.hud-technologies-in-play__card').length).toBe(2)
  })

  it('.hud-technologies-in-play height is the RESTING visible height', () => {
    render()
    const { frameHeight } = expectedGeometry()
    const strip = container.querySelector('.hud-technologies-in-play') as HTMLElement
    expect(strip.style.height).toBe(`${frameHeight}px`)
  })

  it('at rest, every card-shift translateY equals hiddenPx(h, IN_PLAY_OVERFLOW, "rest")', () => {
    render()
    const { h } = expectedGeometry()
    const expected = hiddenPx(h, IN_PLAY_OVERFLOW, 'rest')
    const shifts = container.querySelectorAll('.hud-technologies-in-play__card-shift')
    expect(shifts.length).toBe(2)
    for (const shift of Array.from(shifts)) {
      expect((shift as HTMLElement).style.transform).toBe(`translateY(${expected}px)`)
    }
  })

  it('hovering the strip lifts every card-shift to hiddenPx(h, IN_PLAY_OVERFLOW, "clusterHover")', () => {
    render()
    const { h } = expectedGeometry()
    const strip = container.querySelector('.hud-technologies-in-play') as HTMLElement
    pointerEnterFromOutside(strip)
    const expected = hiddenPx(h, IN_PLAY_OVERFLOW, 'clusterHover')
    const shifts = container.querySelectorAll('.hud-technologies-in-play__card-shift')
    expect(shifts.length).toBeGreaterThan(0)
    for (const shift of Array.from(shifts)) {
      expect((shift as HTMLElement).style.transform).toBe(`translateY(${expected}px)`)
    }
  })
})

describe('click opens the prompt-anchored prominent display and clears another selection (done-when 2)', () => {
  it('clicking a card selects it and renders .hud-card-enlarged--prompt', () => {
    render()
    const firstCard = container.querySelector('.hud-technologies-in-play__card') as HTMLElement
    act(() => firstCard.click())
    expect(useUiStore.getState().selectedCardId).toBe(cardId(201))
    const enlarged = document.querySelector('.hud-card-enlarged')
    expect(enlarged).not.toBeNull()
    expect(enlarged?.className).toContain('hud-card-enlarged--prompt')
  })

  it('clicking a card here REPLACES a selection made elsewhere — one global slot', () => {
    act(() => useUiStore.getState().setSelectedCardId(cardId(0)))
    render()
    const firstCard = container.querySelector('.hud-technologies-in-play__card') as HTMLElement
    act(() => firstCard.click())
    expect(useUiStore.getState().selectedCardId).toBe(cardId(201))
  })
})

// ═══════════════════════════════════════════════════════════════════════════════════════════════
// REGRESSION — "in-play strips under-visible" — see `EventCardsInPlay.test.tsx`'s identical block
// for the full rationale; this is the same test minus the H3 clip-box term, since this strip stays
// `overflow: visible` all the way up and never scrolls.
// ═══════════════════════════════════════════════════════════════════════════════════════════════

function injectHudCss(): void {
  const style = document.createElement('style')
  style.setAttribute('data-test-css', 'technologies-in-play')
  style.textContent = [
    readFileSync(resolve(SRC_ROOT, 'hud/bottom/BottomHud.css'), 'utf8'),
    readFileSync(resolve(SRC_ROOT, 'hud/bottom/TechnologiesInPlay.css'), 'utf8'),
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
            {/* The real container chain from `BottomHud.tsx` — see `EventCardsInPlay.test.tsx`'s
                identical block for why `bottom: 0` stands in for `centreClusterInsets`'s own
                arithmetic (out of this file's scope) and is still a faithful anchor line. */}
            <div className="hud-bottom-hud">
              <div className="hud-bottom-hud__cluster hud-bottom-hud__cluster--centre" style={{ bottom: 0 }}>
                <TechnologiesInPlay />
              </div>
            </div>
          </PopLayerProvider>,
        ),
      )

      const cardWidth = inPlayCardWidthPx(w, h, scale)
      const cardHeight = Math.round(cardWidth * CARD_ASPECT)

      const cluster = container.querySelector('.hud-bottom-hud__cluster--centre') as HTMLElement
      expect(window.getComputedStyle(cluster).position).toBe('absolute')
      const frames = Array.from(container.querySelectorAll('.hud-technologies-in-play__card'))
      expect(frames.length).toBe(2)

      // Anchor line, in viewport y (down from the top) — see `EventCardsInPlay.test.tsx`'s
      // identical note. No H3 clip box here: `.hud-technologies-in-play` stays `overflow: visible`,
      // so only the viewport edge bounds what's actually on screen.
      const anchorY = h

      function visibleBandFor(shift: HTMLElement): number {
        const translateY = Number.parseFloat(
          /translateY\((-?[\d.]+)px\)/.exec(shift.style.transform)?.[1] ?? 'NaN',
        )
        expect(Number.isFinite(translateY)).toBe(true)
        const cardBottomY = anchorY + translateY
        const cardTopY = cardBottomY - cardHeight
        return Math.max(0, Math.min(cardBottomY, h) - Math.max(cardTopY, 0))
      }

      for (const frameNode of frames) {
        const frame = frameNode as HTMLElement
        expect(window.getComputedStyle(frame).position).toBe('relative')
        const shift = frame.querySelector('.hud-technologies-in-play__card-shift') as HTMLElement
        expect(shift).not.toBeNull()
        const shiftCss = window.getComputedStyle(shift)
        // THE bit that was wrong — see `EventCardsInPlay.test.tsx`'s identical comment.
        expect(shiftCss.position).toBe('absolute')
        expect(Number.parseFloat(shiftCss.bottom)).toBe(0)

        const restVisible = visibleBandFor(shift)
        expect(restVisible).toBe(visiblePx(cardHeight, IN_PLAY_OVERFLOW, 'rest'))
      }

      pointerEnterFromOutside(container.querySelector('.hud-technologies-in-play') as HTMLElement)
      for (const frameNode of frames) {
        const shift = (frameNode as HTMLElement).querySelector(
          '.hud-technologies-in-play__card-shift',
        ) as HTMLElement
        const hoverVisible = visibleBandFor(shift)
        expect(hoverVisible).toBe(visiblePx(cardHeight, IN_PLAY_OVERFLOW, 'clusterHover'))
        expect(hoverVisible).toBeGreaterThan(visiblePx(cardHeight, IN_PLAY_OVERFLOW, 'rest'))
      }
    })
  })
})

describe('SOURCE OF TRUTH — enlargeOnHover / enlargeAnchor wiring (done-when 1, 5)', () => {
  it('TechnologiesInPlay.tsx passes enlargeOnHover={false} and enlargeAnchor="prompt" to <Card>', () => {
    const tsx = readFileSync(resolve(SRC_ROOT, 'hud/bottom/TechnologiesInPlay.tsx'), 'utf8')
    expect(tsx).toMatch(/enlargeOnHover=\{false\}/)
    expect(tsx).toMatch(/enlargeAnchor="prompt"/)
  })

  it("<Card>'s own enlargeOnHover default is untouched — still true", () => {
    const cardTsx = readFileSync(resolve(SRC_ROOT, 'hud/common/Card.tsx'), 'utf8')
    expect(cardTsx).toMatch(/enlargeOnHover\s*=\s*true/)
  })
})
