import { describe, expect, it } from 'vitest'
import {
  DEFAULT_ORDER_MARKER_LEADER,
  ORDER_MARKER_KINDS,
  ORDER_MARKER_LEADERS,
  ORDER_MARKER_UNKNOWN_ART,
  orderMarkerArt,
  orderMarkerLeaderSlug,
} from './orderMarkerAssets'

describe('orderMarkerLeaderSlug — heroArt path -> leader slug', () => {
  it('extracts the leader slug from a real heroArt path', () => {
    expect(orderMarkerLeaderSlug('/assets/heroes/arcturusmengsk.png')).toBe('arcturusmengsk')
    expect(orderMarkerLeaderSlug('/assets/heroes/jimraynor.png')).toBe('jimraynor')
    expect(orderMarkerLeaderSlug('/assets/heroes/queenofblades.png')).toBe('queenofblades')
    expect(orderMarkerLeaderSlug('/assets/heroes/aldaris.png')).toBe('aldaris')
    expect(orderMarkerLeaderSlug('/assets/heroes/tassadar.png')).toBe('tassadar')
    expect(orderMarkerLeaderSlug('/assets/heroes/theovermind.png')).toBe('theovermind')
  })

  it('falls back to the default leader for an empty/unrecognized heroArt', () => {
    expect(orderMarkerLeaderSlug('')).toBe(DEFAULT_ORDER_MARKER_LEADER)
    expect(orderMarkerLeaderSlug(undefined)).toBe(DEFAULT_ORDER_MARKER_LEADER)
    expect(orderMarkerLeaderSlug('/assets/heroes/unknownleader.png')).toBe(
      DEFAULT_ORDER_MARKER_LEADER,
    )
  })

  it('never throws on a malformed path', () => {
    expect(() => orderMarkerLeaderSlug('not-a-path')).not.toThrow()
    expect(() => orderMarkerLeaderSlug('/')).not.toThrow()
  })
})

describe('orderMarkerArt — (leader, kind) -> public asset path', () => {
  it('maps plain kinds straight to <leader>/<kind>.jpg', () => {
    expect(orderMarkerArt('arcturusmengsk', 'build')).toBe(
      '/assets/markers/orders/arcturusmengsk/build.jpg',
    )
    expect(orderMarkerArt('jimraynor', 'mobilize')).toBe(
      '/assets/markers/orders/jimraynor/mobilize.jpg',
    )
    expect(orderMarkerArt('aldaris', 'research')).toBe(
      '/assets/markers/orders/aldaris/research.jpg',
    )
  })

  it("maps 'unknown' (face-down) to the SAME shared specialorder.jpg for every leader (regression fix: no leader has a hex-cap-shaped generic back, so this is deliberately NOT per-leader — see header comment)", () => {
    for (const leader of ORDER_MARKER_LEADERS) {
      expect(orderMarkerArt(leader, 'unknown')).toBe(ORDER_MARKER_UNKNOWN_ART)
    }
    expect(ORDER_MARKER_UNKNOWN_ART).toBe('/assets/markers/orders/specialorder.jpg')
  })

  it('produces a distinct path per (leader, kind) pair for the per-leader kinds — no collisions', () => {
    const paths = new Set<string>()
    for (const leader of ORDER_MARKER_LEADERS) {
      for (const kind of ORDER_MARKER_KINDS) {
        if (kind === 'unknown') continue // deliberately shared across leaders, see above
        const path = orderMarkerArt(leader, kind)
        expect(paths.has(path), `duplicate path ${path}`).toBe(false)
        paths.add(path)
      }
    }
    expect(paths.size).toBe(ORDER_MARKER_LEADERS.length * (ORDER_MARKER_KINDS.length - 1))
  })
})
