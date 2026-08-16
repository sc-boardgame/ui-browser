// @vitest-environment jsdom
/**
 * Render test for `<VersionBadge>`. `__UI_VERSION__` is replaced with a literal by
 * `vite.config.ts`'s `define` for BOTH the app build and this test file (Vitest shares that same
 * config, per `vite.config.ts`'s own top-of-file comment) — so the value visible here is exactly
 * the value `resolveUiVersion` produced for this run, letting the test assert against it directly
 * instead of re-deriving or mocking it. The interesting branching logic (the fallback chain
 * itself) is covered separately in `scripts/uiVersion.test.ts`; this file only checks that the
 * component actually renders the injected constant into the DOM.
 *
 * Uses `react-dom/client` + `react`'s own `act` directly (no testing-library — not a repo
 * dependency), per `vite.config.ts`'s test-config comment and `ConfirmModal.test.tsx`'s
 * precedent.
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { VersionBadge } from './VersionBadge'

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  act(() => {
    root = createRoot(container)
    root.render(<VersionBadge />)
  })
})

afterEach(() => {
  act(() => {
    root.unmount()
  })
  container.remove()
})

describe('<VersionBadge>', () => {
  it('renders the build-time __UI_VERSION__ constant as its text content', () => {
    const badge = document.querySelector('.hud-version-badge')
    expect(badge).not.toBeNull()
    expect(badge?.textContent).toBe(__UI_VERSION__)
  })

  it('is purely informational: no click handler, marked aria-hidden (pointer-events:none lives in VersionBadge.css)', () => {
    const badge = document.querySelector('.hud-version-badge') as HTMLDivElement | null
    expect(badge?.getAttribute('aria-hidden')).toBe('true')
    expect(badge?.onclick).toBeNull()
  })
})

// [Iteration 16 follow-up] Maintainer: "move the version number indicator into the menu (bottom of
// the menu)". The badge's own markup is unchanged; what moved is where it is mounted, and that is
// only observable across files — hence a source assertion rather than a render one.
describe('where the badge is mounted', () => {
  const src = (rel: string) =>
    readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), rel), 'utf8')

  it('renders inside the top-bar menu popover, as its LAST child', () => {
    const topBar = src('../top/TopBar.tsx')
    expect(topBar).toContain('<VersionBadge />')
    const popoverIdx = topBar.indexOf('hud-topbar__menu-popover"')
    const badgeIdx = topBar.indexOf('<VersionBadge />')
    expect(popoverIdx).toBeGreaterThan(-1)
    expect(badgeIdx).toBeGreaterThan(popoverIdx)
    // last: nothing else follows it inside the popover
    expect(topBar.slice(badgeIdx).indexOf('menu-popover-item')).toBe(-1)
  })

  it('no longer renders as a top-level HudOverlay sibling — that corner is the first player card now', () => {
    expect(src('../HudOverlay.tsx')).not.toContain('<VersionBadge />')
  })

  it('is NOT a menuitem — it is a readout, and would otherwise be an unactionable keyboard stop', () => {
    const topBar = src('../top/TopBar.tsx')
    const badgeIdx = topBar.indexOf('<VersionBadge />')
    expect(topBar.slice(badgeIdx - 200, badgeIdx)).not.toContain('role="menuitem"')
  })
})
