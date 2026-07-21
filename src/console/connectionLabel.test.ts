import { describe, expect, it } from 'vitest'
import type { StreamState } from 'sc-console/core'
import { connectionLabel } from './connectionLabel'

describe('connectionLabel', () => {
  it('maps every StreamState to the terminal-matching segment', () => {
    const cases: [StreamState, ReturnType<typeof connectionLabel>][] = [
      ['live', 'live'],
      ['connecting', 'reconnecting'],
      ['reconnecting', 'reconnecting'],
      ['bootstrapRequired', 'resyncing'],
      ['idle', 'offline'],
      ['stopped', 'offline'],
    ]
    for (const [state, expected] of cases) {
      expect(connectionLabel(state)).toBe(expected)
    }
  })
})
