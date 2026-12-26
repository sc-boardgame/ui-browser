import { describe, expect, it } from 'vitest'
import { isLiveMode } from './liveMode'
import { liveMapWantsView } from '../console/sessionWiring'

describe('isLiveMode', () => {
  it('is true once mapLive is on and a seat is active', () => {
    expect(isLiveMode({ activeSeat: 'player1', mapLive: true })).toBe(true)
  })

  it('is false with no active seat, even if mapLive is on', () => {
    expect(isLiveMode({ activeSeat: null, mapLive: true })).toBe(false)
  })

  it('is false when mapLive is toggled off, even with an active seat (manual opt-out)', () => {
    expect(isLiveMode({ activeSeat: 'player1', mapLive: false })).toBe(false)
  })

  it('is false with neither an active seat nor mapLive', () => {
    expect(isLiveMode({ activeSeat: null, mapLive: false })).toBe(false)
  })
})

// `sessionWiring.ts` cannot import `isLiveMode` (the import boundary is `live -> console`, never
// the reverse), so its widened view-refresh gate re-expresses the exact same predicate directly
// against consoleStore's fields as `liveMapWantsView`.
describe('isLiveMode agrees with sessionWiring.liveMapWantsView', () => {
  const cases: { activeSeat: string | null; mapLive: boolean }[] = [
    { activeSeat: null, mapLive: true },
    { activeSeat: null, mapLive: false },
    { activeSeat: 'player1', mapLive: true },
    { activeSeat: 'player1', mapLive: false },
  ]

  it.each(cases)('agree for %o', (inputs) => {
    expect(liveMapWantsView(inputs)).toBe(isLiveMode(inputs))
  })
})
