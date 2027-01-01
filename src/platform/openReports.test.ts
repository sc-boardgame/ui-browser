// @vitest-environment jsdom
/** `openReports`: a phone says that the game is open on it, and nothing else does. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { REPORT_MS, installOpenReports } from './openReports'

const ENDPOINT = 'https://fcm.googleapis.com/fcm/send/abc'

function setVisibility(state: 'visible' | 'hidden'): void {
  Object.defineProperty(document, 'visibilityState', { value: state, configurable: true })
  document.dispatchEvent(new Event('visibilitychange'))
}

let fetched: ReturnType<typeof vi.fn>

function device({ phone = true, subscribed = true } = {}): void {
  vi.stubGlobal('matchMedia', () => ({ matches: phone }))
  const pushManager = { getSubscription: async () => (subscribed ? { endpoint: ENDPOINT } : null) }
  Object.defineProperty(navigator, 'serviceWorker', {
    value: { getRegistration: async () => ({ pushManager }) },
    configurable: true,
  })
}

beforeEach(() => {
  vi.useFakeTimers()
  fetched = vi.fn(async () => new Response('{}'))
  vi.stubGlobal('fetch', fetched)
  Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('the report that the game is open', () => {
  it('is made at once, twice a minute, and when the phone is put away, but not after', async () => {
    device()
    installOpenReports()
    await vi.advanceTimersByTimeAsync(0)
    expect(fetched).toHaveBeenCalledTimes(1)
    const [url, init] = fetched.mock.calls[0]! as [string, RequestInit]
    expect(url).toMatch(/\/api\/notifications\/device\/open$/)
    expect(init).toMatchObject({ method: 'PUT', keepalive: true })
    expect(JSON.parse(String(init.body))).toEqual({ endpoint: ENDPOINT })

    await vi.advanceTimersByTimeAsync(2 * REPORT_MS)
    expect(fetched).toHaveBeenCalledTimes(3)
    setVisibility('hidden')
    await vi.advanceTimersByTimeAsync(10 * REPORT_MS)
    expect(fetched).toHaveBeenCalledTimes(4)
  })

  it.each([
    ['on a computer', { phone: false }],
    ['without notifications', { subscribed: false }],
  ])('is not made %s', async (_where, kind) => {
    device(kind)
    installOpenReports()
    await vi.advanceTimersByTimeAsync(REPORT_MS)
    expect(fetched).not.toHaveBeenCalled()
  })
})
