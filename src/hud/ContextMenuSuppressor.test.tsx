// @vitest-environment jsdom
/**
 * ContextMenuSuppressor.test.tsx — the listener half of the long-press/right-click policy.
 *
 * `platform/contextMenuPolicy.test.ts` owns the DECISION (which targets are suppressed). This file
 * owns the three things only a mounted component can be wrong about: that a `contextmenu` reaching
 * the document is actually cancelled, that the carve-outs survive the trip through a real event
 * dispatch, and that the listener is added once and removed on unmount.
 *
 * Uses `react-dom/client` + React's own `act` directly, mirroring `live/hud/CommandsArea.test.tsx`
 * (no testing-library — not a repo dependency).
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ContextMenuSuppressor } from './ContextMenuSuppressor'

let host: HTMLDivElement
let root: Root

/** Mount the suppressor plus an `#app-root` fixture whose innards the tests dispatch on. */
function mountWith(appRootHtml: string): void {
  document.body.innerHTML = `<div id="app-root">${appRootHtml}</div><div id="outside">beside</div>`
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  act(() => {
    root.render(<ContextMenuSuppressor />)
  })
}

/** Dispatch a real, cancelable `contextmenu` on `selector` and report whether it was cancelled. */
function contextMenuOn(selector: string): boolean {
  const el = document.querySelector(selector)
  if (!el) throw new Error(`fixture has no ${selector}`)
  const e = new MouseEvent('contextmenu', { bubbles: true, cancelable: true })
  el.dispatchEvent(e)
  return e.defaultPrevented
}

afterEach(() => {
  act(() => root.unmount())
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})

describe('<ContextMenuSuppressor/> cancels the menu the Android long press raises', () => {
  beforeEach(() => {
    mountWith(
      '<div class="hud-card" id="card">card</div><div class="console-panel"><pre id="log">line</pre></div><input id="field" />',
    )
  })

  it('a long press / right-click on HUD chrome is cancelled', () => {
    expect(contextMenuOn('#card')).toBe(true)
  })

  it('the console panel keeps its menu — the copy workflow is intact', () => {
    expect(contextMenuOn('#log')).toBe(false)
  })

  it('an editable field keeps its menu', () => {
    expect(contextMenuOn('#field')).toBe(false)
  })

  it('anything mounted beside the app keeps its menu', () => {
    expect(contextMenuOn('#outside')).toBe(false)
  })
})

describe('<ContextMenuSuppressor/> installs exactly one listener and cleans it up', () => {
  it('adds one document contextmenu listener on mount and removes it on unmount', () => {
    const add = vi.spyOn(document, 'addEventListener')
    const remove = vi.spyOn(document, 'removeEventListener')

    mountWith('<div id="card">card</div>')
    const added = add.mock.calls.filter(([type]) => type === 'contextmenu')
    expect(added).toHaveLength(1)

    act(() => root.unmount())
    expect(remove.mock.calls.filter(([type]) => type === 'contextmenu')).toHaveLength(1)

    // The suppressor is gone: the same event now runs to completion.
    expect(contextMenuOn('#card')).toBe(false)

    // afterEach unmounts again — harmless, but give it a live root to unmount.
    root = createRoot(document.createElement('div'))
  })

  it('renders nothing at all', () => {
    mountWith('')
    expect(host.innerHTML).toBe('')
  })
})
