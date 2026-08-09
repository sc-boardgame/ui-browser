// @vitest-environment jsdom
/**
 * uiScale.test — Iteration 13, M1. Covers doc 05 §3.1's exact assertion list for `computeUiScale`,
 * plus the two things that assertion list is a stand-in for on the DOM side:
 *
 *  - the pinned duplicate in `index.html`'s synchronous inline `<head>` script (doc 03 §2.2's "the
 *    plan's one deliberate constant duplication") — read the actual file text and evaluate it, per
 *    the task's instruction, rather than trusting a second hand-transcription of the formula;
 *  - the `dvh`-vs-`vh` discipline hazard H6 names (doc 02 §1.2) — a grep test over the exact files
 *    M1 owns a line of, plus the tokens that must stay `vh`.
 *
 * `<UiScale/>`'s debounce (doc 03 §2.2, hazard H7 — "done when" #5: at most one `:root` write per
 * ~100ms during a continuous resize) is pinned here too, against a real jsdom-mounted instance and
 * fake timers, since jsdom can dispatch `resize` even though it implements no real layout.
 */
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { UI_SCALE_MIN, computeUiScale, scaledPx, useUiScaleStore } from './uiScale'
import { UI_SCALE_DEBOUNCE_MS, UiScale } from '../hud/UiScale'

const STATE_DIR = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = resolve(STATE_DIR, '..', '..') // .../ui-browser

describe('computeUiScale — doc 05 §3.1', () => {
  it('is 1 at the desktop reference viewport', () => {
    expect(computeUiScale(1280, 720)).toBe(1)
  })

  it('stays capped at 1 above the reference viewport, never > 1', () => {
    expect(computeUiScale(1920, 1080)).toBe(1)
    expect(computeUiScale(3840, 2160)).toBe(1)
  })

  it('floors a portrait phone at UI_SCALE_MIN', () => {
    expect(computeUiScale(393, 852)).toBe(UI_SCALE_MIN)
  })

  it('uses the height term for a landscape phone, ~0.546', () => {
    expect(computeUiScale(852, 393)).toBeCloseTo(0.546, 3)
  })

  it('is monotone non-decreasing in width, holding height fixed', () => {
    expect(computeUiScale(400, 900)).toBeLessThanOrEqual(computeUiScale(800, 900))
    expect(computeUiScale(800, 900)).toBeLessThanOrEqual(computeUiScale(1280, 900))
    expect(computeUiScale(1280, 900)).toBeLessThanOrEqual(computeUiScale(2000, 900))
  })

  it('is monotone non-decreasing in height, holding width fixed', () => {
    expect(computeUiScale(900, 400)).toBeLessThanOrEqual(computeUiScale(900, 800))
    expect(computeUiScale(900, 800)).toBeLessThanOrEqual(computeUiScale(900, 1280))
    expect(computeUiScale(900, 1280)).toBeLessThanOrEqual(computeUiScale(900, 2000))
  })

  it('never returns less than UI_SCALE_MIN, even at a tiny viewport', () => {
    expect(computeUiScale(100, 100)).toBe(UI_SCALE_MIN)
  })
})

describe('scaledPx', () => {
  it('is the identity at 1x', () => {
    expect(scaledPx(72, 1)).toBe(72)
  })

  it('rounds to the nearest px', () => {
    expect(scaledPx(72, 0.5)).toBe(36)
    expect(scaledPx(9, 0.546)).toBe(5) // 4.914 -> 5
  })
})

describe('index.html — the inline <head> script is pinned against computeUiScale', () => {
  const html = readFileSync(resolve(REPO_ROOT, 'index.html'), 'utf8')

  it('sets a real, non-empty value before any module script', () => {
    const scriptIdx = html.indexOf('<script>')
    const moduleIdx = html.indexOf('<script type="module"')
    expect(scriptIdx).toBeGreaterThan(-1)
    expect(moduleIdx).toBeGreaterThan(-1)
    expect(scriptIdx).toBeLessThan(moduleIdx)
  })

  it('the viewport meta sets viewport-fit=cover, maximum-scale=1.0 and user-scalable=no (doc 02 §1.1)', () => {
    const meta = html.slice(html.indexOf('<meta name="viewport"'), html.indexOf('/>', html.indexOf('<meta name="viewport"')))
    expect(meta).toContain('width=device-width')
    expect(meta).toContain('initial-scale=1.0')
    expect(meta).toContain('maximum-scale=1.0')
    expect(meta).toContain('user-scalable=no')
    expect(meta).toContain('viewport-fit=cover')
  })

  it("the inline script's --ui-scale expression agrees with computeUiScale at every reference viewport", () => {
    const start = html.indexOf('<script>')
    const end = html.indexOf('</script>', start)
    expect(start).toBeGreaterThan(-1)
    expect(end).toBeGreaterThan(start)
    const scriptBody = html.slice(start + '<script>'.length, end)

    const viewports: Array<[number, number]> = [
      [1280, 720],
      [1920, 1080],
      [393, 852],
      [852, 393],
      [820, 1180],
      [100, 100],
    ]

    for (const [w, h] of viewports) {
      const properties: Record<string, string> = {}
      const fakeWindow = { innerWidth: w, innerHeight: h }
      const fakeDocument = {
        documentElement: {
          style: {
            setProperty: (name: string, value: string) => {
              properties[name] = value
            },
          },
        },
      }
      // eslint-disable-next-line no-new-func -- deliberately evaluating index.html's own text,
      // not a hand-transcribed copy, so the two can never silently drift apart.
      const run = new Function('window', 'document', scriptBody)
      run(fakeWindow, fakeDocument)

      expect(Number(properties['--ui-scale'])).toBeCloseTo(computeUiScale(w, h), 10)
    }
  })
})

describe('vh/dvh discipline — hazard H6, doc 02 §1.2', () => {
  it('index.css: #app-root fills to the true bottom edge via dvh (with a vh fallback line first)', () => {
    const css = readFileSync(resolve(REPO_ROOT, 'src/index.css'), 'utf8')
    const block = css.slice(css.indexOf('#app-root {'))
    expect(block).toMatch(/height:\s*100vh;/)
    expect(block).toMatch(/height:\s*100dvh;/)
  })

  it('index.css: --ui-scale is declared statically as 1 on :root', () => {
    const css = readFileSync(resolve(REPO_ROOT, 'src/index.css'), 'utf8')
    expect(css).toMatch(/--ui-scale:\s*1;/)
  })

  it('index.css: --bottom-h / --topbar-h keep their proportional term in vh, never dvh', () => {
    const css = readFileSync(resolve(REPO_ROOT, 'src/index.css'), 'utf8')
    const bottomH = css.match(/--bottom-h:\s*clamp\([^;]+\);/)?.[0] ?? ''
    const topbarH = css.match(/--topbar-h:\s*clamp\([^;]+\);/)?.[0] ?? ''
    expect(bottomH).toMatch(/16\.5vh/)
    expect(topbarH).toMatch(/6vh/)
    expect(bottomH).not.toMatch(/dvh/)
    expect(topbarH).not.toMatch(/dvh/)
  })

  it('LeftRail.css fills to the true bottom edge via dvh, with no bare 100vh left', () => {
    const css = readFileSync(resolve(REPO_ROOT, 'src/hud/left/LeftRail.css'), 'utf8')
    expect(css).toMatch(/100dvh/)
    expect(css).not.toMatch(/\b100vh\b/)
  })

  it('ConsolePanel.css measures no viewport height at all any more — and certainly no bare 100vh', () => {
    // > **CORRECTION (console button moved to the menu).** This used to assert `100dvh` was
    // > PRESENT here, which was true of the screen-edge `.console-toggle` — the only rule in the
    // > file that measured the viewport, to centre itself in the gutter between the two bars. That
    // > tab is gone (`ConsolePanel.css`'s header says why), and with it the last viewport
    // > measurement in this file: the panel's own height is `--console-panel-h`, an index.css
    // > token, pinned by the rows above.
    // >
    // > The half that was actually load-bearing is kept and is now the whole test: **no bare
    // > `100vh`**. A `dvh` requirement on a file that legitimately measures nothing would be a
    // > test asserting the presence of a workaround rather than the absence of a defect.
    const css = readFileSync(resolve(REPO_ROOT, 'src/console/ConsolePanel.css'), 'utf8')
    expect(css).not.toMatch(/\b100vh\b/)
    expect(css).not.toMatch(/\b100dvh\b/)
  })

  it('combatLayout.ts: COMBAT_PLACEMENT.height is dvh; the four band heights stay vh', () => {
    const ts = readFileSync(resolve(REPO_ROOT, 'src/hud/combat/combatLayout.ts'), 'utf8')
    expect(ts).toMatch(/height:\s*'100dvh'/)
    expect(ts).not.toMatch(/height:\s*'100vh'/)
    // The four proportion/band constants must not have been touched into dvh alongside it.
    expect(ts).toMatch(/COMBAT_HEADER_H = 'clamp\(44px, 7vh, 64px\)'/)
    expect(ts).toMatch(/COMBAT_STAGING_H = '21vh'/)
    expect(ts).toMatch(/COMBAT_MODULES_H = '10vh'/)
    expect(ts).toMatch(/COMBAT_HANDS_H = '15vh'/)
  })
})

describe('--hud-safe-* propagation — hazard H10, doc 02 §1.3', () => {
  // A previous pass omitted the `--safe-*` term from both tokens: `--hud-safe-bottom`/
  // `--hud-safe-top` cleared the bar height but not the notch/home-indicator inset, on every one
  // of their downstream consumers (BUILDING_PLACEMENT, RESOURCE_BUILD_PLACEMENT,
  // INVENTORY_PLACEMENT, --modal-h, CommandsArea, SetupStaging, EventCardStaging, EventCardTray,
  // CommonPlayArea) at once — invisible to every other test, since jsdom resolves `env()` to its
  // `0px` fallback either way. Pinned exactly, not just "contains dvh"-style, because the ORDER of
  // terms is part of the doc's own specified expression.
  const css = readFileSync(resolve(REPO_ROOT, 'src/index.css'), 'utf8')

  it('--hud-safe-bottom is bar height + the bottom safe-area inset + the breathing gap', () => {
    const decl = css.match(/--hud-safe-bottom:\s*calc\([^;]+\);/)?.[0] ?? ''
    expect(decl).toBe('--hud-safe-bottom: calc(var(--bottom-h) + var(--safe-bottom) + 8px);')
  })

  it('--hud-safe-top is bar height + the top safe-area inset + the breathing gap', () => {
    const decl = css.match(/--hud-safe-top:\s*calc\([^;]+\);/)?.[0] ?? ''
    expect(decl).toBe('--hud-safe-top: calc(var(--topbar-h) + var(--safe-top) + 8px);')
  })

  // The wider net doc 02 §1.3 asks for (04-milestones.md §5, H10): scoping the earlier check to
  // `#app-root` alone missed this. Any FUTURE `--hud-safe-*` token declared in `:root` that omits
  // its axis's `--safe-*` inset term fails here, whether or not anyone remembers to add a
  // dedicated pin for it by name.
  it('every --hud-safe-* token declared in :root carries a --safe-* inset term', () => {
    const rootBlock = css.slice(css.indexOf(':root {'), css.indexOf('\n}\n', css.indexOf(':root {')))
    const hudSafeDecls = rootBlock.match(/--hud-safe-[\w-]+:\s*calc\([^;]+\);/g) ?? []
    expect(hudSafeDecls.length).toBeGreaterThanOrEqual(2) // at least --hud-safe-top/--hud-safe-bottom
    for (const decl of hudSafeDecls) {
      expect(decl, `${decl} is missing its --safe-* inset term`).toMatch(
        /var\(--safe-(top|bottom|left|right)\)/,
      )
    }
  })
})

// Needed because this suite mutates the DOM (dispatches `resize`) AFTER the initial mount and
// expects the resulting effect-driven timer work to be flushed inside `act()`'s scope — same fix,
// same citation, as `live/liveReact.test.tsx`'s own header comment.
declare global {
  // eslint-disable-next-line no-var
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

describe('<UiScale/> — writes :root at most once per ~100ms during a continuous resize (hazard H7)', () => {
  let container: HTMLDivElement
  let root: Root
  let setPropertySpy: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    vi.useFakeTimers()
    useUiScaleStore.setState({ scale: 1 })
    Object.defineProperty(window, 'innerWidth', { value: 1280, writable: true, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: 720, writable: true, configurable: true })
    setPropertySpy = vi.spyOn(document.documentElement.style, 'setProperty')
    container = document.createElement('div')
    document.body.appendChild(container)
    act(() => {
      root = createRoot(container)
      root.render(createElement(UiScale))
    })
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    setPropertySpy.mockRestore()
    vi.useRealTimers()
  })

  function writesOfUiScale(): number {
    return setPropertySpy.mock.calls.filter(([name]: [string, string]) => name === '--ui-scale').length
  }

  it('writes once immediately on mount (the leading call)', () => {
    expect(writesOfUiScale()).toBe(1)
  })

  /** Lets the mount effect's own pending debounce timer clear, so each test starts from a clean
   *  "no burst in flight" baseline rather than accidentally piggy-backing on it. */
  function settleMountTimer(): void {
    act(() => {
      vi.advanceTimersByTime(UI_SCALE_DEBOUNCE_MS + 10)
    })
    setPropertySpy.mockClear()
  }

  it('a burst of resize events inside the debounce window produces exactly ONE more write total, not one per event', () => {
    settleMountTimer()
    for (let i = 0; i < 20; i++) {
      Object.defineProperty(window, 'innerWidth', { value: 1280 - i, writable: true, configurable: true })
      act(() => {
        window.dispatchEvent(new Event('resize'))
      })
    }
    // The burst's FIRST event applies immediately (the leading call); the remaining 19, all
    // inside the debounce window, must NOT each write — that would be the layout-thrash hazard
    // (H7) this debounce exists to prevent.
    expect(writesOfUiScale()).toBe(1)

    act(() => {
      vi.advanceTimersByTime(UI_SCALE_DEBOUNCE_MS + 10)
    })
    // Exactly one trailing write catches the final size of the burst, once it goes quiet.
    expect(writesOfUiScale()).toBe(2)
  })

  it('two bursts separated by more than the debounce window each get their own write, never more than once per ~100ms', () => {
    settleMountTimer()
    act(() => {
      window.dispatchEvent(new Event('resize'))
    })
    expect(writesOfUiScale()).toBe(1)

    act(() => {
      vi.advanceTimersByTime(UI_SCALE_DEBOUNCE_MS + 10)
    })
    act(() => {
      window.dispatchEvent(new Event('resize'))
    })
    expect(writesOfUiScale()).toBe(2)
  })
})
