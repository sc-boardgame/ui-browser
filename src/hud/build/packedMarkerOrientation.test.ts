/**
 * [fix(hud): module/base 3D marker reverted to unrotated — the Math.PI "fix" was itself wrong]
 * `packedMarkerYRotation` is the whole fix — see `packedMarkerOrientation.ts`'s header for the full
 * story: a prior "fix" rotated module/base 180° (`Math.PI`) based on a live verification that
 * turned out to be wrong. Re-verified live, leader/race-crossed (Terran, Zerg) against the same
 * base's already-correct 2D `-front.png` reference: `0` matches, `Math.PI` does not. Extracted as a
 * pure function (not inlined on `PackedMarker`'s JSX) specifically so this decision is pinned by a
 * test — the same "pull it out so a silent revert shows up in review" discipline
 * `buildAvailability.test.ts` already established for `inventoryUnitDraggability`.
 */
import { describe, expect, it } from 'vitest'
import { packedMarkerYRotation } from './packedMarkerOrientation'

describe('packedMarkerYRotation', () => {
  it('leaves the module marker UNROTATED — Math.PI was the regression, confirmed live against the 2D reference', () => {
    expect(packedMarkerYRotation('module')).toBe(0)
  })

  it('leaves the base marker UNROTATED — same SQUARE model/UV as module', () => {
    expect(packedMarkerYRotation('base')).toBe(0)
  })

  it('leaves the building marker UNROTATED — a different model (Trapezoid), never rotated', () => {
    expect(packedMarkerYRotation('building')).toBe(0)
  })
})
