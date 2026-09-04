// @vitest-environment jsdom
/**
 * mapContextRecovery.test.tsx — the map canvas never stays dead.
 *
 * jsdom has no WebGL, so no test anywhere can make a context be lost. What it CAN do is dispatch
 * the events a browser dispatches — `webglcontextlost` and `webglcontextrestored` are ordinary DOM
 * events on the canvas element — and that is exactly what the hook listens to. So these tests drive
 * the real hook with the real event names on a real element, and assert the policy's three
 * outcomes: the budget is told, a browser restore is honoured cheaply, and a restore that never
 * comes is answered with a remount.
 *
 * The decision itself (`shouldRemountMapCanvas`) is pure and tested first, without React at all.
 *
 * Uses `react-dom/client` + React's own `act` directly, mirroring `live/hud/CommandsArea.test.tsx`
 * (no testing-library — not a repo dependency).
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  MAP_CONTEXT_RESTORE_GRACE_MS,
  MAX_MAP_REMOUNTS,
  shouldRemountMapCanvas,
  useMapContextRecovery,
} from './mapContextRecovery'
import { useTileContextBudget } from '../state/webglContextBudget'
import type { MapContextRecovery } from './mapContextRecovery'

describe('shouldRemountMapCanvas — the decision, without React', () => {
  it('does nothing when the browser restored the context itself — the cheap, common case', () => {
    expect(shouldRemountMapCanvas({ restored: true, remountsSoFar: 0 })).toBe(false)
  })

  it('remounts when the restore never came', () => {
    expect(shouldRemountMapCanvas({ restored: false, remountsSoFar: 0 })).toBe(true)
  })

  it('stops at MAX_MAP_REMOUNTS rather than thrashing the GPU in a loop', () => {
    // A remount re-uploads every model and texture on the board. Past the cap the map waits for a
    // restore that a freed context will eventually allow, which is a degraded map — not a device
    // being hammered.
    expect(shouldRemountMapCanvas({ restored: false, remountsSoFar: MAX_MAP_REMOUNTS - 1 })).toBe(
      true,
    )
    expect(shouldRemountMapCanvas({ restored: false, remountsSoFar: MAX_MAP_REMOUNTS })).toBe(false)
    expect(shouldRemountMapCanvas({ restored: false, remountsSoFar: MAX_MAP_REMOUNTS + 9 })).toBe(
      false,
    )
  })

  it('a restore always wins, even with remounts left', () => {
    expect(shouldRemountMapCanvas({ restored: true, remountsSoFar: 0 })).toBe(false)
  })
})

// ── the hook, driven by the real events a browser dispatches ────────────────────────────────────

let host: HTMLDivElement
let root: Root
let canvas: HTMLCanvasElement
let latest: MapContextRecovery

/** A component standing in for `MapViewport`: it holds the hook and attaches it to a canvas the
 *  test owns, the same way `<Canvas onCreated>` hands over the element R3F created. */
function Harness() {
  const recovery = useMapContextRecovery()
  latest = recovery
  // Re-attaching on every render is what `onCreated` effectively does across a remount; the hook
  // must replace its binding rather than stack a second one, which the "one listener" test checks.
  if (recovery.canvasKey >= 0) recovery.attach(canvas)
  return null
}

function loseContext() {
  act(() => {
    canvas.dispatchEvent(new Event('webglcontextlost', { bubbles: false, cancelable: true }))
  })
}

function restoreContext() {
  act(() => {
    canvas.dispatchEvent(new Event('webglcontextrestored'))
  })
}

beforeEach(() => {
  vi.useFakeTimers()
  useTileContextBudget.getState().resetForTest()
  canvas = document.createElement('canvas')
  document.body.appendChild(canvas)
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  act(() => {
    root.render(<Harness />)
  })
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  canvas.remove()
  useTileContextBudget.getState().resetForTest()
  vi.useRealTimers()
})

describe('a lost context tells the budget straight away', () => {
  it('reports the loss, so the tile budget backs off before anything else happens', () => {
    // This is the "learn the ceiling from the device" half: the loss is the only authoritative
    // signal about how many contexts this machine can really hold.
    const before = useTileContextBudget.getState().budget
    loseContext()
    expect(useTileContextBudget.getState().losses).toBe(1)
    expect(useTileContextBudget.getState().budget).toBeLessThan(before)
  })

  it('marks the map as lost while it is down', () => {
    expect(latest.lost).toBe(false)
    loseContext()
    expect(latest.lost).toBe(true)
  })
})

describe("the browser's own restore is honoured — no remount, no re-upload", () => {
  it('clears the lost flag and never bumps the key', () => {
    const keyBefore = latest.canvasKey
    loseContext()
    restoreContext()
    act(() => vi.advanceTimersByTime(MAP_CONTEXT_RESTORE_GRACE_MS * 3))

    expect(latest.lost).toBe(false)
    expect(latest.canvasKey).toBe(keyBefore)
  })

  it('a restore that arrives late — but inside the grace period — still prevents the remount', () => {
    const keyBefore = latest.canvasKey
    loseContext()
    act(() => vi.advanceTimersByTime(MAP_CONTEXT_RESTORE_GRACE_MS - 1))
    restoreContext()
    act(() => vi.advanceTimersByTime(MAP_CONTEXT_RESTORE_GRACE_MS))

    expect(latest.canvasKey).toBe(keyBefore)
  })
})

describe('a restore that never comes is answered with a remount', () => {
  it('bumps the canvas key once the grace period elapses', () => {
    // The reported symptom: with an overlay holding a dozen tile contexts, there is no room for the
    // map's context to come back, so the board stays blank until something else frees one. The
    // remount takes a fresh context instead of waiting — and a fresh context is the LAST one the
    // browser would evict, not the first.
    const keyBefore = latest.canvasKey
    loseContext()
    expect(latest.canvasKey).toBe(keyBefore)

    act(() => vi.advanceTimersByTime(MAP_CONTEXT_RESTORE_GRACE_MS))
    expect(latest.canvasKey).toBe(keyBefore + 1)
    expect(latest.lost).toBe(false)
  })

  it('stops after MAX_MAP_REMOUNTS, however many further losses arrive', () => {
    const keyBefore = latest.canvasKey
    for (let i = 0; i < MAX_MAP_REMOUNTS + 4; i++) {
      loseContext()
      act(() => vi.advanceTimersByTime(MAP_CONTEXT_RESTORE_GRACE_MS))
    }
    expect(latest.canvasKey).toBe(keyBefore + MAX_MAP_REMOUNTS)
  })

  it('each loss still tightens the tile budget, even past the remount cap', () => {
    // The two halves are independent on purpose: once remounting can no longer help, backing the
    // tile budget off is the only lever left, and it is the one that actually frees a context.
    for (let i = 0; i < MAX_MAP_REMOUNTS + 2; i++) {
      loseContext()
      act(() => vi.advanceTimersByTime(MAP_CONTEXT_RESTORE_GRACE_MS))
    }
    expect(useTileContextBudget.getState().losses).toBe(MAX_MAP_REMOUNTS + 2)
  })
})

describe('listener bookkeeping', () => {
  it('a second attach on the same element replaces the binding rather than stacking one', () => {
    // `onCreated` fires again after every remount. If bindings stacked, one loss would report N
    // losses and back the budget off N times.
    act(() => latest.attach(canvas))
    act(() => latest.attach(canvas))
    loseContext()
    expect(useTileContextBudget.getState().losses).toBe(1)
  })

  it('unmounting removes the listeners — a later event does nothing', () => {
    act(() => root.unmount())
    loseContext()
    expect(useTileContextBudget.getState().losses).toBe(0)

    // afterEach unmounts again; give it a live root.
    root = createRoot(document.createElement('div'))
  })

  it('a pending grace timer is cancelled on unmount', () => {
    loseContext()
    const keyAtUnmount = latest.canvasKey
    act(() => root.unmount())
    act(() => vi.advanceTimersByTime(MAP_CONTEXT_RESTORE_GRACE_MS * 2))
    expect(latest.canvasKey).toBe(keyAtUnmount)

    root = createRoot(document.createElement('div'))
  })
})
