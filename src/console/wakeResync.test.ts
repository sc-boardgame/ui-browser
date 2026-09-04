// @vitest-environment jsdom
/**
 * `wakeResync` — the wake signals that force a session resync, and the one they deliberately
 * ignore.
 *
 * The defect these exist for is a silently dead SSE feed (see the module header): nothing in this
 * client polls, so a stream that stops delivering freezes the board, the order-reveal join and the
 * legal set together, until a manual page reload. `sc-console`'s idle watchdog catches that on a
 * timeout; this catches it on the event the browser already tells us about, which is the one that
 * matters to a player picking their phone back up.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { WAKE_RESYNC_MIN_HIDDEN_MS, installWakeResync, shouldResyncAfterHidden } from './wakeResync'

/** jsdom's `visibilityState` is read-only; this is the standard override for driving it. */
function setVisibility(state: 'visible' | 'hidden'): void {
  Object.defineProperty(document, 'visibilityState', { value: state, configurable: true })
  document.dispatchEvent(new Event('visibilitychange'))
}

let resync: ReturnType<typeof vi.fn<() => void>>
let dispose: () => void
let clock: number

beforeEach(() => {
  clock = 1_000_000
  resync = vi.fn()
  dispose = installWakeResync(() => resync(), { now: () => clock })
  setVisibility('visible')
  resync.mockClear()
})

afterEach(() => {
  dispose()
  setVisibility('visible')
})

describe('shouldResyncAfterHidden — the blink filter, as a pure rule', () => {
  it('a hide long enough to be a real sleep resyncs', () => {
    expect(shouldResyncAfterHidden(WAKE_RESYNC_MIN_HIDDEN_MS)).toBe(true)
    expect(shouldResyncAfterHidden(WAKE_RESYNC_MIN_HIDDEN_MS + 60_000)).toBe(true)
  })

  it('a blink — a notification shade, a call banner — does not', () => {
    expect(shouldResyncAfterHidden(0)).toBe(false)
    expect(shouldResyncAfterHidden(WAKE_RESYNC_MIN_HIDDEN_MS - 1)).toBe(false)
  })

  it('never having seen the document go hidden counts as a wake', () => {
    // A missed resync is worse than a spare one — the spare costs one request and no events.
    expect(shouldResyncAfterHidden(undefined)).toBe(true)
  })
})

describe('the wake signals', () => {
  it('coming back after a real sleep resyncs', () => {
    setVisibility('hidden')
    clock += WAKE_RESYNC_MIN_HIDDEN_MS
    setVisibility('visible')
    expect(resync).toHaveBeenCalledTimes(1)
  })

  it('a blink does not — this is the churn guard, not decoration', () => {
    setVisibility('hidden')
    clock += 200
    setVisibility('visible')
    expect(resync).not.toHaveBeenCalled()
  })

  it('going hidden never resyncs on its own', () => {
    setVisibility('hidden')
    expect(resync).not.toHaveBeenCalled()
  })

  it('the hidden clock restarts each time, so two blinks never add up to a wake', () => {
    for (let i = 0; i < 2; i++) {
      setVisibility('hidden')
      clock += 2000
      setVisibility('visible')
    }
    expect(resync).not.toHaveBeenCalled()
  })

  it('`online` resyncs unconditionally — the connection that spanned the outage is dead', () => {
    window.dispatchEvent(new Event('online'))
    expect(resync).toHaveBeenCalledTimes(1)
  })

  it('a bfcache restore resyncs; an ordinary load does not', () => {
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }))
    expect(resync).toHaveBeenCalledTimes(1)
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: false }))
    expect(resync).toHaveBeenCalledTimes(1)
  })
})

describe('teardown', () => {
  it('the disposer removes every listener — no wake fires after it', () => {
    dispose()
    setVisibility('hidden')
    clock += 60_000
    setVisibility('visible')
    window.dispatchEvent(new Event('online'))
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }))
    expect(resync).not.toHaveBeenCalled()
  })
})
