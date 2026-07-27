// Unit tests for the ConnectBar commit/persistence fix (connectSubmit.ts) — the pure decision the
// "add seat" button executes. Verifies that a typed OR cleared/blank base URL reliably applies to
// the add-seat that follows, so a stale persisted baseUrl can't silently win (the reported footgun).

import { describe, expect, it } from 'vitest'
import { planSeatLinkSubmit, planSeatSubmit } from './connectSubmit'

describe('planSeatSubmit', () => {
  it('does nothing when the token is empty or whitespace', () => {
    expect(planSeatSubmit('', '', '')).toEqual({ submit: false, token: '' })
    expect(planSeatSubmit('', '', '   ')).toEqual({ submit: false, token: '' })
  })

  it('trims the token and submits when the URL field already matches the committed baseUrl', () => {
    const plan = planSeatSubmit('', '', '  tok  ')
    expect(plan.submit).toBe(true)
    expect(plan.token).toBe('tok')
    expect(plan.connectTo).toBeUndefined() // no re-commit needed
  })

  it('re-commits a TYPED absolute URL that differs from the committed baseUrl before adding the seat', () => {
    const plan = planSeatSubmit('http://localhost:7070', '', 'tok')
    expect(plan.submit).toBe(true)
    expect(plan.connectTo).toBe('http://localhost:7070')
    expect(plan.token).toBe('tok')
  })

  it('re-commits a CLEARED/blank field so it overrides a stale persisted absolute baseUrl', () => {
    // User previously connected to an absolute URL (committed), now cleared the field to opt back
    // into the same-origin proxy — the blank value must win for the seat they add.
    const plan = planSeatSubmit('', 'http://localhost:7070', 'tok')
    expect(plan.submit).toBe(true)
    expect(plan.connectTo).toBe('')
    expect(plan.token).toBe('tok')
  })
})

// planSeatLinkSubmit — the planner for a validated join-link/fragment handoff
// (seatInputParse.ts's `{ kind: 'link' }`). Covers the exact scenario the task exists for: a
// window that already holds seat 1 (so its committed baseUrl is the game's own origin), pasting
// seat 2's manager-revealed join link for the SAME game.
describe('planSeatLinkSubmit', () => {
  const BASE = 'https://game-af6f0fee.apps.example.com'

  it('adds the seat with no reconnect when the link is for the ALREADY-committed game', () => {
    const plan = planSeatLinkSubmit(BASE, { baseUrl: BASE, token: 'tok2' })
    expect(plan).toEqual({ token: 'tok2' })
    expect(plan.connectTo).toBeUndefined()
  })

  it('does not treat a trailing-slash difference as a different server (would wipe seat 1 for nothing)', () => {
    // A baseUrl committed by TYPING into the URL field is never normalized (unlike a link's, which
    // already ran through joinHandoff's normalizeBaseUrl) — comparing the two raw strings would
    // treat these as different origins and trigger a needless, seat-1-destroying reconnect.
    const plan = planSeatLinkSubmit(`${BASE}/`, { baseUrl: BASE, token: 'tok2' })
    expect(plan.connectTo).toBeUndefined()
  })

  it('reconnects when the link really does point at a DIFFERENT server', () => {
    const otherBase = 'https://game-other.apps.example.com'
    const plan = planSeatLinkSubmit(BASE, { baseUrl: otherBase, token: 'tok2' })
    expect(plan.connectTo).toBe(otherBase)
    expect(plan.token).toBe('tok2')
  })

  it('reconnects on first use, when nothing is committed yet', () => {
    const plan = planSeatLinkSubmit('', { baseUrl: BASE, token: 'tok1' })
    expect(plan.connectTo).toBe(BASE)
  })
})
