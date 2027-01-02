// Unit tests for the pure half of the manager -> ui-browser handoff. The fragment format under
// test is not invented here: it is what `manager/server/lib/handoff.ts`'s `buildPlayUrl` emits,
// and `REAL_FRAGMENT` below is a verbatim capture of a live claim against the cluster (with the
// token replaced by an equally-shaped random one), so a manager-side format change fails here.

import { describe, expect, it } from 'vitest'
import {
  mergeJoinHandoff,
  mergeJoinHandoffSet,
  parseJoinFragment,
  parseJoinFragmentSet,
} from './joinHandoff'
import type { ConsoleConnection } from '../console/connectionConfig'

const BASE = 'https://game-af6f0fee.apps.example.com'
const B64 = 'aHR0cHM6Ly9nYW1lLWFmNmYwZmVlLmFwcHMuZXhhbXBsZS5jb20' // base64url(BASE), unpadded
/** 43 chars of base64url — the shape the manager mints (32 random bytes). Not a real token. */
const TOKEN = 'Xq3nR7fLp2wYc8Vt0BsAeJm5KdHu9ZgN4iToPrLxQyE'
const REAL_FRAGMENT = `#b=${B64}&t=${TOKEN}&p=player1`

function ok(fragment: string) {
  const parsed = parseJoinFragment(fragment)
  if (!parsed.ok) throw new Error(`expected a valid handoff, got: ${parsed.detail}`)
  return parsed.handoff
}

describe('parseJoinFragment — the manager’s real format', () => {
  it('parses a verbatim live playUrl fragment', () => {
    expect(ok(REAL_FRAGMENT)).toEqual({ baseUrl: BASE, player: 'player1', token: TOKEN })
  })

  it('accepts the fragment with or without its leading "#"', () => {
    expect(ok(REAL_FRAGMENT.slice(1))).toEqual(ok(REAL_FRAGMENT))
  })

  it('accepts base64url that arrives padded (contracts §1.3 allows "=" in tokens and payloads)', () => {
    // base64('http://localhost:707') carries one '=' of padding; the manager emits base64url
    // unpadded, but a padded value must not be rejected on the way in.
    const padded = 'aHR0cDovL2xvY2FsaG9zdDo3MDc='
    expect(ok(`#b=${padded}&t=${TOKEN}&p=player2`).baseUrl).toBe('http://localhost:707')
  })

  it('strips a trailing slash so the persisted baseUrl matches what ServerClient uses', () => {
    const b = btoa('https://game-x.apps.example.com/').replace(/\+/g, '-').replace(/\//g, '_')
    expect(ok(`#b=${b}&t=${TOKEN}&p=player1`).baseUrl).toBe('https://game-x.apps.example.com')
  })

  it('key order is irrelevant (URLSearchParams, not positional parsing)', () => {
    expect(ok(`#p=player1&t=${TOKEN}&b=${B64}`)).toEqual(ok(REAL_FRAGMENT))
  })
})

describe('parseJoinFragment — rejections', () => {
  it('an empty fragment is "absent", not "malformed" — this is the reload-after-strip case', () => {
    for (const empty of ['', '#', '   ']) {
      const parsed = parseJoinFragment(empty)
      expect(parsed.ok).toBe(false)
      if (!parsed.ok) expect(parsed.reason).toBe('absent')
    }
  })

  it('a fragment with none of b/t/p is "absent" (e.g. a bare in-page anchor)', () => {
    const parsed = parseJoinFragment('#section-2')
    expect(parsed.ok).toBe(false)
    if (!parsed.ok) expect(parsed.reason).toBe('absent')
  })

  it.each([
    ['no token', `#b=${B64}&p=player1`],
    ['no base url', `#t=${TOKEN}&p=player1`],
    ['no player', `#b=${B64}&t=${TOKEN}`],
  ])('%s is malformed', (_label, fragment) => {
    const parsed = parseJoinFragment(fragment)
    expect(parsed.ok).toBe(false)
    if (!parsed.ok) expect(parsed.reason).toBe('malformed')
  })

  it('rejects a b that is not base64url, or does not decode to an absolute http(s) URL', () => {
    for (const b of ['not!base64', btoa('/api'), btoa('ftp://host'), btoa('javascript:alert(1)')]) {
      const url = b.replace(/\+/g, '-').replace(/\//g, '_')
      const parsed = parseJoinFragment(`#b=${url}&t=${TOKEN}&p=player1`)
      expect(parsed.ok, `b=${b}`).toBe(false)
    }
  })

  it('rejects a token that is empty, too short, or outside the base64url alphabet', () => {
    for (const t of ['', 'short', `${TOKEN.slice(0, 20)},${TOKEN.slice(21)}`, `${TOKEN} `]) {
      expect(parseJoinFragment(`#b=${B64}&t=${encodeURIComponent(t)}&p=player1`).ok).toBe(false)
    }
  })

  it('rejects a player id outside the engine PlayerId shape', () => {
    for (const p of ['', 'player 1', '../etc', 'p'.repeat(65)]) {
      expect(parseJoinFragment(`#b=${B64}&t=${TOKEN}&p=${encodeURIComponent(p)}`).ok).toBe(false)
    }
  })

  it('never echoes the token back in a rejection detail', () => {
    const parsed = parseJoinFragment(`#b=notbase64!&t=${TOKEN}&p=player1`)
    expect(parsed.ok).toBe(false)
    if (!parsed.ok) expect(parsed.detail).not.toContain(TOKEN)
  })
})

describe('mergeJoinHandoff', () => {
  const handoff = { baseUrl: BASE, player: 'player1', token: TOKEN }

  it('sets the baseUrl, adds the seat, and makes it active', () => {
    const merged = mergeJoinHandoff({ baseUrl: '', seats: [] }, handoff)
    expect(merged).toEqual({
      baseUrl: BASE,
      seats: [{ player: 'player1', token: TOKEN }],
      activeSeat: 'player1',
    })
  })

  it('drops seats (and the admin token) held for a DIFFERENT game — they cannot resolve there', () => {
    const before: ConsoleConnection = {
      baseUrl: 'https://game-old.apps.example.com',
      seats: [{ player: 'player1', token: 'old-token-aaaaaaaaaaaaaaaaaaaa' }],
      adminToken: 'admin-of-the-old-game',
      activeSeat: 'player1',
    }
    const merged = mergeJoinHandoff(before, handoff)
    expect(merged.seats).toEqual([{ player: 'player1', token: TOKEN }])
    expect(merged.adminToken).toBeUndefined()
  })

  it('keeps the OTHER seats of the same game — one browser holding two seats is hotseat', () => {
    const before: ConsoleConnection = {
      baseUrl: BASE,
      seats: [{ player: 'player2', token: 'a-second-seat-of-this-same-game' }],
      adminToken: 'admin-of-this-game',
      activeSeat: 'player2',
    }
    const merged = mergeJoinHandoff(before, handoff)
    expect(merged.seats).toEqual([
      { player: 'player2', token: 'a-second-seat-of-this-same-game' },
      { player: 'player1', token: TOKEN },
    ])
    expect(merged.activeSeat).toBe('player1')
    expect(merged.adminToken).toBe('admin-of-this-game') // same server, still valid
  })

  it('is idempotent — replaying the same handoff does not duplicate the seat', () => {
    const once = mergeJoinHandoff({ baseUrl: '', seats: [] }, handoff)
    expect(mergeJoinHandoff(once, handoff)).toEqual(once)
  })

  it('re-claiming a seat with a rotated token replaces the old one rather than stacking both', () => {
    const before = mergeJoinHandoff({ baseUrl: '', seats: [] }, handoff)
    const rotated = { ...handoff, token: TOKEN.replace(/^X/, 'Y') }
    expect(mergeJoinHandoff(before, rotated).seats).toEqual([
      { player: 'player1', token: rotated.token },
    ])
  })

  it('leaves UI preferences alone — a join must not re-open a panel the player closed', () => {
    const before: ConsoleConnection = {
      baseUrl: '',
      seats: [],
      open: false,
      mapLive: false,
    }
    const merged = mergeJoinHandoff(before, handoff)
    expect(merged.open).toBe(false)
    expect(merged.mapLive).toBe(false)
  })

  it('keeps "Follow turns" off for the same game only', () => {
    const before: ConsoleConnection = { baseUrl: BASE, seats: [], hotseat: false }
    expect(mergeJoinHandoff(before, handoff).hotseat).toBe(false)
    expect(
      mergeJoinHandoff({ ...before, baseUrl: 'https://another.example.com' }, handoff).hotseat,
    ).toBeUndefined()
  })
})

/**
 * The multi-seat handoff, which is what lets the manager hand a host holding three seats one link
 * instead of three tabs. Format: `t` and `p` repeat, paired by position, `b` stays singular.
 * `manager/server/lib/handoff.ts` emits it and `manager/test/flow.spec.ts` pins that end.
 */
describe('parseJoinFragmentSet — several seats in one link', () => {
  const TOKEN_2 = 'Bq3nR7fLp2wYc8Vt0BsAeJm5KdHu9ZgN4iToPrLxQyE'
  const TOKEN_3 = 'Cq3nR7fLp2wYc8Vt0BsAeJm5KdHu9ZgN4iToPrLxQyE'
  const THREE = `#b=${B64}&t=${TOKEN}&p=player1&t=${TOKEN_2}&p=player2&t=${TOKEN_3}&p=player3`

  function okSet(fragment: string) {
    const parsed = parseJoinFragmentSet(fragment)
    if (!parsed.ok) throw new Error(`expected a valid handoff, got: ${parsed.detail}`)
    return parsed.handoff
  }

  it('pairs the i-th token with the i-th player, in order', () => {
    expect(okSet(THREE)).toEqual({
      baseUrl: BASE,
      seats: [
        { player: 'player1', token: TOKEN },
        { player: 'player2', token: TOKEN_2 },
        { player: 'player3', token: TOKEN_3 },
      ],
    })
  })

  /**
   * A verbatim capture of a live two-seat handoff from a running manager (`GET
   * /api/sessions/:id/seat` with the owner holding seats 0 and 2), with only the two tokens
   * swapped for equally-shaped fixtures. Same role as `REAL_FRAGMENT` above: if the manager's
   * `buildPlayUrl` ever changes how it encodes several seats, this fails here rather than in
   * someone's browser.
   */
  it('parses a verbatim live TWO-seat playUrl fragment', () => {
    const live =
      '#b=aHR0cHM6Ly9nYW1lLWRmZDViNDkyLmFwcHMuZXhhbXBsZS5jb20' +
      `&t=${TOKEN}&p=player1&t=${TOKEN_2}&p=player3`

    expect(okSet(live)).toEqual({
      baseUrl: 'https://game-dfd5b492.apps.example.com',
      seats: [
        { player: 'player1', token: TOKEN },
        { player: 'player3', token: TOKEN_2 },
      ],
    })
  })

  it('reads a one-seat link as a one-seat set — the old format is the new format', () => {
    expect(okSet(REAL_FRAGMENT)).toEqual({
      baseUrl: BASE,
      seats: [{ player: 'player1', token: TOKEN }],
    })
  })

  it('rejects the whole handoff when the counts disagree, rather than mispairing', () => {
    // A lost `p` would otherwise attach seat two's token to seat three's name — silently wrong is
    // worse than refused.
    const parsed = parseJoinFragmentSet(`#b=${B64}&t=${TOKEN}&p=player1&t=${TOKEN_2}`)
    expect(parsed.ok).toBe(false)
    if (!parsed.ok) expect(parsed.reason).toBe('malformed')
  })

  it('rejects the whole handoff when ANY seat fails validation', () => {
    const parsed = parseJoinFragmentSet(`#b=${B64}&t=${TOKEN}&p=player1&t=nope!&p=player2`)
    expect(parsed.ok).toBe(false)
    if (!parsed.ok) expect(parsed.detail).not.toContain(TOKEN)
  })

  it('parseJoinFragment still answers with the FIRST seat, for the paste-one-seat box', () => {
    expect(parseJoinFragment(THREE)).toEqual({
      ok: true,
      handoff: { baseUrl: BASE, player: 'player1', token: TOKEN },
    })
  })
})

describe('mergeJoinHandoffSet — the hotseat merge', () => {
  const TOKEN_2 = 'Bq3nR7fLp2wYc8Vt0BsAeJm5KdHu9ZgN4iToPrLxQyE'
  const set = {
    baseUrl: BASE,
    seats: [
      { player: 'player1', token: TOKEN },
      { player: 'player2', token: TOKEN_2 },
    ],
  }

  it('adds every seat and makes the first one active', () => {
    const merged = mergeJoinHandoffSet({ baseUrl: '', seats: [] }, set)
    expect(merged.seats).toEqual(set.seats)
    expect(merged.activeSeat).toBe('player1')
  })

  it('is idempotent — replaying a multi-seat handoff does not duplicate any seat', () => {
    const once = mergeJoinHandoffSet({ baseUrl: '', seats: [] }, set)
    expect(mergeJoinHandoffSet(once, set)).toEqual(once)
  })

  it('keeps a seat of the same game that this handoff does not carry', () => {
    const before: ConsoleConnection = {
      baseUrl: BASE,
      seats: [{ player: 'player4', token: 'a-fourth-seat-of-this-same-game' }],
    }
    expect(mergeJoinHandoffSet(before, set).seats).toEqual([
      { player: 'player4', token: 'a-fourth-seat-of-this-same-game' },
      ...set.seats,
    ])
  })

  it('never mixes watching a game with playing it', () => {
    const watching = { baseUrl: BASE, seats: [{ player: 'spectator', token: TOKEN }] }
    const playing = mergeJoinHandoffSet(watching, set)
    expect(playing.seats).toEqual(set.seats)
    expect(mergeJoinHandoffSet(playing, watching).seats).toEqual(watching.seats)
  })

  it('drops seats of a DIFFERENT game — they cannot resolve against the new server', () => {
    const before: ConsoleConnection = {
      baseUrl: 'https://game-old.apps.example.com',
      seats: [{ player: 'player1', token: 'a-seat-of-the-previous-game' }],
      adminToken: 'admin-of-the-previous-game',
    }
    const merged = mergeJoinHandoffSet(before, set)
    expect(merged.seats).toEqual(set.seats)
    expect(merged.adminToken).toBeUndefined()
  })

  it("takes the names' address from the link, and drops the previous game's", () => {
    const namesUrl = 'https://hub.example.com/api/sessions/g/players'
    const joined = mergeJoinHandoffSet({ baseUrl: '', seats: [] }, { ...set, namesUrl })
    expect(joined.namesUrl).toBe(namesUrl)
    // The same game through an older link keeps it; another game does not.
    expect(mergeJoinHandoffSet(joined, set).namesUrl).toBe(namesUrl)
    expect(
      mergeJoinHandoffSet({ ...joined, baseUrl: 'https://other.example.com' }, set).namesUrl,
    ).toBeUndefined()
  })
})

describe("parseJoinFragmentSet — the address of the players' names", () => {
  const link = (n: string) => `#b=${btoa(BASE)}&t=${TOKEN}&p=player1&n=${n}`
  const namesUrlIn = (n: string) => {
    const parsed = parseJoinFragmentSet(link(n))
    return parsed.ok ? parsed.handoff.namesUrl : 'rejected'
  }

  it('is read when it is a web address, and never costs the seat otherwise', () => {
    const url = 'https://hub.example.com/api/sessions/g/players'
    expect(namesUrlIn(btoa(url).replace(/=+$/, ''))).toBe(url)
    expect(namesUrlIn('')).toBeUndefined()
    expect(namesUrlIn('%%%')).toBeUndefined()
    expect(namesUrlIn(btoa('javascript:alert(1)').replace(/=+$/, ''))).toBeUndefined()
  })
})
