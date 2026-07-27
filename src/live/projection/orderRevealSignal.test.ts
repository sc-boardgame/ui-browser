import { describe, it, expect } from 'vitest'
import type { LoggedEvent } from 'sc-console/core'
import { effectiveOrderKind, latestOrderRevealByUiPlanet } from './orderRevealSignal'
import type { OrderRevealSignal } from './orderRevealSignal'

function logged(seq: number, event: { '@kind': string; [k: string]: unknown }): LoggedEvent {
  return { seq, event, receivedAt: seq }
}

describe('latestOrderRevealByUiPlanet', () => {
  it('maps a real OrderRevealed event to its ui planet id and kind', () => {
    const events = [
      logged(10, { '@kind': 'OrderRevealed', owner: 'raynor', type: 'BUILD', planet: 'tarsonis', special: false }),
    ]
    const result = latestOrderRevealByUiPlanet(events)
    expect(result.get('tarsonis')).toEqual({ seq: 10, ownerId: 'raynor', kind: 'build' })
  })

  it('translates snake_case engine planet ids to their ui/manifest id', () => {
    const events = [
      logged(1, { '@kind': 'OrderRevealed', owner: 'kerrigan', type: 'MOBILIZE', planet: 'bhekar_ro', special: false }),
    ]
    const result = latestOrderRevealByUiPlanet(events)
    expect(result.get('bhekarro')).toEqual({ seq: 1, ownerId: 'kerrigan', kind: 'mobilize' })
  })

  it('keeps only the NEWEST reveal per planet (a planet can be revealed more than once per session)', () => {
    const events = [
      logged(5, { '@kind': 'OrderRevealed', owner: 'raynor', type: 'BUILD', planet: 'tarsonis', special: false }),
      logged(50, { '@kind': 'OrderRevealed', owner: 'kerrigan', type: 'RESEARCH', planet: 'tarsonis', special: false }),
      // Out of order arrival must not matter — seq, not array position, decides "newest".
      logged(20, { '@kind': 'OrderRevealed', owner: 'raynor', type: 'MOBILIZE', planet: 'tarsonis', special: false }),
    ]
    const result = latestOrderRevealByUiPlanet(events)
    expect(result.get('tarsonis')).toEqual({ seq: 50, ownerId: 'kerrigan', kind: 'research' })
  })

  it('ignores every other event kind in the log', () => {
    const events = [
      logged(1, { '@kind': 'OrderPlaced', owner: 'raynor', planet: 'tarsonis' }),
      logged(2, { '@kind': 'ExecutionTurnAdvanced', current: 'kerrigan' }),
    ]
    expect(latestOrderRevealByUiPlanet(events).size).toBe(0)
  })

  it('degrades (skips), never throws, on a malformed or partially-redacted OrderRevealed entry', () => {
    const events = [
      logged(1, { '@kind': 'OrderRevealed', owner: 'raynor', type: 'BUILD' }), // no planet
      logged(2, { '@kind': 'OrderRevealed', owner: 'raynor', type: 'BUILD', planet: 'zzz_unknown' }), // unknown planet
      logged(3, { '@kind': 'OrderRevealed', owner: 'raynor', type: 'WHATEVER', planet: 'tarsonis' }), // unrecognized type
      logged(4, { '@kind': 'OrderRevealed' }), // everything missing
    ]
    expect(() => latestOrderRevealByUiPlanet(events)).not.toThrow()
    expect(latestOrderRevealByUiPlanet(events).size).toBe(0)
  })

  it('returns an empty map for an empty log', () => {
    expect(latestOrderRevealByUiPlanet([]).size).toBe(0)
  })
})

describe('effectiveOrderKind', () => {
  const reveal: OrderRevealSignal = { seq: 3, ownerId: 'raynor', kind: 'build' }

  it('trusts the view kind once it has resolved, ignoring any reveal signal', () => {
    // This is the ALREADY-correct path (a player with a unique top token, or post-execute):
    // the view itself knows the type, so the event-derived signal is irrelevant here.
    expect(effectiveOrderKind('mobilize', 'raynor', reveal)).toBe('mobilize')
    expect(effectiveOrderKind('mobilize', 'raynor', undefined)).toBe('mobilize')
  })

  it('THE FIX: falls back to the reveal signal while the view still says unknown, for the matching owner', () => {
    // This is the reported bug's exact shape: the view can't attribute the reveal (ambiguous top
    // token) so `viewKind` stays 'unknown', but the authoritative event already knows the type.
    expect(effectiveOrderKind('unknown', 'raynor', reveal)).toBe('build')
  })

  it('never attributes a reveal signal to the wrong owner', () => {
    const someoneElsesReveal: OrderRevealSignal = { seq: 9, ownerId: 'kerrigan', kind: 'research' }
    expect(effectiveOrderKind('unknown', 'raynor', someoneElsesReveal)).toBe('unknown')
  })

  it('stays unknown with no reveal signal at all', () => {
    expect(effectiveOrderKind('unknown', 'raynor', undefined)).toBe('unknown')
  })
})
