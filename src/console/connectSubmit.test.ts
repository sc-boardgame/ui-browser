// Unit tests for the ConnectBar commit/persistence fix (connectSubmit.ts) — the pure decision the
// "add seat" button executes. Verifies that a typed OR cleared/blank base URL reliably applies to
// the add-seat that follows, so a stale persisted baseUrl can't silently win (the reported footgun).

import { describe, expect, it } from 'vitest'
import { planSeatSubmit } from './connectSubmit'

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
