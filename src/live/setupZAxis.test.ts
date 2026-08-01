import { describe, expect, it } from 'vitest'
import type { Command } from 'sc-console/core'
import { PLANET_ID_MAPPING } from './projection/planetIdMap'
import { zAxisMajorEndpoints, zAxisMinorEndpointsFor } from './setupZAxis'

const cmd = (o: Record<string, unknown>): Command => o as unknown as Command

/** `PlaceZAxisRoute` candidate, in ENGINE ids (the wire's own frame) — tarsonis/braken/vyctor_v
 *  are all real base-game planets in `PLANET_ID_MAPPING` (vyctor_v -> vyctorv on the ui side). */
const pzr = (majorPlanet: string, majorSide: string, minorPlanet: string, minorSide: string) =>
  cmd({
    '@type': 'PlaceZAxisRoute',
    player: 'p1',
    majorEnd: { planet: majorPlanet, side: majorSide },
    minorEnd: { planet: minorPlanet, side: minorSide },
  })

describe('zAxisMajorEndpoints', () => {
  it('empty legal ⇒ empty', () => {
    expect(zAxisMajorEndpoints([], PLANET_ID_MAPPING)).toEqual([])
  })

  it('dedupes candidates sharing one major end', () => {
    const legal = [
      pzr('tarsonis', 'SOUTH', 'vyctor_v', 'EAST'),
      pzr('tarsonis', 'SOUTH', 'braken', 'WEST'),
    ]
    expect(zAxisMajorEndpoints(legal, PLANET_ID_MAPPING)).toEqual([
      { uiPlanetId: 'tarsonis', direction: 'D' },
    ])
  })

  it('is stably ordered by first appearance in legal, never re-sorted', () => {
    const legal = [
      pzr('vyctor_v', 'WEST', 'tarsonis', 'WEST'),
      pzr('tarsonis', 'SOUTH', 'braken', 'WEST'),
      pzr('vyctor_v', 'WEST', 'braken', 'EAST'), // dup of the first major end
    ]
    expect(zAxisMajorEndpoints(legal, PLANET_ID_MAPPING)).toEqual([
      { uiPlanetId: 'vyctorv', direction: 'L' },
      { uiPlanetId: 'tarsonis', direction: 'D' },
    ])
  })

  it('ignores non-PlaceZAxisRoute candidates', () => {
    const legal = [cmd({ '@type': 'PlaceBase', player: 'p1', planet: 'tarsonis', areaIndex: 0 })]
    expect(zAxisMajorEndpoints(legal, PLANET_ID_MAPPING)).toEqual([])
  })

  it('omits an endpoint on an unknown engine planet id rather than guessing', () => {
    const legal = [pzr('not-a-real-planet', 'SOUTH', 'braken', 'WEST')]
    expect(zAxisMajorEndpoints(legal, PLANET_ID_MAPPING)).toEqual([])
  })

  // ── the #36-shaped asymmetry trap, one field over (see this module's own header) ────────────
  it('a planet that appears ONLY as a MINOR end never surfaces as a major endpoint', () => {
    const legal = [pzr('tarsonis', 'SOUTH', 'vyctor_v', 'EAST')]
    const majors = zAxisMajorEndpoints(legal, PLANET_ID_MAPPING)
    expect(majors).toEqual([{ uiPlanetId: 'tarsonis', direction: 'D' }])
    expect(majors.some((e) => e.uiPlanetId === 'vyctorv')).toBe(false)
  })
})

describe('zAxisMinorEndpointsFor', () => {
  const major = { uiPlanetId: 'tarsonis', direction: 'D' as const }

  it('empty legal ⇒ empty', () => {
    expect(zAxisMinorEndpointsFor([], major, PLANET_ID_MAPPING)).toEqual([])
  })

  it('narrows to every minor end of the candidates sharing the given major end, deduped', () => {
    const legal = [
      pzr('tarsonis', 'SOUTH', 'vyctor_v', 'EAST'),
      pzr('tarsonis', 'SOUTH', 'braken', 'WEST'),
      pzr('tarsonis', 'SOUTH', 'vyctor_v', 'EAST'), // duplicate minor end
      pzr('braken', 'NORTH', 'vyctor_v', 'EAST'), // a DIFFERENT major end — excluded
    ]
    expect(zAxisMinorEndpointsFor(legal, major, PLANET_ID_MAPPING)).toEqual([
      { uiPlanetId: 'vyctorv', direction: 'R' },
      { uiPlanetId: 'braken', direction: 'L' },
    ])
  })

  it('narrows to exactly ONE for a full (major, minor) pair (the two-drop happy path)', () => {
    const legal = [pzr('tarsonis', 'SOUTH', 'vyctor_v', 'EAST')]
    expect(zAxisMinorEndpointsFor(legal, major, PLANET_ID_MAPPING)).toEqual([
      { uiPlanetId: 'vyctorv', direction: 'R' },
    ])
  })

  // ── GAL-BG-110, and doc 04 §6's explicit instruction: assert against a legal set that
  // genuinely omits the same-planet pairing, never against a client-side same-planet check. ────
  it("a minor end on the major end's OWN planet never appears, because the server never offers one", () => {
    // A legal set that (as `legalPlaceZAxisRoutes` always would, GAL-BG-110) contains no candidate
    // pairing tarsonis with itself — the absence itself is the assertion, not a filter this
    // function adds.
    const legal = [
      pzr('tarsonis', 'SOUTH', 'vyctor_v', 'EAST'),
      pzr('tarsonis', 'SOUTH', 'braken', 'WEST'),
    ]
    const minors = zAxisMinorEndpointsFor(legal, major, PLANET_ID_MAPPING)
    expect(minors.some((e) => e.uiPlanetId === 'tarsonis')).toBe(false)
  })

  // ── the #36-shaped asymmetry trap, one field over ────────────────────────────────────────────
  it('reads ONLY c.minorEnd on a matched candidate — a planet only ever seen as a MAJOR end elsewhere never leaks in', () => {
    const legal = [
      pzr('tarsonis', 'SOUTH', 'vyctor_v', 'EAST'),
      // braken is a MAJOR end here, never a minor end of tarsonis's own candidates.
      pzr('braken', 'NORTH', 'halcyon', 'SOUTH'),
    ]
    const minors = zAxisMinorEndpointsFor(legal, major, PLANET_ID_MAPPING)
    expect(minors).toEqual([{ uiPlanetId: 'vyctorv', direction: 'R' }])
    expect(minors.some((e) => e.uiPlanetId === 'braken')).toBe(false)
  })

  it('a major end matched by planet but not by direction does not contribute', () => {
    const legal = [pzr('tarsonis', 'NORTH', 'vyctor_v', 'EAST')] // tarsonis U, not D
    expect(zAxisMinorEndpointsFor(legal, major, PLANET_ID_MAPPING)).toEqual([])
  })
})
