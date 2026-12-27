import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { CARD_ASPECT } from './cardGeometry'
import { CARD_CORNER_RADIUS, ROUNDED_CARD_FACE } from './roundedCard'

describe('ROUNDED_CARD_FACE', () => {
  const position = ROUNDED_CARD_FACE.getAttribute('position')
  const uv = ROUNDED_CARD_FACE.getAttribute('uv')
  const vertices = Array.from({ length: position.count }, (_unused, i) => i)

  it('fills the card but leaves its corners out', () => {
    ROUNDED_CARD_FACE.computeBoundingBox()
    expect(ROUNDED_CARD_FACE.boundingBox!.max.x).toBeCloseTo(0.5)
    expect(ROUNDED_CARD_FACE.boundingBox!.max.y).toBeCloseTo(0.5)
    const [rx, ry] = [CARD_CORNER_RADIUS, CARD_CORNER_RADIUS / CARD_ASPECT]
    for (const i of vertices) {
      const dx = Math.max(Math.abs(position.getX(i)) - (0.5 - rx), 0) / rx
      const dy = Math.max(Math.abs(position.getY(i)) - (0.5 - ry), 0) / ry
      expect(Math.hypot(dx, dy)).toBeLessThanOrEqual(1 + 1e-6)
    }
  })

  it('maps the whole picture onto the card, facing the viewer', () => {
    for (const i of vertices) {
      expect(uv.getX(i)).toBeCloseTo(position.getX(i) + 0.5)
      expect(uv.getY(i)).toBeCloseTo(position.getY(i) + 0.5)
    }
    const [a, b, c] = Array.from(ROUNDED_CARD_FACE.index!.array.slice(0, 3))
    const cross =
      (position.getX(b) - position.getX(a)) * (position.getY(c) - position.getY(a)) -
      (position.getY(b) - position.getY(a)) * (position.getX(c) - position.getX(a))
    expect(cross).toBeGreaterThan(0)
  })

  it('has the corner the CSS cards have', () => {
    const css = readFileSync(
      resolve(dirname(fileURLToPath(import.meta.url)), '../../index.css'),
      'utf8',
    )
    const [, x, y] = /--radius-card: ([\d.]+)% \/ ([\d.]+)%/.exec(css)!
    expect(Number(x) / 100).toBeCloseTo(CARD_CORNER_RADIUS)
    expect(Number(y) / 100).toBeCloseTo(CARD_CORNER_RADIUS / CARD_ASPECT, 3)
  })
})
