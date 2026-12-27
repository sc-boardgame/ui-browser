/** Pure-geometry tests for `buildArtCrop.mjs`. */
import { describe, expect, it } from 'vitest'
import {
  REFERENCE_HEIGHT,
  keyLuminanceToAlpha,
  scaleToHeight,
  straightenTrapezoid,
  workerCutoutAlpha,
  fillHoles,
  largestComponent,
} from './buildArtCrop.mjs'

describe('scaleToHeight', () => {
  it('is a no-op at the reference height', () => {
    expect(scaleToHeight(85, REFERENCE_HEIGHT)).toBe(85)
  })

  it('scales proportionally for a larger actual height (the barracks2.jpg outlier is ~4.17x)', () => {
    expect(scaleToHeight(85, 4267)).toBe(Math.round((85 / 1024) * 4267))
  })
})

describe('keyLuminanceToAlpha', () => {
  it('makes near-black pixels transparent and keeps bright ones opaque', () => {
    const data = Buffer.from([0, 0, 0, 200, 200, 200]) // 2 RGB pixels: black, light gray
    const out = keyLuminanceToAlpha(data, 2, 1, 3, 31)
    expect(out).toHaveLength(2 * 4)
    expect(out[3]).toBe(0) // black pixel's alpha
    expect(out[7]).toBe(255) // light pixel's alpha
    // RGB channels pass through unchanged.
    expect([out[4], out[5], out[6]]).toEqual([200, 200, 200])
  })

  it('accepts an already-4-channel input (alpha channel ignored/overwritten)', () => {
    const data = Buffer.from([10, 10, 10, 99]) // RGBA, dark pixel with a stray non-zero alpha
    const out = keyLuminanceToAlpha(data, 1, 1, 4, 31)
    expect(out[3]).toBe(0)
  })
})

/** A `size`x`size` RGB scan: black field, a bright `token` disc with a dark (art) centre, and a
 *  bright swatch square in the bottom-left corner — the shape of every leader's worker.jpg. */
function workerScan(size: number): Buffer {
  const data = Buffer.alloc(size * size * 3)
  const c = size / 2
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const d = Math.hypot(x - c, y - c)
      let v = 0
      if (d < size * 0.3) v = d < size * 0.08 ? 10 : 200 // dark art inside the token
      if (x < size * 0.1 && y > size * 0.9) v = 220 // print-reference swatch
      data.fill(v, (y * size + x) * 3, (y * size + x) * 3 + 3)
    }
  }
  return data
}

describe('worker silhouette cutout', () => {
  const size = 64
  const alpha = workerCutoutAlpha(workerScan(size), size, size, 3)
  const at = (x: number, y: number) => alpha[y * size + x]

  it('keeps the token opaque, including its dark art (no punched holes)', () => {
    expect(at(32, 32)).toBe(255)
    expect(at(32, 20)).toBe(255)
  })

  it('drops the black field and the print swatch', () => {
    expect(at(1, 1)).toBe(0)
    expect(at(3, 61)).toBe(0)
  })

  it('largestComponent keeps only the biggest blob; fillHoles closes enclosed gaps', () => {
    // 6x6: a ring (8 px, hole in the middle) plus one stray pixel in the far corner
    const m = Uint8Array.from([
      0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 0, 0, 0, 1, 0, 1, 0, 0, 0, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0,
      0, 0, 0, 0, 1,
    ])
    const ring = largestComponent(m, 6, 6)
    expect(ring[35]).toBe(0)
    expect(ring[14]).toBe(0)
    const filled = fillHoles(ring, 6, 6)
    expect(filled[14]).toBe(1)
    expect(filled[0]).toBe(0)
  })
})

describe('straightenTrapezoid', () => {
  // A slanted face with a pure-black inside, on a grey field that must never show.
  const W = 80
  const H = 40
  const quad = { top: 4, bottom: 36, topLeft: 26, topRight: 50, bottomLeft: 10, bottomRight: 74 }
  const data = Buffer.alloc(W * H * 3, 128)
  for (let y = quad.top; y < quad.bottom; y++) {
    const v = (y + 0.5 - quad.top) / (quad.bottom - quad.top)
    const left = quad.topLeft + v * (quad.bottomLeft - quad.topLeft)
    const right = quad.topRight + v * (quad.bottomRight - quad.topRight)
    for (let x = Math.ceil(left - 0.5); x < right - 0.5; x++) {
      const edge = x < left + 4 || x > right - 5 || y < quad.top + 4 || y >= quad.bottom - 4
      const i = (y * W + x) * 3
      data[i] = edge ? 255 : 0
      data[i + 1] = 0
      data[i + 2] = 0
    }
  }
  const out = straightenTrapezoid(data, W, H, 3, quad, 64, 32)
  const at = (x, y) => [...out.subarray((y * 64 + x) * 4, (y * 64 + x) * 4 + 4)]

  it('keeps black art inside the face opaque', () => {
    expect(at(32, 16)).toEqual([0, 0, 0, 255])
  })

  it('fills the picture: the face touches the top and bottom rows and both bottom corners', () => {
    for (const [x, y] of [
      [32, 0],
      [32, 31],
      [1, 31],
      [62, 31],
      [17, 0],
      [46, 0],
    ]) {
      expect(at(x, y)[3], `${x},${y}`).toBe(255)
      expect(at(x, y)[0], `${x},${y}`).toBeGreaterThan(180)
    }
  })

  it('draws a rim in the frame colour under the art, without losing any of it', () => {
    // The same face, but with no frame along its bottom, as Terran and Protoss markers print it.
    const open = Buffer.from(data)
    for (let y = quad.bottom - 4; y < quad.bottom; y++) {
      for (let x = 20; x < 64; x++) open.fill(0, (y * W + x) * 3, (y * W + x) * 3 + 3)
    }
    const plain = straightenTrapezoid(open, W, H, 3, quad, 64, 32)
    const rimmed = straightenTrapezoid(open, W, H, 3, quad, 64, 32, 0.125)
    const red = (tile: Buffer, x: number, y: number) => tile[(y * 64 + x) * 4]
    expect(red(plain, 32, 31)).toBe(0)
    expect(red(rimmed, 32, 31)).toBeGreaterThan(200)
    expect(red(rimmed, 32, 27)).toBe(0)
    expect(rimmed[(31 * 64 + 32) * 4 + 3]).toBe(255)
  })

  it('is transparent outside the slanted sides', () => {
    expect(at(0, 0)[3]).toBe(0)
    expect(at(63, 0)[3]).toBe(0)
    expect(at(13, 0)[3]).toBe(0)
    expect(at(50, 0)[3]).toBe(0)
  })
})
