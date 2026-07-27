import { describe, expect, it } from 'vitest'
import { BUILDING_PLACEMENT, STAGING_PLACEMENT, RESOURCE_BUILD_PLACEMENT } from './buildLayout'

// Iteration 6, Stream D (docs .../iteration6/06 §2.3): a placement that sets `bottom` but leaves
// `height` unset is a SILENT no-op — `.hud-modal` hard-codes `height: var(--modal-h)` in CSS, so
// without an explicit `height: 'auto'` override the CSS height wins and `bottom` is simply
// ignored. These pin the two fixed-side-panel placements against that trap.
describe('buildLayout: bar-aware bottom edge (doc 06 §2.2)', () => {
  it('RESOURCE_BUILD_PLACEMENT anchors its bottom edge to --hud-safe-bottom with height: auto', () => {
    expect(RESOURCE_BUILD_PLACEMENT.bottom).toBe('var(--hud-safe-bottom)')
    expect(RESOURCE_BUILD_PLACEMENT.height).toBe('auto')
  })

  it('BUILDING_PLACEMENT anchors its bottom edge to --hud-safe-bottom with height: auto', () => {
    expect(BUILDING_PLACEMENT.bottom).toBe('var(--hud-safe-bottom)')
    expect(BUILDING_PLACEMENT.height).toBe('auto')
  })

  it('RESOURCE_BUILD_PLACEMENT/BUILDING_PLACEMENT keep top: 2.5vh unchanged (only the bottom was wrong)', () => {
    expect(RESOURCE_BUILD_PLACEMENT.top).toBe('2.5vh')
    expect(BUILDING_PLACEMENT.top).toBe('2.5vh')
  })

  // The load-bearing negative check: D2 must NOT touch the Parking/Staging modal (doc 06 §2.1's
  // header note; doc 05 §5's acceptance item "D2 only: the Staging (ex-Parking) modal's height is
  // unchanged and the drag band is no smaller"). Stream J re-tiles it later, deliberately.
  it('STAGING_PLACEMENT is untouched: no bottom field, its original fixed 42vh height', () => {
    expect(STAGING_PLACEMENT.bottom).toBeUndefined()
    expect(STAGING_PLACEMENT.height).toBe('42vh')
    expect(STAGING_PLACEMENT.top).toBe('2.5vh')
    expect(STAGING_PLACEMENT.left).toBe('30vw')
    expect(STAGING_PLACEMENT.width).toBe('38vw')
  })
})
