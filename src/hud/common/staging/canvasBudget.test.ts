// @vitest-environment jsdom
/**
 * canvasBudget — the M11 gate (`useCanvasMountGate`/`hasNoIntersectionObserver`). Two things this
 * file must prove, matching the module's own two contracts:
 *
 *  1. The degrade rule: with no `IntersectionObserver` in the runtime (jsdom's own ordinary state —
 *     verified by `hasNoIntersectionObserver`), the gate reports `mounted: true` immediately and
 *     stays there. This is the failure mode the plan names explicitly: "degrade to 'always
 *     mounted', never to 'never mounted'".
 *  2. The observed path, with a small fake `IntersectionObserver`: starts `mounted: false`, flips
 *     to `true` the moment the (fake) observer reports the element intersecting, and back to
 *     `false` when it reports the element leaving — the bidirectional behaviour that is what
 *     actually caps the live count as a long list scrolls (see the module header for why a
 *     one-way "mount once, never unmount" gate would not bound anything).
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { createElement } from 'react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { hasNoIntersectionObserver, useCanvasMountGate } from './canvasBudget'

/** A minimal stand-in for the real `IntersectionObserver` — just enough for the gate to attach to
 *  and for the test to drive its callback by hand. Not a faithful polyfill (no real geometry), and
 *  deliberately so: this file tests the GATE's reaction to observer callbacks, not the browser's
 *  own intersection math. */
class FakeIntersectionObserver {
  static instances: FakeIntersectionObserver[] = []
  callback: IntersectionObserverCallback
  observed: Element[] = []
  disconnected = false
  constructor(callback: IntersectionObserverCallback) {
    this.callback = callback
    FakeIntersectionObserver.instances.push(this)
  }
  observe(el: Element) {
    this.observed.push(el)
  }
  disconnect() {
    this.disconnected = true
  }
  unobserve() {}
  takeRecords(): IntersectionObserverEntry[] {
    return []
  }
  /** Test helper: drive the callback as the real browser would on a visibility change. */
  fire(isIntersecting: boolean) {
    this.callback(
      [{ isIntersecting } as IntersectionObserverEntry],
      this as unknown as IntersectionObserver,
    )
  }
}

let container: HTMLDivElement
let root: Root

/** Renders `useCanvasMountGate` inside a real component (hooks need one) and reports the latest
 *  `mounted` value + the gated ref's element via `onState`, called synchronously every render —
 *  the same "expose a hook's value through a callback prop" shape this repo's other hook tests
 *  (`useOpponentEventCardTargets.test.tsx`) already use, since there is no `renderHook` utility
 *  installed here. */
function GateProbe({ onState }: { onState: (mounted: boolean, el: HTMLDivElement | null) => void }) {
  const { ref, mounted } = useCanvasMountGate<HTMLDivElement>()
  onState(mounted, ref.current)
  return createElement('div', { ref })
}

function renderProbe(onState: (mounted: boolean, el: HTMLDivElement | null) => void) {
  act(() => {
    root.render(createElement(GateProbe, { onState }))
  })
}

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  FakeIntersectionObserver.instances = []
})

afterEach(() => {
  act(() => {
    root.unmount()
  })
  container.remove()
  // Always restore to the no-observer baseline every OTHER test in this repo relies on implicitly.
  // @ts-expect-error -- test-only global cleanup
  delete globalThis.IntersectionObserver
})

describe('hasNoIntersectionObserver', () => {
  it('is true in plain jsdom (no IntersectionObserver global)', () => {
    expect('IntersectionObserver' in globalThis).toBe(false)
    expect(hasNoIntersectionObserver()).toBe(true)
  })

  it('is false once a constructor is installed', () => {
    // @ts-expect-error -- test-only global install
    globalThis.IntersectionObserver = FakeIntersectionObserver
    expect(hasNoIntersectionObserver()).toBe(false)
  })
})

describe('useCanvasMountGate — degrade path (no IntersectionObserver)', () => {
  it('reports mounted: true immediately, and stays true', () => {
    expect('IntersectionObserver' in globalThis).toBe(false)
    let last = false
    renderProbe((mounted) => {
      last = mounted
    })
    expect(last).toBe(true)

    // A second render (e.g. a parent re-render) must not flip it — there is nothing to observe.
    renderProbe((mounted) => {
      last = mounted
    })
    expect(last).toBe(true)
  })
})

describe('useCanvasMountGate — observed path (a fake IntersectionObserver)', () => {
  beforeEach(() => {
    // @ts-expect-error -- test-only global install
    globalThis.IntersectionObserver = FakeIntersectionObserver
  })

  it('starts unmounted, then mounts once the observer reports intersecting', () => {
    let last = false
    renderProbe((mounted) => {
      last = mounted
    })
    // Before the observer's first callback fires, the tile has not been confirmed on screen.
    expect(last).toBe(false)
    expect(FakeIntersectionObserver.instances).toHaveLength(1)

    act(() => {
      FakeIntersectionObserver.instances[0]!.fire(true)
    })
    expect(last).toBe(true)
  })

  it('unmounts again once the observer reports the element left the window — the bidirectional half', () => {
    let last = false
    renderProbe((mounted) => {
      last = mounted
    })
    act(() => {
      FakeIntersectionObserver.instances[0]!.fire(true)
    })
    expect(last).toBe(true)

    act(() => {
      FakeIntersectionObserver.instances[0]!.fire(false)
    })
    expect(last).toBe(false)
  })

  it('observes the element the ref was attached to', () => {
    renderProbe(() => {})
    expect(FakeIntersectionObserver.instances).toHaveLength(1)
    // `onState` fires mid-render, before the DOM commit attaches the ref — so the real element is
    // read straight off the committed container instead, and compared to what the (fake) observer
    // was asked to watch.
    const committedEl = container.firstElementChild
    expect(committedEl).not.toBeNull()
    expect(FakeIntersectionObserver.instances[0]!.observed).toEqual([committedEl])
  })

  it('disconnects the observer on unmount', () => {
    renderProbe(() => {})
    const instance = FakeIntersectionObserver.instances[0]!
    expect(instance.disconnected).toBe(false)
    act(() => {
      root.unmount()
    })
    expect(instance.disconnected).toBe(true)
  })
})
