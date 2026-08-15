/**
 * `ResourceSummaryPanel.height.test.ts` — Iteration 14, item 3 (docs
 * .../iteration14/03-resource-overview.md §5, `06-milestones.md` M3 done-when #5).
 *
 * The resource panel is the one bottom-HUD cluster with NO overflow spec — its resting visible
 * height IS its total height, and that must fit `--bottom-h` at every reference viewport
 * (`07-testing.md` §3.1's replacement fit invariant). This test reproduces
 * `docs/agents/tasks/iteration14/03-resource-overview.md` §5's table, which is itself
 * `verify-geometry.mjs`'s printed output — **ported, not re-derived** (hazard H9: 852×393 is
 * `--ui-scale` 0.546, not the `UI_SCALE_MIN` floor of 0.5, and a hand-computed draft of that
 * table got this exact viewport wrong).
 *
 * `computeUiScale`/`bottomBarHeightPx` are IMPORTED from their real source modules, not
 * reimplemented, so this test can never drift from the CSS/TS mirrors those functions already
 * guard (hazard H1).
 */
import { describe, expect, it } from 'vitest'
import { computeUiScale } from '../../state/uiScale'
import { bottomBarHeightPx } from '../build/buildLayout'
import { RESOURCE_BLANK_ASSET_PX, resourceFieldHeightPx } from './resourceLayout'

// Mirrors ResourceSummaryPanel.tsx's own (unexported) `RESOURCE_FIELD_WIDTH_PX` and
// index.css's `--worker-icon-size-summary` — both authored "what it is at `--ui-scale: 1`", the
// same duplication `verify-geometry.mjs` makes of its own accord (see that file's header: "the
// real tests must IMPORT [computeUiScale/bottomBarHeightPx], not copy them — the copies exist
// here only so this file runs with no build step"). These two are rendering knobs, not derived
// geometry, so there is nothing further upstream to import instead.
const RESOURCE_FIELD_WIDTH_PX = 100
const WORKER_ICON_SUMMARY_PX = 22

/** The panel's total rendered height (px) at a given `--ui-scale`: border (unscaled) + padding
 *  (`--space-1` × 2) + the worker row + the inter-row gaps (`--space-1` × 2) + the crystal field
 *  + the gas field — see ResourceSummary.css's header comment and 03 §5's arithmetic table. */
function resourcePanelHeightPx(uiScale: number): number {
  const fieldWidth = RESOURCE_FIELD_WIDTH_PX * uiScale
  const border = 2 // 1px x 2, unscaled (iter. 13 doc 03 §4)
  const padding = 2 * (4 * uiScale) // --space-1 x 2
  const gaps = 2 * (4 * uiScale) // worker->crystal, crystal->gas
  const workerRow = WORKER_ICON_SUMMARY_PX * uiScale
  const crystal = resourceFieldHeightPx('crystal', fieldWidth)
  const gas = resourceFieldHeightPx('gas', fieldWidth)
  return border + padding + workerRow + gaps + crystal + gas
}

// docs/agents/tasks/iteration14/03-resource-overview.md §5, verbatim from
// `node docs/agents/tasks/iteration14/verify-geometry.mjs`'s
// "=== 07-testing.md §3.1 — resting visible height <= --bottom-h ===" block, `resources` row.
const REFERENCE_VIEWPORTS = [
  { w: 1280, h: 720, uiScale: 1.0, bottomH: 120.0, panelHeight: 112.8, margin: 7.2 },
  { w: 1920, h: 1080, uiScale: 1.0, bottomH: 178.2, panelHeight: 112.8, margin: 65.4 },
  { w: 393, h: 852, uiScale: 0.5, bottomH: 100.0, panelHeight: 57.4, margin: 42.6 },
  { w: 852, h: 393, uiScale: 0.546, bottomH: 65.5, panelHeight: 62.5, margin: 3.0 },
]

describe('ResourceSummaryPanel height — 03 §5, ported from verify-geometry.mjs', () => {
  it.each(REFERENCE_VIEWPORTS)(
    '$w x $h: --ui-scale $uiScale (computed via computeUiScale, not hand-derived)',
    ({ w, h, uiScale }) => {
      expect(computeUiScale(w, h)).toBeCloseTo(uiScale, 3)
    },
  )

  it('852x393 resolves to 0.546, NOT the UI_SCALE_MIN floor of 0.5 (hazard H9)', () => {
    expect(computeUiScale(852, 393)).toBeCloseTo(0.546, 3)
    expect(computeUiScale(852, 393)).not.toBeCloseTo(0.5, 3)
  })

  it.each(REFERENCE_VIEWPORTS)(
    '$w x $h: --bottom-h is $bottomH (via bottomBarHeightPx, imported not reimplemented)',
    ({ h, uiScale, bottomH }) => {
      expect(bottomBarHeightPx(h, uiScale)).toBeCloseTo(bottomH, 1)
    },
  )

  it.each(REFERENCE_VIEWPORTS)(
    '$w x $h: panel total height is $panelHeight',
    ({ uiScale, panelHeight }) => {
      expect(resourcePanelHeightPx(uiScale)).toBeCloseTo(panelHeight, 1)
    },
  )

  it.each(REFERENCE_VIEWPORTS)(
    '$w x $h: panel height <= --bottom-h (margin $margin)',
    ({ h, uiScale }) => {
      const panelHeight = resourcePanelHeightPx(uiScale)
      const bh = bottomBarHeightPx(h, uiScale)
      expect(panelHeight).toBeLessThanOrEqual(bh)
      expect(bh - panelHeight).toBeGreaterThan(0)
    },
  )

  it('852x393 is the binding viewport: its margin (~3.0px) is the smallest of the four', () => {
    const margins = REFERENCE_VIEWPORTS.map(({ h, uiScale }) => bottomBarHeightPx(h, uiScale) - resourcePanelHeightPx(uiScale))
    const min = Math.min(...margins)
    const binding = bottomBarHeightPx(393, 0.546) - resourcePanelHeightPx(0.546)
    expect(binding).toBeCloseTo(min, 5)
    expect(binding).toBeCloseTo(3.0, 1)
  })

  it('the panel scales linearly with --ui-scale between the two 1x viewports (desktop identity, hazard H8)', () => {
    expect(resourcePanelHeightPx(1)).toBeCloseTo(112.8, 1)
  })

  it('the measured crystal/gas aspects feeding the table are RESOURCE_BLANK_ASSET_PX, unchanged', () => {
    expect(RESOURCE_BLANK_ASSET_PX.crystal).toEqual({ width: 592, height: 208 })
    expect(RESOURCE_BLANK_ASSET_PX.gas).toEqual({ width: 592, height: 223 })
  })
})
