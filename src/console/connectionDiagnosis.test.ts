// Unit tests for the actionable connection diagnosis (connectionDiagnosis.ts). Each branch —
// cross-origin absolute, blank same-origin, absolute-but-same-origin, and non-network passthrough —
// must yield the right message, robustly in Node (no `location`).

import { afterEach, describe, expect, it } from 'vitest'
import { AuthError, ServerUnreachableError } from 'sc-console/core'
import { diagnoseConnectionError, isConnectionError } from './connectionDiagnosis'

function stubLocation(origin: string | undefined): () => void {
  const g = globalThis as { location?: unknown }
  const had = 'location' in g
  const prev = g.location
  if (origin === undefined) delete g.location
  else g.location = { origin }
  return () => {
    if (had) g.location = prev
    else delete g.location
  }
}

afterEach(() => {
  // Safety net: tests that stub location restore it themselves, but ensure a clean slate.
  const g = globalThis as { location?: unknown }
  if (
    g.location &&
    typeof (g.location as { origin?: unknown }).origin === 'string' &&
    String((g.location as { origin: string }).origin).startsWith('http://stub')
  ) {
    delete g.location
  }
})

describe('isConnectionError', () => {
  it('recognizes core ServerUnreachableError', () => {
    expect(isConnectionError(new ServerUnreachableError('http://x'))).toBe(true)
  })
  it('recognizes the browser CORS/network TypeError "Failed to fetch"', () => {
    expect(isConnectionError(new TypeError('Failed to fetch'))).toBe(true)
  })
  it('recognizes Node/undici "fetch failed"', () => {
    expect(isConnectionError(new TypeError('fetch failed'))).toBe(true)
  })
  it('does NOT treat an HTTP status / auth error as a connection error', () => {
    expect(isConnectionError(new AuthError())).toBe(false)
    expect(isConnectionError(new Error('unexpected HTTP 404'))).toBe(false)
  })
})

describe('diagnoseConnectionError', () => {
  it('cross-origin absolute baseUrl → names the game origin and points at its CORS allow-list', () => {
    const msg = diagnoseConnectionError(
      'http://localhost:7070',
      new ServerUnreachableError('http://localhost:7070'),
    )
    expect(msg).toMatch(/cross-origin/i)
    expect(msg).toMatch(/CORS/i)
    expect(msg).toContain('SCBG_CORS_ALLOWED_ORIGINS')
    expect(msg).toContain('http://localhost:7070')
    // NOT the useless core message.
    expect(msg).not.toMatch(/is the server running\?/)
    // And NOT the pre-handoff advice: cross-origin is the primary architecture now, so telling a
    // player to blank the base URL points them at an origin that serves no /api at all.
    expect(msg).not.toMatch(/blank/i)
  })

  it('names THIS page’s origin as the one the game has to allow, when there is a location', () => {
    const restore = stubLocation('https://ui-browser.apps.example.com')
    try {
      const msg = diagnoseConnectionError(
        'https://game-af6f0fee.apps.example.com',
        new TypeError('Failed to fetch'),
      )
      expect(msg).toContain('https://ui-browser.apps.example.com')
      expect(msg).toContain('https://game-af6f0fee.apps.example.com')
    } finally {
      restore()
    }
  })

  it('a raw CORS TypeError with an absolute baseUrl is diagnosed as cross-origin too', () => {
    const msg = diagnoseConnectionError('https://api.example.com', new TypeError('Failed to fetch'))
    expect(msg).toMatch(/cross-origin/i)
    expect(msg).toContain('https://api.example.com')
  })

  it('blank baseUrl → explains same-origin /api unreachable (proxy missing / restart dev)', () => {
    const msg = diagnoseConnectionError('', new ServerUnreachableError(''))
    expect(msg).toMatch(/same-origin/i)
    expect(msg).toMatch(/proxy/i)
    expect(msg).toMatch(/npm run dev/)
    expect(msg).not.toMatch(/cross-origin/i)
  })

  it('absolute baseUrl equal to this page origin is treated as same-origin (not CORS)', () => {
    const restore = stubLocation('http://stub-host:5188')
    try {
      const msg = diagnoseConnectionError(
        'http://stub-host:5188',
        new ServerUnreachableError('http://stub-host:5188'),
      )
      expect(msg).toMatch(/same-origin/i)
      expect(msg).not.toMatch(/cross-origin/i)
    } finally {
      restore()
    }
  })

  it('non-network error passes through with its own message (no connection diagnosis)', () => {
    const msg = diagnoseConnectionError('', new AuthError('token rejected'))
    expect(msg).toBe('token rejected')
    expect(msg).not.toMatch(/same-origin/i)
    expect(msg).not.toMatch(/cross-origin/i)
  })
})
