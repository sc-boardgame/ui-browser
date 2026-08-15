// @vitest-environment jsdom
/**
 * `useHoverCapable.test.tsx` — Iteration 14, M9 (docs
 * `.../iteration14/05-prominent-display-and-touch.md` §4.4, `06-milestones.md` M9 done-when #4,
 * hazard H6).
 *
 * Four claims, in the order they matter:
 *
 *  1. **Absent `matchMedia` ⇒ `true`.** This is done-when #4 in full: jsdom implements no
 *     media-feature matching, so every existing component test runs with the capability gate OPEN
 *     and none of them changes behaviour just because this hook now exists.
 *  2. It reports `matches` when `matchMedia` IS there, in both directions.
 *  3. It subscribes to the `MediaQueryList`'s `change` event and re-renders on it — a laptop docked
 *     to a mouse changes its answer at runtime — and unsubscribes on unmount.
 *  4. It asks for `(hover: hover)` and nothing else. Not a width, not a device (H6): the exported
 *     `HOVER_CAPABLE_MEDIA_QUERY` is asserted to be exactly that string, and the query the hook
 *     actually passes to `matchMedia` is captured and compared to it.
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HOVER_CAPABLE_MEDIA_QUERY, useHoverCapable } from './useHoverCapable'

let container: HTMLDivElement
let root: Root
let observed: boolean | null

function Probe() {
  observed = useHoverCapable()
  return null
}

function render(): void {
  act(() => {
    root = createRoot(container)
    root.render(<Probe />)
  })
}

/** A stubbed `MediaQueryList` that records its listeners, so the test can flip the answer the way
 *  a real browser does (dispatching `change`) rather than by re-rendering. */
interface StubMql {
  queries: string[]
  listeners: Set<(e: MediaQueryListEvent) => void>
  removed: number
  flip(matches: boolean): void
}

function stubMatchMedia(initial: boolean): StubMql {
  const stub: StubMql = {
    queries: [],
    listeners: new Set(),
    removed: 0,
    flip(matches: boolean) {
      act(() => {
        for (const listener of [...stub.listeners]) {
          listener({ matches } as MediaQueryListEvent)
        }
      })
    },
  }
  vi.stubGlobal('matchMedia', (query: string) => {
    stub.queries.push(query)
    return {
      media: query,
      matches: initial,
      onchange: null,
      addEventListener: (_type: string, listener: (e: MediaQueryListEvent) => void) => {
        stub.listeners.add(listener)
      },
      removeEventListener: (_type: string, listener: (e: MediaQueryListEvent) => void) => {
        stub.listeners.delete(listener)
        stub.removed += 1
      },
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    } as unknown as MediaQueryList
  })
  return stub
}

beforeEach(() => {
  observed = null
  container = document.createElement('div')
  document.body.appendChild(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  vi.unstubAllGlobals()
})

describe('useHoverCapable — done-when #4: defaults to true when matchMedia is absent', () => {
  it('returns true with no matchMedia at all (bare jsdom / SSR)', () => {
    vi.stubGlobal('matchMedia', undefined)
    render()
    expect(observed).toBe(true)
  })

  it('does not throw when matchMedia is absent — the effect bails out too', () => {
    vi.stubGlobal('matchMedia', undefined)
    expect(() => render()).not.toThrow()
    expect(observed).toBe(true)
  })
})

describe('useHoverCapable — reports the media query, in both directions', () => {
  it('true when (hover: hover) matches', () => {
    stubMatchMedia(true)
    render()
    expect(observed).toBe(true)
  })

  it('false when it does not — the touch case the whole gate exists for', () => {
    stubMatchMedia(false)
    render()
    expect(observed).toBe(false)
  })
})

describe('useHoverCapable — subscribed, not sampled once', () => {
  it('a `change` event flips the answer without a re-mount (a mouse gets plugged in)', () => {
    const mql = stubMatchMedia(false)
    render()
    expect(observed).toBe(false)
    expect(mql.listeners.size).toBe(1)

    mql.flip(true)
    expect(observed).toBe(true)

    mql.flip(false)
    expect(observed).toBe(false)
  })

  it('unmounting removes the change listener', () => {
    const mql = stubMatchMedia(true)
    render()
    expect(mql.listeners.size).toBe(1)
    act(() => root.unmount())
    expect(mql.listeners.size).toBe(0)
    expect(mql.removed).toBe(1)
    // afterEach unmounts again; React tolerates it and the assertions above already ran.
    root = createRoot(container)
  })
})

describe('useHoverCapable — hazard H6: a capability, never a viewport', () => {
  it('asks for exactly `(hover: hover)` and nothing width-shaped', () => {
    const mql = stubMatchMedia(true)
    render()
    expect(HOVER_CAPABLE_MEDIA_QUERY).toBe('(hover: hover)')
    expect(mql.queries.length).toBeGreaterThan(0)
    for (const query of mql.queries) {
      expect(query).toBe(HOVER_CAPABLE_MEDIA_QUERY)
      expect(query).not.toMatch(/width|height|px/)
    }
  })
})
