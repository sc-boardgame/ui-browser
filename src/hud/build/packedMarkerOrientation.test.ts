/**
 * [fix(hud): module/base art rendered upside down] `packedMarkerYRotation` is the whole fix — see
 * `buildModels.tsx`'s header for the full story (`13-build-modal.md` §13.12 flagged this exact
 * spot as "could not verify without a running server ... a one-line rotation" if wrong; confirmed
 * wrong on screen). Extracted as a pure function specifically so this decision is pinned by a test
 * rather than living only as an inline literal on `PackedMarker`'s JSX — the same "pull it out so a
 * silent revert shows up in review" discipline `buildAvailability.test.ts` already established for
 * `inventoryUnitDraggability`.
 */
import { describe, expect, it } from 'vitest'
import { packedMarkerYRotation } from './packedMarkerOrientation'

describe('packedMarkerYRotation', () => {
  it('rotates the module marker 180° (Math.PI) — it rendered upside down at 0', () => {
    expect(packedMarkerYRotation('module')).toBe(Math.PI)
  })

  it('rotates the base marker 180° (Math.PI) — same SQUARE model/UV as module', () => {
    expect(packedMarkerYRotation('base')).toBe(Math.PI)
  })

  it('leaves the building marker UNROTATED — a different model (Trapezoid) and not part of the report', () => {
    expect(packedMarkerYRotation('building')).toBe(0)
  })
})
