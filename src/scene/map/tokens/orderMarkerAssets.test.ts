import { describe, expect, it } from 'vitest'
import {
  DEFAULT_ORDER_MARKER_LEADER,
  ORDER_MARKER_BACK_SOURCE_KIND,
  ORDER_MARKER_KINDS,
  ORDER_MARKER_LEADERS,
  isOrderMarkerFaceDown,
  orderMarkerArt,
  orderMarkerLeaderSlug,
  orderMarkerRotationZ,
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

  it("maps 'unknown' (face-down) to that SAME leader's OWN back-source file — regression fix #2: ownership must stay visible on a face-down order, so this is deliberately PER-LEADER again (not a shared file like specialorder.jpg), reusing OrderSlots.tsx's mesh-flip to show the generic half instead of the type icon", () => {
    for (const leader of ORDER_MARKER_LEADERS) {
      expect(orderMarkerArt(leader, 'unknown')).toBe(
        `/assets/markers/orders/${leader}/${ORDER_MARKER_BACK_SOURCE_KIND}.jpg`,
      )
      // same file every leader already has for their face-up 'build' order — no extra asset copy.
      expect(orderMarkerArt(leader, 'unknown')).toBe(orderMarkerArt(leader, 'build'))
    }
  })

  it('produces a distinct path per (leader, kind) pair for the per-leader kinds — no collisions', () => {
    const paths = new Set<string>()
    for (const leader of ORDER_MARKER_LEADERS) {
      for (const kind of ORDER_MARKER_KINDS) {
        if (kind === 'unknown') continue // deliberately aliases 'build' for the same leader, see above
        const path = orderMarkerArt(leader, kind)
        expect(paths.has(path), `duplicate path ${path}`).toBe(false)
        paths.add(path)
      }
    }
    expect(paths.size).toBe(ORDER_MARKER_LEADERS.length * (ORDER_MARKER_KINDS.length - 1))
  })

  it('distinct leaders never collide on their (shared-file) unknown path either', () => {
    const paths = new Set(ORDER_MARKER_LEADERS.map((leader) => orderMarkerArt(leader, 'unknown')))
    expect(paths.size).toBe(ORDER_MARKER_LEADERS.length)
  })
})

describe('isOrderMarkerFaceDown', () => {
  it('is true only for unknown', () => {
    expect(isOrderMarkerFaceDown('unknown')).toBe(true)
    expect(isOrderMarkerFaceDown('build')).toBe(false)
    expect(isOrderMarkerFaceDown('mobilize')).toBe(false)
    expect(isOrderMarkerFaceDown('research')).toBe(false)
  })
})

describe('orderMarkerRotationZ — regression fix #3: the empirically-verified (not assumed) mesh rotation', () => {
  it('rotates revealed kinds 180° about Z so hexagon.obj shows the type-icon cap', () => {
    // Screenshot evidence (see commit message): an unrotated revealed order rendered the
    // GENERIC BACK, not its icon — so revealed kinds need the Math.PI rotation to show the icon.
    expect(orderMarkerRotationZ('build')).toBe(Math.PI)
    expect(orderMarkerRotationZ('mobilize')).toBe(Math.PI)
    expect(orderMarkerRotationZ('research')).toBe(Math.PI)
  })

  it("leaves 'unknown' (face-down) unrotated so hexagon.obj shows the generic back cap", () => {
    // Screenshot evidence: a rotated face-down order rendered the ICON (the reported bug) — so
    // 'unknown' needs the UNROTATED (0) pose to show the back instead.
    expect(orderMarkerRotationZ('unknown')).toBe(0)
  })

  it('agrees with isOrderMarkerFaceDown for every kind (rotated iff NOT face-down)', () => {
    for (const kind of ORDER_MARKER_KINDS) {
      const rotated = orderMarkerRotationZ(kind) === Math.PI
      expect(rotated).toBe(!isOrderMarkerFaceDown(kind))
    }
  })
})
