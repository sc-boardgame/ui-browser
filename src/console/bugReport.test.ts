import { describe, expect, it } from 'vitest'
import { usePlayerNamesStore } from '../state/playerNames'
import type { FmtCtx, LoggedEvent, RedactedEvent } from 'sc-console/core'
import {
  BUG_REPORT_TEXT_MAX,
  applySubmitResult,
  buildBugReportBody,
  buildEventLogLines,
  fetchBugReportConfig,
  submitBugReport,
  type BugReportClientContext,
} from './bugReport'

const BASE = 'http://localhost:7070'

interface RecordedCall {
  url: string
  method: string
  headers: Record<string, string>
  body: string | undefined
}

/** A fake `fetch` that records every call and answers from a handler — same shape as
 *  `ui-console/src/core/transport/http.test.ts`'s `makeFetch`, reused here so this module's HTTP
 *  tests read the same way the rest of the codebase's transport tests do. Never touches the
 *  network. */
function makeFetch(handler: (call: RecordedCall) => Response): {
  fetchImpl: typeof fetch
  calls: RecordedCall[]
} {
  const calls: RecordedCall[] = []
  const fetchImpl = (async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    const headers: Record<string, string> = {}
    const h = init?.headers
    if (h) {
      if (h instanceof Headers) {
        h.forEach((v, k) => {
          headers[k] = v
        })
      } else if (Array.isArray(h)) {
        for (const [k, v] of h) headers[k] = v
      } else {
        Object.assign(headers, h as Record<string, string>)
      }
    }
    const call: RecordedCall = {
      url: String(input),
      method: init?.method ?? 'GET',
      headers,
      body: typeof init?.body === 'string' ? init.body : undefined,
    }
    calls.push(call)
    return handler(call)
  }) as typeof fetch
  return { fetchImpl, calls }
}

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

const CLIENT: BugReportClientContext = {
  userAgent: 'test-agent/1.0',
  seat: 'raynor',
  screen: 'overview:board',
}

describe('buildBugReportBody', () => {
  it('assembles exactly {text, client, eventLog} — the contracted POST body shape', () => {
    const body = buildBugReportBody('the map froze', CLIENT, ['00001 hello'])
    expect(body).toEqual({
      text: 'the map froze',
      client: CLIENT,
      eventLog: ['00001 hello'],
    })
  })
})

describe('buildEventLogLines', () => {
  it('renders seq + formatEvent(event, fmtCtx) per line — the same shape <EventFeed/> renders', () => {
    const eventTail: LoggedEvent[] = [
      {
        seq: 1,
        receivedAt: 0,
        event: { '@kind': 'TurnStarted', player: 'raynor' } as RedactedEvent,
      },
      {
        seq: 12,
        receivedAt: 0,
        event: { '@kind': 'TurnStarted', player: 'kerrigan' } as RedactedEvent,
      },
    ]
    const fmtCtx: FmtCtx = { viewer: 'raynor' }
    const lines = buildEventLogLines(eventTail, fmtCtx)
    expect(lines).toHaveLength(2)
    // Exact seq padding (padSeq pads to width 5, matching EventFeed's own rendering).
    expect(lines[0]).toMatch(/^ {4}1 /)
    expect(lines[1]).toMatch(/^ {3}12 /)
  })

  it('names seats, never people: reports are published', () => {
    usePlayerNamesStore.setState({ names: { player1: 'Ada', player2: 'Bo' } })
    const events = [
      { '@kind': 'WorkerDestroyed', player: 'player1' },
      { '@kind': 'PreemptiveActionDeclined', player: 'player2' },
    ] as RedactedEvent[]
    const lines = buildEventLogLines(
      events.map((event, seq) => ({ seq, receivedAt: 0, event })),
      { viewer: null },
    )
    expect(lines.join('\n')).toMatch(/player1[\s\S]*player2/)
    expect(lines.join('\n')).not.toMatch(/Ada|Bo\b/)
    usePlayerNamesStore.setState({ names: {} })
  })

  it('is empty for an empty tail', () => {
    expect(buildEventLogLines([], { viewer: null })).toEqual([])
  })
})

describe('BUG_REPORT_TEXT_MAX', () => {
  it('is a sane, positive cap', () => {
    expect(BUG_REPORT_TEXT_MAX).toBeGreaterThan(100)
  })
})

describe('fetchBugReportConfig', () => {
  it('reports enabled when the server answers {"enabled": true}', async () => {
    const { fetchImpl, calls } = makeFetch(() => jsonResponse(200, { enabled: true }))
    const result = await fetchBugReportConfig(BASE, fetchImpl)
    expect(result).toEqual({ status: 'enabled' })
    expect(calls[0]!.url).toBe(`${BASE}/api/bug-report/config`)
    expect(calls[0]!.method).toBe('GET')
  })

  it('reports disabled when the server answers {"enabled": false}', async () => {
    const { fetchImpl } = makeFetch(() => jsonResponse(200, { enabled: false }))
    expect(await fetchBugReportConfig(BASE, fetchImpl)).toEqual({ status: 'disabled' })
  })

  it('trims a trailing slash off baseUrl before appending the path (mirrors ServerClient)', async () => {
    const { fetchImpl, calls } = makeFetch(() => jsonResponse(200, { enabled: true }))
    await fetchBugReportConfig(`${BASE}/`, fetchImpl)
    expect(calls[0]!.url).toBe(`${BASE}/api/bug-report/config`)
  })

  it('fails closed (status "unknown", not "enabled") on a network error', async () => {
    const fetchImpl = (async () => {
      throw new TypeError('Failed to fetch')
    }) as typeof fetch
    const result = await fetchBugReportConfig(BASE, fetchImpl)
    expect(result.status).toBe('unknown')
  })

  it('fails closed on a non-2xx status', async () => {
    const { fetchImpl } = makeFetch(() => jsonResponse(500, { oops: true }))
    const result = await fetchBugReportConfig(BASE, fetchImpl)
    expect(result.status).toBe('unknown')
  })

  it('fails closed on an unparseable body', async () => {
    const fetchImpl = (async () =>
      new Response('not json', { status: 200 })) as unknown as typeof fetch
    const result = await fetchBugReportConfig(BASE, fetchImpl)
    expect(result.status).toBe('unknown')
  })
})

describe('submitBugReport', () => {
  const body = buildBugReportBody('it crashed', CLIENT, ['00001 hi'])

  it('POSTs JSON to /api/bug-report and returns the created issue url/number on 201', async () => {
    const { fetchImpl, calls } = makeFetch(() =>
      jsonResponse(201, { url: 'https://github.com/acme/game/issues/42', number: 42 }),
    )
    const result = await submitBugReport(BASE, body, fetchImpl)
    expect(result).toEqual({ ok: true, url: 'https://github.com/acme/game/issues/42', number: 42 })
    expect(calls).toHaveLength(1)
    expect(calls[0]!.url).toBe(`${BASE}/api/bug-report`)
    expect(calls[0]!.method).toBe('POST')
    expect(calls[0]!.headers['Content-Type']).toBe('application/json')
    expect(JSON.parse(calls[0]!.body!)).toEqual(body)
  })

  it('surfaces the server error message plainly on 400', async () => {
    const { fetchImpl } = makeFetch(() => jsonResponse(400, { error: 'text is required' }))
    const result = await submitBugReport(BASE, body, fetchImpl)
    expect(result).toEqual({ ok: false, error: 'text is required', unconfigured: false })
  })

  it('marks 503 as unconfigured — "not configured", not a generic crash', async () => {
    const { fetchImpl } = makeFetch(() =>
      jsonResponse(503, { error: 'bug reporting is not configured' }),
    )
    const result = await submitBugReport(BASE, body, fetchImpl)
    expect(result).toEqual({
      ok: false,
      error: 'bug reporting is not configured',
      unconfigured: true,
    })
  })

  it('surfaces a 502 (GitHub call failed) as a plain error, not unconfigured', async () => {
    const { fetchImpl } = makeFetch(() => jsonResponse(502, { error: 'GitHub returned 500' }))
    const result = await submitBugReport(BASE, body, fetchImpl)
    expect(result).toEqual({ ok: false, error: 'GitHub returned 500', unconfigured: false })
  })

  it('never throws on a network failure — resolves to a failure result instead', async () => {
    const fetchImpl = (async () => {
      throw new TypeError('Failed to fetch')
    }) as typeof fetch
    const result = await submitBugReport(BASE, body, fetchImpl)
    expect(result.ok).toBe(false)
  })

  it('treats an unexpected 201 body as a failure rather than fabricating a url', async () => {
    const { fetchImpl } = makeFetch(() => jsonResponse(201, { ok: true }))
    const result = await submitBugReport(BASE, body, fetchImpl)
    expect(result.ok).toBe(false)
  })

  it('never sends an Authorization header or any token-shaped field — the client holds no PAT', async () => {
    const { fetchImpl, calls } = makeFetch(() =>
      jsonResponse(201, { url: 'https://github.com/acme/game/issues/1', number: 1 }),
    )
    await submitBugReport(BASE, body, fetchImpl)
    const call = calls[0]!
    expect(call.headers.Authorization).toBeUndefined()
    expect(call.headers.authorization).toBeUndefined()
    const sentText = call.body!.toLowerCase()
    expect(sentText).not.toMatch(/token|secret|pat\b|bearer|api_key|apikey/)
  })
})

describe('applySubmitResult', () => {
  it('on success: clears the text and carries the created issue url/number', () => {
    const next = applySubmitResult('the map froze', {
      ok: true,
      url: 'https://github.com/acme/game/issues/7',
      number: 7,
    })
    expect(next).toEqual({
      text: '',
      phase: 'success',
      successUrl: 'https://github.com/acme/game/issues/7',
      successNumber: 7,
    })
  })

  it('on failure: PRESERVES the user-typed text verbatim (never lose it) and carries the error', () => {
    const typed = 'a long carefully-written bug report the user does not want to retype'
    const next = applySubmitResult(typed, { ok: false, error: 'server returned 502' })
    expect(next.text).toBe(typed)
    expect(next.phase).toBe('error')
    expect(next.errorMessage).toBe('server returned 502')
  })

  it('on a 503 failure: carries `unconfigured: true` through so the panel can say so plainly', () => {
    const next = applySubmitResult('x', {
      ok: false,
      error: 'bug reporting is not configured',
      unconfigured: true,
    })
    expect(next.unconfigured).toBe(true)
  })
})
