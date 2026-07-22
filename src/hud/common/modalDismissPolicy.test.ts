import { describe, it, expect } from 'vitest'
import { shouldDismissOnClickAway, shouldDismissOnEscape } from './modalDismissPolicy'

describe('modalDismissPolicy', () => {
  describe('shouldDismissOnClickAway', () => {
    it('returns true when prop is undefined (default)', () => {
      expect(shouldDismissOnClickAway(undefined)).toBe(true)
    })

    it('returns true when prop is explicitly true', () => {
      expect(shouldDismissOnClickAway(true)).toBe(true)
    })

    it('returns false when prop is explicitly false', () => {
      expect(shouldDismissOnClickAway(false)).toBe(false)
    })
  })

  describe('shouldDismissOnEscape', () => {
    it('returns true when prop is undefined (default)', () => {
      expect(shouldDismissOnEscape(undefined)).toBe(true)
    })

    it('returns true when prop is explicitly true', () => {
      expect(shouldDismissOnEscape(true)).toBe(true)
    })

    it('returns false when prop is explicitly false', () => {
      expect(shouldDismissOnEscape(false)).toBe(false)
    })
  })
})
