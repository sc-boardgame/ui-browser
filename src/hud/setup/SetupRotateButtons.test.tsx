// @vitest-environment jsdom
/**
 * <SetupRotateButtons> — Iteration 13, M14 (doc `.../iteration13/02-platform-foundations.md`
 * §5.3, closing Q2). This file pins the render-layer *done when* items that don't need the whole
 * `SetupStaging` drag machinery: the mount/gate rules (#4), the geometry tokens (#5), the
 * `onPointerDown`/stopPropagation/preventDefault contract (#6), and the left/right direction
 * agreement with the wheel (#3). The multi-touch load-bearing assertion (#7/#8) — a real
 * `SetupStaging` drag surviving a foreign pointer's press on one of these buttons — lives in
 * `SetupRotateButtons.pointerIsolation.test.tsx`, alongside `<SetupStaging>` for real.
 *
 * Uses `react-dom/client` + `react`'s own `act` directly (no testing-library), mirroring
 * `CommonPlayArea.test.tsx` / `EventCardTray.test.tsx`.
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { PlayerView as WirePlayerView } from 'sc-console/core'
import { useConsoleStore } from '../../console/consoleStore'
import { useLiveStore } from '../../live/liveStore'
import { PLANET_ID_MAPPING } from '../../live/projection/planetIdMap'
import type { ProjectionIndex } from '../../live/projection/projectView'
import { useSetupPlacementStore } from '../../state/setupPlacementStore'
import type { PlacementGhost } from '../../state/setupPlacementStore'
import { SetupRotateButtons } from './SetupRotateButtons'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

function idx(): ProjectionIndex {
  return {
    unitsByGroup: new Map(),
    uiRouteByRouteId: new Map(),
    routeIdByUiRoute: new Map(),
    planetIdMap: PLANET_ID_MAPPING,
    layout: {} as ProjectionIndex['layout'],
    resourceCardIdByUiId: new Map(),
    baseIdByUiBase: new Map(),
    transportIdByUiMarker: new Map(),
  }
}

function setupView(step: string): WirePlayerView {
  return {
    player: 'p1',
    state: {
      bases: [],
      players: [{ key: 'p1', value: { faction: 'RAYNOR' } }],
      flow: {
        stack: [
          {
            '@kind': 'SetupFrame',
            step,
            pendingBaseDecision: null,
            pendingZAxisRoutePlacement: [],
          },
        ],
      },
    },
  } as unknown as WirePlayerView
}

function ghost(key: string, commandIndex: number): PlacementGhost {
  return { key, grid: { x: 0, z: 0 }, quarterTurns: 0, rotationY: 0, commandIndex }
}

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  useLiveStore.getState().clear()
  useSetupPlacementStore.getState().endDrag()
  useConsoleStore.setState({ activeSeat: null, mapLive: false })
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  useLiveStore.getState().clear()
  useSetupPlacementStore.getState().endDrag()
})

function mount() {
  act(() => {
    root = createRoot(container)
    root.render(<SetupRotateButtons />)
  })
}

function liveOnPlanetStep(step = 'PLACE_PLANETS_ROUND_1') {
  useConsoleStore.setState({ activeSeat: 'p1', mapLive: true })
  useLiveStore.getState().setProjection(setupView(step), idx())
}

function el() {
  return container.querySelector('.setup-rotate-buttons')
}
function leftBtn() {
  return container.querySelector<HTMLButtonElement>('.setup-rotate-buttons__btn--left')
}
function rightBtn() {
  return container.querySelector<HTMLButtonElement>('.setup-rotate-buttons__btn--right')
}

describe('<SetupRotateButtons> — mount gate (done when #4)', () => {
  it('mounts nothing in mock mode (no active seat, mapLive false)', () => {
    mount()
    expect(el()).toBeNull()
  })

  it('mounts nothing in live mode outside a planet-placement step', () => {
    useConsoleStore.setState({ activeSeat: 'p1', mapLive: true })
    useLiveStore.getState().setProjection(setupView('PLACE_Z_AXIS_ROUTES'), idx())
    mount()
    expect(el()).toBeNull()
  })

  it('renders for the whole planet-placement step (both rounds), even with no drag in flight', () => {
    liveOnPlanetStep('PLACE_PLANETS_ROUND_1')
    mount()
    expect(el()).not.toBeNull()

    act(() => root.unmount())
    container.remove()
    container = document.createElement('div')
    document.body.appendChild(container)
    liveOnPlanetStep('PLACE_PLANETS_ROUND_2')
    mount()
    expect(el()).not.toBeNull()
  })

  it('renders disabled + aria-disabled (NOT unmounted) with no setupPlanet drag in flight', () => {
    liveOnPlanetStep()
    mount()
    expect(el()).not.toBeNull() // discoverable before a tile is picked up
    expect(leftBtn()!.disabled).toBe(true)
    expect(leftBtn()!.getAttribute('aria-disabled')).toBe('true')
    expect(rightBtn()!.disabled).toBe(true)
    expect(rightBtn()!.getAttribute('aria-disabled')).toBe('true')
  })

  it('enables both buttons while a setupPlanet drag is in flight', () => {
    liveOnPlanetStep()
    mount()
    act(() => {
      useSetupPlacementStore.getState().beginDrag({ kind: 'setupPlanet', id: 'halcyon' }, [], false)
    })
    expect(leftBtn()!.disabled).toBe(false)
    expect(rightBtn()!.disabled).toBe(false)
    expect(leftBtn()!.getAttribute('aria-disabled')).toBe('false')
  })

  it('stays disabled for a setupBase drag — only a planet drag enables the buttons', () => {
    liveOnPlanetStep()
    mount()
    act(() => {
      useSetupPlacementStore.getState().beginDrag({ kind: 'setupBase', id: 'base' }, [], false)
    })
    expect(leftBtn()!.disabled).toBe(true)
    expect(rightBtn()!.disabled).toBe(true)
  })
})

describe('<SetupRotateButtons> — direction agreement with the wheel (done when #3)', () => {
  it('the right button steps the SAME direction as deltaY > 0 (cycleSetupPlacement(1))', () => {
    liveOnPlanetStep()
    mount()
    const candidates = [ghost('a', 0), ghost('b', 1), ghost('c', 2)]
    act(() => {
      useSetupPlacementStore.getState().beginDrag({ kind: 'setupPlanet', id: 'halcyon' }, candidates, false)
      useSetupPlacementStore.getState().setHoveredIndex(0)
    })

    act(() => {
      rightBtn()!.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 1 }))
    })
    expect(useSetupPlacementStore.getState().hoveredIndex).toBe(1)
  })

  it('the left button steps the opposite (cycleSetupPlacement(-1))', () => {
    liveOnPlanetStep()
    mount()
    const candidates = [ghost('a', 0), ghost('b', 1), ghost('c', 2)]
    act(() => {
      useSetupPlacementStore.getState().beginDrag({ kind: 'setupPlanet', id: 'halcyon' }, candidates, false)
      useSetupPlacementStore.getState().setHoveredIndex(0)
    })

    act(() => {
      leftBtn()!.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 1 }))
    })
    expect(useSetupPlacementStore.getState().hoveredIndex).toBe(2) // wraps backward
  })
})

describe('<SetupRotateButtons> — onPointerDown contract (done when #6)', () => {
  it('acts on pointerdown, not click', () => {
    liveOnPlanetStep()
    mount()
    const candidates = [ghost('a', 0), ghost('b', 1)]
    act(() => {
      useSetupPlacementStore.getState().beginDrag({ kind: 'setupPlanet', id: 'halcyon' }, candidates, false)
      useSetupPlacementStore.getState().setHoveredIndex(0)
    })

    act(() => {
      rightBtn()!.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })
    expect(useSetupPlacementStore.getState().hoveredIndex).toBe(0) // untouched — click does nothing

    act(() => {
      rightBtn()!.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 1 }))
    })
    expect(useSetupPlacementStore.getState().hoveredIndex).toBe(1)
  })

  it('stops propagation and prevents default on pointerdown', () => {
    liveOnPlanetStep()
    mount()
    act(() => {
      useSetupPlacementStore.getState().beginDrag({ kind: 'setupPlanet', id: 'halcyon' }, [], false)
    })

    // Listener on an ANCESTOR of the React root (`container` itself is where React's own delegated
    // listener lives, so a same-element check would not distinguish `stopPropagation` from nothing
    // at all — `stopPropagation` only stops travel to elements FURTHER UP the tree).
    let bubbledToBody = false
    const onBodyDown = () => {
      bubbledToBody = true
    }
    document.body.addEventListener('pointerdown', onBodyDown)
    const ev = new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 1 })
    act(() => {
      rightBtn()!.dispatchEvent(ev)
    })
    document.body.removeEventListener('pointerdown', onBodyDown)
    expect(bubbledToBody).toBe(false)
    expect(ev.defaultPrevented).toBe(true)
  })
})

// A pure token assertion — jsdom resolves neither `var(--rail-w)` nor `calc()`, so this reads the
// shipped CSS text, exactly like `CommonPlayArea.railOffset.test.ts` (whose own comment forecasts
// this component as the later reuse of the same technique).
describe('SetupRotateButtons.css — clears the LeftRail and the BottomBar (done when #5)', () => {
  const __dirname = dirname(fileURLToPath(import.meta.url))
  const css = readFileSync(resolve(__dirname, 'SetupRotateButtons.css'), 'utf8')

  function ruleBody(selector: string): string {
    const needle = `${selector} {`
    const start = css.indexOf(needle)
    if (start === -1) throw new Error(`no rule found for ${JSON.stringify(selector)}`)
    const bodyStart = start + needle.length
    const bodyEnd = css.indexOf('}', bodyStart)
    return css.slice(bodyStart, bodyEnd)
  }

  it('.setup-rotate-buttons anchors left past the rail and bottom past the bar', () => {
    const body = ruleBody('.setup-rotate-buttons')
    expect(body).toMatch(/left:\s*calc\(var\(--rail-w\)\s*\+\s*var\(--space-2\)\)/)
    expect(body).toMatch(/bottom:\s*var\(--hud-safe-bottom\)/)
    expect(body).toMatch(/z-index:\s*var\(--z-hud-pop\)/)
    expect(body).toMatch(/position:\s*fixed/)
  })

  it('each button carries touch-action: none (constraint 2)', () => {
    const body = ruleBody('.setup-rotate-buttons__btn')
    expect(body).toMatch(/touch-action:\s*none/)
  })

  // ── touch targets (maintainer, live device): *"on mobile, during planet placement, make the
  //    planet rotate buttons (for during drag) a bit bigger."* ──────────────────────────────────
  //
  // The base rule sizes the button at `36px * var(--ui-scale)`, and `--ui-scale` floors at `0.5`:
  // **18x18 px on a phone**, on the one control that exists to be pressed while a second finger is
  // already dragging. jsdom resolves no media query and no `calc()`, so these are CSS-text
  // assertions — the same instrument, and the same caveat, as `touchAction.test.ts`'s own tables.

  /** The body of a rule nested inside the touch-primary media block. */
  function touchRuleBody(selector: string): string {
    const at = css.indexOf('@media (pointer: coarse) and (hover: none)')
    if (at === -1) throw new Error('no touch-primary media block in SetupRotateButtons.css')
    const block = css.slice(at)
    const needle = `${selector} {`
    const start = block.indexOf(needle)
    if (start === -1) throw new Error(`no ${JSON.stringify(selector)} rule inside the media block`)
    const bodyStart = start + needle.length
    return block.slice(bodyStart, block.indexOf('}', bodyStart))
  }

  it('the desktop size is unchanged — the base rule still scales 36px by --ui-scale', () => {
    const body = ruleBody('.setup-rotate-buttons__btn')
    expect(body).toMatch(/width:\s*calc\(36px \* var\(--ui-scale\)\)/)
    expect(body).toMatch(/height:\s*calc\(36px \* var\(--ui-scale\)\)/)
  })

  it('a touch-primary device gets a real touch target — at least 48px on both axes', () => {
    const body = touchRuleBody('.setup-rotate-buttons__btn')
    const px = (prop: string) => Number(new RegExp(`${prop}:\\s*(\\d+)px`).exec(body)?.[1] ?? NaN)
    expect(px('width')).toBeGreaterThanOrEqual(48)
    expect(px('height')).toBeGreaterThanOrEqual(48)
  })

  it('the touch size does NOT multiply by --ui-scale — a fingertip is not a layout proportion', () => {
    // This is the actual bug being fixed, not a style preference: scaling the target down on the
    // very devices that need it larger is what produced an 18px button. Pinned so a future "make
    // everything consistent" pass cannot quietly reintroduce it.
    const body = touchRuleBody('.setup-rotate-buttons__btn')
    expect(body).not.toMatch(/--ui-scale/)
  })

  it('is gated on the app\'s established touch-primary probe, not a device branch', () => {
    // `(pointer: coarse) and (hover: none)` is `platform/mobilePwa.ts`'s TOUCH_PRIMARY_MEDIA_QUERY.
    // A touchscreen laptop reports `hover: hover` and correctly keeps the desktop size.
    expect(css).toMatch(/@media \(pointer: coarse\) and \(hover: none\)/)
  })
})
