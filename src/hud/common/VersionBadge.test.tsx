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
