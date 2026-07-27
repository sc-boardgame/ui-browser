import { describe, expect, it } from 'vitest'
import { shouldAutoRefresh } from './refreshPolicy'

describe('shouldAutoRefresh', () => {
  it('is false on "button" (idle, nothing shown yet)', () => {
    expect(shouldAutoRefresh('button', 5, 3)).toBe(false)
  })

  it('is false on "loading"', () => {
    expect(shouldAutoRefresh('loading', 5, 3)).toBe(false)
  })

  it('is false on "confirm" — never yank the tree out from under a mid-confirm user', () => {
    expect(shouldAutoRefresh('confirm', 5, 3)).toBe(false)
  })

  it('is true on "menu" once lastSeq has advanced past builtAtSeq', () => {
    expect(shouldAutoRefresh('menu', 5, 3)).toBe(true)
  })

  it('is true on "empty" once lastSeq has advanced past builtAtSeq — the B4a fix', () => {
    expect(shouldAutoRefresh('empty', 5, 3)).toBe(true)
  })

  it('is false on "menu" when lastSeq has not advanced (re-entry guard)', () => {
    expect(shouldAutoRefresh('menu', 3, 3)).toBe(false)
  })

  it('is false on "empty" when lastSeq has not advanced (re-entry guard)', () => {
    expect(shouldAutoRefresh('empty', 3, 3)).toBe(false)
  })

  it('is false when lastSeq is undefined (no event observed yet)', () => {
    expect(shouldAutoRefresh('menu', undefined, 3)).toBe(false)
    expect(shouldAutoRefresh('empty', undefined, 3)).toBe(false)
  })

  it('is false when builtAtSeq is undefined (nothing built yet)', () => {
    expect(shouldAutoRefresh('menu', 5, undefined)).toBe(false)
    expect(shouldAutoRefresh('empty', 5, undefined)).toBe(false)
  })

  it('is false when both are undefined', () => {
    expect(shouldAutoRefresh('menu', undefined, undefined)).toBe(false)
  })

  it('does not care about direction — a lastSeq behind builtAtSeq still counts as "differs"', () => {
    // Shouldn't happen in practice (seq only advances), but the guard is a plain inequality, not
    // a "greater than" — pinning that here documents the contract rather than assuming it.
    expect(shouldAutoRefresh('menu', 2, 5)).toBe(true)
  })
})
