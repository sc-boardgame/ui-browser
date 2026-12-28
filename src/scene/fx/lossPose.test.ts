import { describe, expect, it } from 'vitest'
import { lossPose, type LossPose, type PieceSize } from './lossPose'

const figure: PieceSize = { half: 0.2, height: 0.5 }
const GAP = 0.02
const STEPS = Array.from({ length: 51 }, (_, i) => i / 50)

/** The lowest and highest point of the piece's outline in this pose. */
function reach({ roll, y }: LossPose, { half, height }: PieceSize): [number, number] {
  const corners = [-half, half].flatMap((x) =>
    [0, height].map((up) => y + x * Math.sin(roll) + up * Math.cos(roll)),
  )
  return [Math.min(...corners), Math.max(...corners)]
}

describe('lossPose', () => {
  it('starts exactly as the piece stood', () => {
    expect(lossPose(0, figure, true, GAP)).toEqual({ roll: 0, x: 0, y: 0 })
  })

  it('falls onto its side without cutting into the ground, before it sinks', () => {
    for (const t of STEPS.filter((s) => s <= 0.5))
      expect(reach(lossPose(t, figure, true, GAP), figure)[0]).toBeCloseTo(0)
    expect(lossPose(0.5, figure, true, GAP).roll).toBeCloseTo(Math.PI / 2)
  })

  it('has gone into the ground completely at the end', () => {
    expect(reach(lossPose(1, figure, true, GAP), figure)[1]).toBeCloseTo(-GAP)
  })

  it('lets a flat piece sink without tipping it over', () => {
    const coin: PieceSize = { half: 0.3, height: 0.05 }
    for (const t of STEPS) expect(lossPose(t, coin, false, GAP).roll).toBe(0)
    expect(reach(lossPose(1, coin, false, GAP), coin)[1]).toBeCloseTo(-GAP)
  })
})
