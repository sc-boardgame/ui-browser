// The server holds the GitHub PAT (Personal Access Token) for the bug-report feature — Contract 2
// is explicit that the browser must NEVER see, send, or store it. `bugReport.test.ts` already pins
// this at the request level (no Authorization header, no token-shaped substring in the POST body);
// this file pins it at the SOURCE level too, so a future edit that starts threading a credential
// through `BugReportClientContext`, an added header, or a stray `localStorage`/`sessionStorage`
// read in the bug-report code path fails a test immediately rather than shipping quietly (the same
// spirit as `importBoundary.test.ts`, applied to a narrower, security-specific concern).
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const DIR = dirname(fileURLToPath(import.meta.url))

const BUG_REPORT_SOURCES = ['bugReport.ts', 'BugReportPanel.tsx']

// Matches a plausible credential-shaped identifier: token, secret, apiKey/api_key, PAT, bearer,
// authorization/Authorization. Word-boundary-ish so it doesn't false-positive on unrelated
// words. Deliberately case-insensitive.
const CREDENTIAL_PATTERN = /\b(token|secret|api[_-]?key|pat|bearer|authorization)\b/i

describe('bug-report client never handles a credential', () => {
  it.each(BUG_REPORT_SOURCES)('%s never mentions a token/secret/PAT/bearer/Authorization identifier', (file) => {
    const text = readFileSync(join(DIR, file), 'utf8')
    // Strip comments/doc-blocks first: this file's own module-doc header intentionally SAYS the
    // words "token"/"PAT"/"Authorization" while explaining why none of them appear in the actual
    // code — that's the point being tested, so only the executable source should be scanned.
    const withoutComments = text
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/.*$/gm, '')
    const matches = [...withoutComments.matchAll(new RegExp(CREDENTIAL_PATTERN, 'gi'))].map((m) => m[0])
    expect(matches, `${file} contains credential-shaped identifier(s): ${matches.join(', ')}`).toEqual([])
  })

  it('BugReportPanel never reads localStorage/sessionStorage directly (no path to leak a stored seat token into a report)', () => {
    const text = readFileSync(join(DIR, 'BugReportPanel.tsx'), 'utf8')
    expect(text).not.toMatch(/localStorage|sessionStorage/)
  })

  it('bugReport.ts sends no request header at all except Content-Type on the POST', async () => {
    const { submitBugReport, buildBugReportBody } = await import('./bugReport')
    const seenHeaders: Record<string, string>[] = []
    const fetchImpl = (async (_input: Parameters<typeof fetch>[0], init?: RequestInit) => {
      const headers: Record<string, string> = {}
      const h = init?.headers
      if (h && !(h instanceof Headers) && !Array.isArray(h)) Object.assign(headers, h)
      seenHeaders.push(headers)
      return new Response(JSON.stringify({ url: 'https://github.com/a/b/issues/1', number: 1 }), {
        status: 201,
        headers: { 'content-type': 'application/json' },
      })
    }) as typeof fetch
    const body = buildBugReportBody(
      'x',
      { userAgent: 'ua', seat: null, screen: 'log' },
      [],
    )
    await submitBugReport('http://localhost:7070', body, fetchImpl)
    expect(seenHeaders).toHaveLength(1)
    expect(Object.keys(seenHeaders[0]!)).toEqual(['Content-Type'])
  })
})
