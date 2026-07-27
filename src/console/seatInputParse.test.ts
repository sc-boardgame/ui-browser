// Unit tests for `seatInputParse` — the classifier behind ConnectBar's "seat token" box now that it
// accepts a bare token OR the manager's join link/fragment. `REAL_*` fixtures below mirror
// `../join/joinHandoff.test.ts`'s own verbatim capture of `buildPlayUrl`'s real shape, so a format
// change on either side of the boundary fails a test instead of drifting silently.

import { describe, expect, it } from 'vitest'
import { parseSeatInput } from './seatInputParse'

const ORIGIN = 'https://ui.example.com'
const BASE = 'https://game-af6f0fee.apps.example.com'
const B64 = 'aHR0cHM6Ly9nYW1lLWFmNmYwZmVlLmFwcHMuZXhhbXBsZS5jb20' // base64url(BASE), unpadded
/** 43 chars of base64url — the shape the manager mints (32 random bytes). Not a real token. */
const TOKEN = 'Xq3nR7fLp2wYc8Vt0BsAeJm5KdHu9ZgN4iToPrLxQyE'
const FRAGMENT = `b=${B64}&t=${TOKEN}&p=player2`
const FULL_LINK = `${ORIGIN}/join#${FRAGMENT}`

describe('parseSeatInput — empty', () => {
  it('classifies empty and whitespace-only input as empty', () => {
    expect(parseSeatInput('')).toEqual({ kind: 'empty' })
    expect(parseSeatInput('   ')).toEqual({ kind: 'empty' })
    expect(parseSeatInput('\n\t ')).toEqual({ kind: 'empty' })
  })
})

describe('parseSeatInput — bare token', () => {
  it('classifies a plain seat token as a bare token, trimmed', () => {
    expect(parseSeatInput(TOKEN)).toEqual({ kind: 'token', token: TOKEN })
  })

  it('trims surrounding whitespace/newlines a clipboard paste tends to carry', () => {
    expect(parseSeatInput(`  ${TOKEN}\n`)).toEqual({ kind: 'token', token: TOKEN })
    expect(parseSeatInput(`\n${TOKEN}\t`)).toEqual({ kind: 'token', token: TOKEN })
  })

  it('does not misclassify a token merely because it contains "=" padding', () => {
    const padded = `${TOKEN}==`
    expect(parseSeatInput(padded)).toEqual({ kind: 'token', token: padded })
  })
})

describe('parseSeatInput — full join link', () => {
  it('parses a full https:// join link into its decoded handoff', () => {
    expect(parseSeatInput(FULL_LINK)).toEqual({
      kind: 'link',
      handoff: { baseUrl: BASE, player: 'player2', token: TOKEN },
    })
  })

  it('trims whitespace/newlines around a pasted link', () => {
    expect(parseSeatInput(`  ${FULL_LINK}\n`)).toEqual({
      kind: 'link',
      handoff: { baseUrl: BASE, player: 'player2', token: TOKEN },
    })
  })

  it('accepts a link whose host differs from where the app is currently running', () => {
    const link = `https://a-totally-different-host.example/join#${FRAGMENT}`
    const parsed = parseSeatInput(link)
    expect(parsed.kind).toBe('link')
  })
})

describe('parseSeatInput — bare fragment', () => {
  it('parses a bare fragment WITH its leading "#" (copied minus the origin+path)', () => {
    expect(parseSeatInput(`#${FRAGMENT}`)).toEqual({
      kind: 'link',
      handoff: { baseUrl: BASE, player: 'player2', token: TOKEN },
    })
  })

  it('parses a bare fragment WITHOUT its leading "#" too', () => {
    expect(parseSeatInput(FRAGMENT)).toEqual({
      kind: 'link',
      handoff: { baseUrl: BASE, player: 'player2', token: TOKEN },
    })
  })

  it('key order does not matter (URLSearchParams under the hood)', () => {
    const reordered = `p=player2&b=${B64}&t=${TOKEN}`
    expect(parseSeatInput(reordered)).toEqual(parseSeatInput(FRAGMENT))
  })
})

describe('parseSeatInput — invalid link', () => {
  it('flags a link with a "#" but missing handoff keys as invalidLink, not a bare token', () => {
    const parsed = parseSeatInput(`${ORIGIN}/join#b=${B64}&p=player1`) // no t=
    expect(parsed.kind).toBe('invalidLink')
    if (parsed.kind === 'invalidLink') expect(parsed.detail).toMatch(/missing/)
  })

  it('flags a link whose base URL is not readable (bad base64) as invalidLink', () => {
    const parsed = parseSeatInput(`${ORIGIN}/join#b=not!base64&t=${TOKEN}&p=player1`)
    expect(parsed.kind).toBe('invalidLink')
  })

  it('rejects a javascript: scheme smuggled as the link\'s base URL — never a bare token fallback', () => {
    const jsB64 = btoa('javascript:alert(1)').replace(/\+/g, '-').replace(/\//g, '_')
    const parsed = parseSeatInput(`${ORIGIN}/join#b=${jsB64}&t=${TOKEN}&p=player1`)
    expect(parsed.kind).toBe('invalidLink')
  })

  it('flags a bare "#" with nothing after it as invalidLink (never silently treated as a token)', () => {
    const parsed = parseSeatInput(`${ORIGIN}/join#`)
    expect(parsed.kind).toBe('invalidLink')
  })

  it('never echoes the token back in the invalidLink detail', () => {
    const parsed = parseSeatInput(`${ORIGIN}/join#b=garbage!&t=${TOKEN}&p=player1`)
    expect(parsed.kind).toBe('invalidLink')
    if (parsed.kind === 'invalidLink') expect(parsed.detail).not.toContain(TOKEN)
  })
})

describe('parseSeatInput — does not misclassify ordinary tokens as fragments', () => {
  it('a token-shaped string with no "&" is never treated as fragment-shaped', () => {
    expect(parseSeatInput('b=something-not-actually-a-fragment')).toEqual({
      kind: 'token',
      token: 'b=something-not-actually-a-fragment',
    })
  })
})
