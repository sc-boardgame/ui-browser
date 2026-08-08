import { describe, expect, it } from 'vitest'
import { computeUiScale } from '../../state/uiScale'
import { BUILDABLE_BASE_COLUMNS, buildableColumns, buildableRows } from './buildableUnitsLayout'

describe('buildableColumns', () => {
  it('is exactly BUILDABLE_BASE_COLUMNS (4) at scale 1 — hazard H8, desktop unchanged', () => {
    expect(buildableColumns(1)).toBe(BUILDABLE_BASE_COLUMNS)
    expect(buildableColumns(1)).toBe(4)
  })

  it('is exactly 4 at the real 1280×720 desktop scale (not just the literal 1)', () => {
    const scale = computeUiScale(1280, 720)
    expect(scale).toBe(1)
    expect(buildableColumns(scale)).toBe(4)
  })

  it('grows below scale 1 (852×393, the worst-case phone viewport)', () => {
    const scale = computeUiScale(852, 393)
    expect(scale).toBeCloseTo(0.545833, 5)
    expect(buildableColumns(scale)).toBeGreaterThan(4)
    expect(buildableColumns(scale)).toBe(8)
  })

  it('grows at the UI_SCALE_MIN floor (0.5, 393×852 phone portrait)', () => {
    const scale = computeUiScale(393, 852)
    expect(scale).toBe(0.5)
    expect(buildableColumns(scale)).toBe(8)
  })

  it('is monotonically non-increasing as scale grows from 0.5 to 1', () => {
    const scales = [0.5, 0.6, 0.7, 0.8, 0.9, 1]
    const columns = scales.map(buildableColumns)
    for (let i = 1; i < columns.length; i++) {
      expect(columns[i]).toBeLessThanOrEqual(columns[i - 1])
    }
  })

  it('never returns fewer than the base column count, even for a degenerate scale input', () => {
    expect(buildableColumns(0)).toBe(BUILDABLE_BASE_COLUMNS)
    expect(buildableColumns(-1)).toBe(BUILDABLE_BASE_COLUMNS)
  })
})

describe('buildableRows', () => {
  it('is 0 for an empty roster', () => {
    expect(buildableRows(0, 4)).toBe(0)
  })

  it('is ceil(count / columns) — the 11-unit Terran fixture roster (engine/fixtures/playerView.ts) at 4 columns is 3 rows', () => {
    expect(buildableRows(11, 4)).toBe(3)
  })

  it('the same 11-unit roster wraps into 2 rows at 8 columns (the worst-case phone column count)', () => {
    expect(buildableRows(11, 8)).toBe(2)
  })

  it('a roster that divides evenly needs no partial row', () => {
    expect(buildableRows(8, 4)).toBe(2)
  })
})
