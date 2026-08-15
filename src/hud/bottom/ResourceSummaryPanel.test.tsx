// @vitest-environment jsdom
/**
 * ResourceSummaryPanel.test.tsx — live-rendering defect fix (Iteration 14, item 3 follow-up).
 *
 * Reported: "There is no worker icon behind the worker pool numbers." Root cause:
 * `markers/special/worker.png` is a 6000x9000 RGBA scan whose actual artwork occupies only a
 * fraction of the canvas — a measured alpha-channel bounding-box scan of the shipped file found
 * the non-transparent pixels confined to x:[867,5133] / y:[2513,6633] (~71% of the canvas width,
 * ~46% of its height; ~22% of all pixels non-transparent). Rendered plain
 * (`<img>` + `object-fit: contain`) at the summary row's 22px "relatively small" target
 * (`--worker-icon-size-summary`), the actual visible pictogram shrank to roughly 10x10 CSS px —
 * imperceptible, i.e. "no icon". The existing 52-60px badges elsewhere use the same source and
 * are large enough that the same defect is far less pronounced there (out of this fix's scope —
 * see ResourceSummary.css's own comment on `.resource-summary__workers-icon`).
 *
 * The fix crops/zooms the CSS background-image to the measured content box instead of shrinking
 * the whole mostly-empty canvas — see `.resource-summary__workers-icon` in ResourceSummary.css.
 * `resourceLayout.test.ts`/`ResourceSummaryPanel.height.test.ts` (both pure/arithmetic) could not
 * have caught this: neither renders anything or inspects pixel content, which is exactly why this
 * file exists — a render test (element + inline style) plus a CSS-text assertion that the
 * cropping technique (background-size > 100%) is actually in place, not merely `object-fit:
 * contain` again.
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
import { useGameStore } from '../../state/gameStore'
import { useUiStore } from '../../state/uiStore'
import { useBuildStore } from '../build/buildStore'
import { usePlacementStore } from '../../state/placementStore'
import { useUiScaleStore } from '../../state/uiScale'
import { PopLayerProvider } from '../common/PopLayer'
import { ResourceSummaryPanel } from './ResourceSummaryPanel'

const HERE = dirname(fileURLToPath(import.meta.url)) // .../src/hud/bottom
const SRC_ROOT = resolve(HERE, '..', '..')

const WORKER_ICON_PATH = '/assets/markers/special/worker.png'

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  useGameStore.getState().seed(mockPlayerView, mockCatalog)
  useUiScaleStore.setState({ scale: 1 })
  useUiStore.getState().closeResourceModal()
  useBuildStore.setState({ open: false })
  usePlacementStore.setState({ drag: null })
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
  useUiStore.getState().closeResourceModal()
})

function render() {
  act(() => {
    root.render(
      <PopLayerProvider>
        <ResourceSummaryPanel />
      </PopLayerProvider>,
    )
  })
}

function css(): string {
  return readFileSync(resolve(HERE, 'ResourceSummary.css'), 'utf8')
}

function stripComments(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, '')
}

/** A selector's own rule body — anchored so `.foo` does not match as the tail of a compound
 *  descendant selector like `.bar .foo` (e.g. `.resource-summary__worker-half--unavailable
 *  .resource-summary__workers-icon` must not satisfy a lookup for the bare
 *  `.resource-summary__workers-icon` rule). Requires the selector to START its own rule — i.e.
 *  immediately preceded by the start of the text, a newline, `{`, `}` or `,` (optional
 *  whitespace in between). */
function ruleBody(text: string, selector: string): string {
  const escaped = selector.replace(/[.#[\]]/g, '\\$&')
  const re = new RegExp(`(?:^|[{},])[ \\t]*${escaped}(?![\\w-])[^{]*\\{([^}]*)\\}`, 'm')
  const match = stripComments(text).match(re)
  expect(match, `selector "${selector}" not found (as its own rule, not a compound-selector suffix)`).toBeTruthy()
  return match?.[1] ?? ''
}

describe('the worker icon actually renders visible content, not an imperceptible speck', () => {
  it('both worker halves render an icon element carrying a background-image that resolves to the worker asset', () => {
    render()
    const icons = container.querySelectorAll('.resource-summary__worker-half .resource-summary__workers-icon')
    expect(icons.length).toBe(2)
    for (const icon of Array.from(icons)) {
      const bg = (icon as HTMLElement).style.backgroundImage
      expect(bg, 'the icon element has no inline background-image at all').not.toBe('')
      expect(bg).toContain(WORKER_ICON_PATH)
    }
  })

  it('the unavailable half keeps its icon element (greying is a filter, not an absence)', () => {
    render()
    const unavailable = container.querySelector('.resource-summary__worker-half--unavailable')
    expect(unavailable).not.toBeNull()
    const icon = unavailable?.querySelector('.resource-summary__workers-icon')
    expect(icon).not.toBeNull()
    expect((icon as HTMLElement).style.backgroundImage).toContain(WORKER_ICON_PATH)
  })

  it('both counts still render from the seeded fixture (available: 3, unavailable: 2) — the fix did not touch the numbers', () => {
    render()
    const counts = Array.from(container.querySelectorAll('.resource-summary__workers-count')).map(
      (el) => el.textContent,
    )
    expect(counts).toEqual(['2', '3']) // unavailable half first (DOM order), then available
  })
})

describe('ResourceSummary.css — .resource-summary__workers-icon crops to the asset\'s measured content box', () => {
  it('sets a background-size that ZOOMS IN (both axes > 100%) rather than fitting the whole (mostly-empty) canvas', () => {
    const rule = ruleBody(css(), '.resource-summary__workers-icon')
    const match = rule.match(/background-size:\s*([\d.]+)%\s+([\d.]+)%/)
    expect(match, 'no background-size: X% Y% declaration found on .resource-summary__workers-icon').toBeTruthy()
    const [, x, y] = match ?? []
    expect(Number(x)).toBeGreaterThan(100)
    expect(Number(y)).toBeGreaterThan(100)
  })

  it('does not rely on object-fit (the technique that produced the imperceptible-icon defect) on this selector', () => {
    const rule = ruleBody(css(), '.resource-summary__workers-icon')
    expect(rule).not.toMatch(/object-fit/)
  })

  it('still sizes the icon box from --worker-icon-size-summary, unchanged', () => {
    const rule = ruleBody(css(), '.resource-summary__workers-icon')
    expect(rule).toMatch(/width:\s*var\(--worker-icon-size-summary\)/)
    expect(rule).toMatch(/height:\s*var\(--worker-icon-size-summary\)/)
  })

  it('the unavailable-half override still greys the icon (grayscale + dimmed opacity), unaffected by the fix', () => {
    const rule = ruleBody(css(), '.resource-summary__worker-half--unavailable .resource-summary__workers-icon')
    expect(rule).toMatch(/grayscale\(1\)/)
    expect(rule).toMatch(/opacity:\s*0\.55/)
  })
})

describe('regression guard — clicking a worker half still opens the resource modal (M3 done-when #6, untouched by this fix)', () => {
  it('clicking the unavailable half opens ResourceModal via the panel-level handler', () => {
    render()
    const half = container.querySelector('.resource-summary__worker-half--unavailable') as HTMLElement
    act(() => half.click())
    expect(useUiStore.getState().resourceModalOpen).toBe(true)
  })

  it('clicking the available half opens ResourceModal via the panel-level handler', () => {
    render()
    const halves = container.querySelectorAll('.resource-summary__worker-half')
    const available = halves[1] as HTMLElement
    act(() => available.click())
    expect(useUiStore.getState().resourceModalOpen).toBe(true)
  })
})

describe('SOURCE OF TRUTH — the icon path is still the shared WORKER_ICON constant', () => {
  it('ResourceSummaryPanel.tsx declares WORKER_ICON once and every worker <img>/background reference reads it by name, not a re-typed literal', () => {
    const tsx = readFileSync(resolve(SRC_ROOT, 'hud/bottom/ResourceSummaryPanel.tsx'), 'utf8')
    const literalOccurrences = tsx.match(new RegExp(WORKER_ICON_PATH.replace(/[/.]/g, '\\$&'), 'g')) ?? []
    // The path string itself appears exactly once — in the `const WORKER_ICON = '...'`
    // declaration. Every consumer (the crystal/gas badge, the two worker halves) refers to the
    // `WORKER_ICON` identifier, never a re-typed copy of the path — one source of truth, no
    // drift risk between the JS-level constant and what actually renders.
    expect(literalOccurrences.length).toBe(1)
    const constUsages = tsx.match(/\bWORKER_ICON\b/g) ?? []
    // 1 declaration + at least 3 reads (ResourceField's badge, unavailable half, available half).
    expect(constUsages.length).toBeGreaterThanOrEqual(4)
  })
})
