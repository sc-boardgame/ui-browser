import { describe, expect, it } from 'vitest'
import { UNIT_MODEL_DEFS } from '../../scene/map/tokens/unitModels'
import { pieceOutline, stagingCells, stagingSpots, type StagedPiece } from './stagingLayout'

const PANELS = [
  ['desktop', 300, 98],
  ['phone', 210, 74],
  ['small phone', 130, 72],
] as const
const KINDS: StagedPiece[] = [
  { kind: 'worker' },
  { kind: 'transport' },
  { kind: 'technology' },
  { kind: 'building' },
  { kind: 'module' },
  { kind: 'base' },
  ...Object.keys(UNIT_MODEL_DEFS)
    .filter((id) => !['scv', 'probe', 'drone'].includes(id))
    .map((unitDefId) => ({ kind: 'unit' as const, unitDefId })),
]
const some = (n: number) => Array.from({ length: n }, (_, i) => KINDS[(i * 7) % KINDS.length]!)

describe('stagingSpots', () => {
  it.each(PANELS)('keeps every piece in its own cell inside the %s panel', (_, width, height) => {
    for (let n = 1; n <= 24; n++) {
      const pieces = some(n)
      const boxes = stagingSpots(pieces, width, height).map((spot, i) => {
        const outline = pieceOutline(pieces[i]!)
        const w = outline.width * spot.scale
        const h = outline.height * spot.scale
        const y = spot.y + outline.lift * spot.scale
        expect(w).toBeLessThanOrEqual(spot.cell.width)
        expect(h).toBeLessThanOrEqual(spot.cell.height)
        return { left: spot.x - w / 2, right: spot.x + w / 2, low: y - h / 2, high: y + h / 2 }
      })
      boxes.forEach((a, i) => {
        expect(Math.max(-a.left, a.right)).toBeLessThanOrEqual(width / 2)
        expect(Math.max(-a.low, a.high)).toBeLessThanOrEqual(height / 2)
        for (const b of boxes.slice(i + 1)) {
          const apart = a.right <= b.left || b.right <= a.left || a.high <= b.low || b.high <= a.low
          expect(apart).toBe(true)
        }
      })
    }
  })

  it('makes pieces smaller only when a new row or column needs it', () => {
    const size = (n: number) => stagingCells(n, 300, 98).size
    expect(size(3)).toBe(size(1))
    for (let n = 1; n < 24; n++) expect(size(n + 1)).toBeLessThanOrEqual(size(n))
  })

  it.each(PANELS)('does not blow up a few pieces to fill the %s panel', (_, width, height) => {
    for (const piece of KINDS) {
      const [spot] = stagingSpots([piece], width, height)
      const { width: w, height: h } = pieceOutline(piece)
      expect(Math.max(w, h) * spot!.scale).toBeLessThan(height * 0.55)
    }
  })

  it('draws a large unit larger than a small one, but not by its full size', () => {
    const [cruiser, ghost] = stagingSpots(
      [
        { kind: 'unit', unitDefId: 'battlecruiser' },
        { kind: 'unit', unitDefId: 'ghost' },
      ],
      300,
      98,
    )
    const high = (id: string, scale: number) =>
      pieceOutline({ kind: 'unit', unitDefId: id }).height * scale
    const drawn = high('battlecruiser', cruiser!.scale) / high('ghost', ghost!.scale)
    expect(drawn).toBeGreaterThan(1)
    expect(drawn).toBeLessThan(high('battlecruiser', 1) / high('ghost', 1))
  })

  it('has no spots before the panel has a size', () => {
    expect(stagingSpots(some(3), 0, 0)).toEqual([])
  })
})
