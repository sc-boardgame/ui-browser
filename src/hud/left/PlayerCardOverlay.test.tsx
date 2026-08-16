// @vitest-environment jsdom
/**
 * [Iteration 16 follow-up] `<PlayerCardOverlay/>` — the player card's large view.
 *
 * What only a render can answer, and what this file is therefore for:
 *
 *  1. **Every way out works.** Maintainer: *"clicking anywhere again in the large player card view
 *     should close it again."* That includes a click on the CARD, which an earlier version of this
 *     component deliberately excluded — so the click-on-the-card case is the load-bearing assertion
 *     here, not an incidental one.
 *  2. **It reads live data, not a snapshot.** The store holds a `PlayerId`; the summary is re-read
 *     from `gameStore` at render, so a card left open across a view refresh shows current numbers.
 *  3. **A stale id closes rather than rendering an empty frame** — the same "absent is absent" rule
 *     the card itself follows for its own fields.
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
import { playerId } from '../../engine/types'
import { useGameStore } from '../../state/gameStore'
import { usePlayerCardStore } from '../../state/playerCardStore'
import { PlayerCardOverlay } from './PlayerCardOverlay'

const KERRIGAN = playerId('queenofblades')

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  useGameStore.getState().seed(mockPlayerView, mockCatalog)
  usePlayerCardStore.setState({ enlargedPlayerId: null })
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  usePlayerCardStore.setState({ enlargedPlayerId: null })
})

function render() {
  act(() => root.render(<PlayerCardOverlay />))
}

describe('PlayerCardOverlay — opening and what it shows', () => {
  it('renders nothing while no card is enlarged', () => {
    render()
    expect(container.querySelector('.player-card-overlay')).toBeNull()
  })

  it('renders the enlarged player, at variant="large"', () => {
    act(() => usePlayerCardStore.getState().openLargeCard(KERRIGAN))
    render()
    expect(container.querySelector('.player-card--large')).not.toBeNull()
    expect(container.querySelector('.player-card__name')?.textContent).toBe('Queen of Blades')
  })

  // The whole reason the store holds an id rather than a summary.
  it('re-reads the player from the store, so a re-seed updates the open card in place', () => {
    act(() => usePlayerCardStore.getState().openLargeCard(KERRIGAN))
    render()
    expect(container.querySelector('.player-card__conquest-value')?.textContent).toBe('6')

    const bumped = {
      ...mockPlayerView,
      players: mockPlayerView.players.map((p) => (p.id === KERRIGAN ? { ...p, conquestPoints: 9 } : p)),
    }
    act(() => useGameStore.getState().seed(bumped, mockCatalog))
    expect(container.querySelector('.player-card__conquest-value')?.textContent).toBe('9')
  })

  it('a stale id renders nothing rather than an empty frame', () => {
    act(() => usePlayerCardStore.getState().openLargeCard(playerId('nobody')))
    render()
    expect(container.querySelector('.player-card-overlay')).toBeNull()
  })
})

describe('PlayerCardOverlay — every way out', () => {
  beforeEach(() => {
    act(() => usePlayerCardStore.getState().openLargeCard(KERRIGAN))
    render()
  })

  // ⚠️ THE LOAD-BEARING ONE. An earlier version routed dismissal through the backdrop alone and
  // deliberately let clicks on the card through, on the theory that a card-wide close target would
  // swallow touch scrolling. This card does not scroll — it is sized to fit the viewport on both
  // axes — so that reasoning was withdrawn. Maintainer: "clicking anywhere again in the large player
  // card view should close it again."
  it('a click ON THE CARD closes it', () => {
    const card = container.querySelector('.player-card--large') as HTMLElement
    act(() => card.click())
    expect(usePlayerCardStore.getState().enlargedPlayerId).toBeNull()
  })

  it('a click on something deep inside the card closes it too — the whole surface, not just its edge', () => {
    const inner = container.querySelector('.player-card__name') as HTMLElement
    act(() => inner.click())
    expect(usePlayerCardStore.getState().enlargedPlayerId).toBeNull()
  })

  it('a click on the backdrop closes it', () => {
    const backdrop = container.querySelector('.player-card-overlay__backdrop') as HTMLElement
    act(() => backdrop.click())
    expect(usePlayerCardStore.getState().enlargedPlayerId).toBeNull()
  })

  it('Escape closes it', () => {
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    })
    expect(usePlayerCardStore.getState().enlargedPlayerId).toBeNull()
  })

  // The backdrop button survives the root handler on purpose: it is what gives this dialog a real,
  // focusable, screen-reader-announced Close control, which an onClick on a <div> is not.
  it('keeps a real, labelled Close button for keyboard and assistive tech', () => {
    const backdrop = container.querySelector('.player-card-overlay__backdrop')
    expect(backdrop?.tagName).toBe('BUTTON')
    expect(backdrop?.getAttribute('aria-label')).toBe('Close')
  })

  it('closes exactly once when the click hits that button and then bubbles to the root', () => {
    const backdrop = container.querySelector('.player-card-overlay__backdrop') as HTMLElement
    act(() => backdrop.click())
    expect(usePlayerCardStore.getState().enlargedPlayerId).toBeNull()
    // Idempotent: the second handler firing on the same click must not reopen or throw.
    act(() => usePlayerCardStore.getState().closeLargeCard())
    expect(usePlayerCardStore.getState().enlargedPlayerId).toBeNull()
  })
})

// ── pointer-events source of truth ────────────────────────────────────────────────────────────
//
// ⚠️ EVERY `.click()` TEST ABOVE PASSED WHILE THIS OVERLAY WAS COMPLETELY DEAD TO THE MOUSE.
//
// `.hud-overlay` — the ancestor of every HUD surface — is `pointer-events: none` (`src/index.css`),
// so clicks fall through to the map in the gaps between panels. Every interactive descendant has to
// re-enable `auto` on itself. This overlay did not, so neither the click-anywhere dismissal nor its
// own Close button was hit-testable, on any platform; Escape was the only way out. Reported twice
// ("on desktop I still cannot click anywhere to close", then "on mobile too").
//
// jsdom implements no hit-testing whatsoever — `element.click()` dispatches straight at the node,
// ignoring `pointer-events` entirely — so a render test CANNOT observe this class of bug, and the
// ones above cheerfully asserted a dismissal that never happened in a browser. The CSS text is the
// only honest instrument available, which is exactly the reasoning `BottomHud`'s own
// "pointer-events source of truth" block records for the same trap.
describe('pointer-events — the chain a click actually has to survive', () => {
  const cssPath = resolve(dirname(fileURLToPath(import.meta.url)), 'PlayerCardOverlay.css')
  const css = readFileSync(cssPath, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
  const rootRule = css.match(/\.player-card-overlay\s*\{([^}]*)\}/)?.[1] ?? ''

  it('the overlay re-enables pointer-events on itself — without this nothing in it is clickable', () => {
    expect(rootRule).toMatch(/pointer-events:\s*auto/)
  })

  it('and the ancestor it is re-enabling against really is pointer-events: none', () => {
    const indexCss = readFileSync(
      resolve(dirname(fileURLToPath(import.meta.url)), '../../index.css'),
      'utf8',
    ).replace(/\/\*[\s\S]*?\*\//g, '')
    const hudOverlay = indexCss.match(/\.hud-overlay\s*\{([^}]*)\}/)?.[1] ?? ''
    expect(hudOverlay).toMatch(/pointer-events:\s*none/)
  })

  // The drift alarm. Any NEW interactive surface mounted under `.hud-overlay` has the same hole
  // available to it, and the same invisible-to-jsdom failure mode. This sweep is deliberately over
  // the surfaces this iteration added rather than over all of `hud/**`: a blanket rule would need a
  // list of what counts as interactive, and a wrong list is worse than none.
  it('every surface iteration 16 mounted under .hud-overlay re-enables pointer-events', () => {
    const HERE = dirname(fileURLToPath(import.meta.url))
    const CASES: { file: string; selector: string }[] = [
      { file: 'PlayerCardOverlay.css', selector: '.player-card-overlay' },
      { file: 'PlayerCard.css', selector: '.player-card--local' },
      { file: '../OrientationGate.css', selector: '.orientation-gate' },
    ]
    for (const { file, selector } of CASES) {
      const text = readFileSync(resolve(HERE, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
      const escaped = selector.replace(/[.-]/g, '\\$&')
      const rule = text.match(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`))?.[1] ?? ''
      expect(rule, `${selector} (${file}) never re-enables pointer-events`).toMatch(/pointer-events:\s*auto/)
    }
  })

  // The rail is the deliberate exception, and it is the OPPOSITE case: its box is a layout track
  // spanning the whole left column, so it must stay `none` and let its cards opt back in — otherwise
  // the gaps between cards swallow map input, which was its own separate bug report.
  it('the rail is the deliberate exception: none on the track, auto on the cards', () => {
    const railCss = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), 'LeftRail.css'), 'utf8').replace(
      /\/\*[\s\S]*?\*\//g,
      '',
    )
    expect(railCss.match(/\.hud-left-rail\s*\{([^}]*)\}/)?.[1] ?? '').toMatch(/pointer-events:\s*none/)
    expect(railCss.match(/\.hud-left-rail\s*>\s*\*\s*\{([^}]*)\}/)?.[1] ?? '').toMatch(/pointer-events:\s*auto/)
  })
})
