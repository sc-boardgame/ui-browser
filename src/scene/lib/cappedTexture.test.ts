// @vitest-environment jsdom
/**
 * cappedTexture.test.ts — the texture size cap.
 *
 * Two halves, and the split is the point. `cappedSize` is arithmetic and is tested exhaustively;
 * `downscaledImage` needs a 2D canvas context, which **jsdom does not implement** (`getContext`
 * returns `null` without the optional `canvas` package, which this repo does not depend on). So the
 * DOM half is tested for the thing that actually matters about it there — the degrade rule: an
 * environment that cannot downscale must still hand back a usable image, never nothing.
 *
 * The real figures under test come from this repo's own committed art (`public/assets/`), so the
 * scenarios are the actual assets rather than round numbers: `markers/special/worker.png` at
 * 6000×9000, and the ~4267² card scans.
 */
import { describe, expect, it } from 'vitest'
import { MAX_TEXTURE_EDGE_PX, TEXTURE_BUDGET, cappedSize, downscaledImage } from './cappedTexture'

/** Bytes an RGBA texture of this size occupies on the GPU, mip chain excluded. */
function gpuBytes(w: number, h: number): number {
  return w * h * 4
}

describe('cappedSize — the arithmetic', () => {
  it('leaves an image already under the cap completely alone', () => {
    expect(cappedSize(512, 512)).toEqual({ width: 512, height: 512, needsDownscale: false })
  })

  it('leaves an image EXACTLY at the cap alone — the bound is inclusive', () => {
    expect(cappedSize(MAX_TEXTURE_EDGE_PX, MAX_TEXTURE_EDGE_PX).needsDownscale).toBe(false)
  })

  it('scales by the LONGEST edge and preserves aspect ratio', () => {
    // The worker marker: 6000x9000, portrait. The long edge lands on the cap; the short edge keeps
    // the 2:3 ratio.
    const s = cappedSize(6000, 9000)
    expect(s).toEqual({ width: 683, height: 1024, needsDownscale: true })
    expect(s.width / s.height).toBeCloseTo(6000 / 9000, 3)
  })

  it('the worker marker drops from ~216 MB of GPU memory to ~2.8 MB', () => {
    // The measured reason this module exists. The figure is not decoration: a phone's whole GPU
    // budget for a tab is smaller than the single texture on the left.
    expect(gpuBytes(6000, 9000) / 1e6).toBeCloseTo(216, 0)
    const s = cappedSize(6000, 9000)
    expect(gpuBytes(s.width, s.height) / 1e6).toBeLessThan(3)
  })

  it('a square card scan drops from ~73 MB to ~4 MB', () => {
    expect(gpuBytes(4267, 4267) / 1e6).toBeCloseTo(72.8, 0)
    const s = cappedSize(4267, 4267)
    expect(s).toEqual({ width: 1024, height: 1024, needsDownscale: true })
    expect(gpuBytes(s.width, s.height) / 1e6).toBeCloseTo(4.2, 1)
  })

  it('a 1024² marker scan — the common case — is untouched, so nothing regresses visually', () => {
    expect(cappedSize(1024, 1024).needsDownscale).toBe(false)
  })

  it('never rounds an edge below 1, however extreme the aspect', () => {
    const s = cappedSize(20000, 3)
    expect(s.needsDownscale).toBe(true)
    expect(s.width).toBe(MAX_TEXTURE_EDGE_PX)
    expect(s.height).toBe(1)
  })

  it.each([
    ['zero', 0, 0],
    ['negative', -100, -100],
    ['NaN', NaN, NaN],
  ])(
    'a %s size is left alone rather than invented — an unmeasured image is not a huge one',
    (_l, w, h) => {
      expect(cappedSize(w, h).needsDownscale).toBe(false)
    },
  )

  it('honours an explicit cap, so a future per-surface cap needs no new function', () => {
    expect(cappedSize(2000, 1000, 500)).toEqual({ width: 500, height: 250, needsDownscale: true })
  })
})

describe('downscaledImage — degrade, never fail', () => {
  it('returns an under-cap image identically (same object, no canvas allocated)', () => {
    const img = { width: 256, height: 256 }
    expect(downscaledImage(img)).toBe(img)
  })

  it('returns the SOURCE where no 2D context exists — jsdom, and any browser with canvas off', () => {
    // The rule this file exists to pin: "could not optimise" must never become "showed nothing".
    // jsdom's `getContext('2d')` is null, so an oversized image comes back untouched and the
    // texture uploads exactly as it did before this module existed.
    expect(document.createElement('canvas').getContext('2d')).toBeNull()
    const huge = { width: 6000, height: 9000 }
    expect(downscaledImage(huge)).toBe(huge)
  })

  it('draws into a correctly-sized canvas where a 2D context IS available', () => {
    // The success path jsdom cannot reach, driven through a stubbed `getContext` — this asserts the
    // SIZE the module asks for and the draw call it makes, which is all of its own logic. It does
    // not, and cannot, assert what the pixels look like.
    const drawn: unknown[][] = []
    const canvas = document.createElement('canvas')
    const realCreate = document.createElement.bind(document)
    const spy = (tag: string) => {
      if (tag !== 'canvas') return realCreate(tag)
      canvas.getContext = (() => ({
        drawImage: (...args: unknown[]) => drawn.push(args),
      })) as unknown as HTMLCanvasElement['getContext']
      return canvas
    }
    document.createElement = spy as typeof document.createElement
    try {
      const out = downscaledImage({ width: 4267, height: 4267 })
      expect(out).toBe(canvas)
      expect(canvas.width).toBe(1024)
      expect(canvas.height).toBe(1024)
      expect(drawn).toHaveLength(1)
      expect(drawn[0]!.slice(1)).toEqual([0, 0, 1024, 1024])
    } finally {
      document.createElement = realCreate as typeof document.createElement
    }
  })
})

describe('the per-surface budgets', () => {
  it('the default is the conservative one — an un-audited call site errs toward too many pixels', () => {
    expect(MAX_TEXTURE_EDGE_PX).toBe(TEXTURE_BUDGET.board)
  })

  it('the full-screen budget clears every committed backdrop, so a backdrop is never downscaled', () => {
    // The regression this row exists for: the first cut capped every caller at 1024, which softened
    // the 1774px-wide combat backdrop on any desktop. The asset is already SMALLER than the surface
    // can show, so the cap has to be a no-op there.
    const widestCommittedBackdrop = 1782 // `public/assets/combat/backdrops`, measured
    expect(TEXTURE_BUDGET.fullscreen).toBeGreaterThanOrEqual(widestCommittedBackdrop)
    expect(cappedSize(1774, 887, TEXTURE_BUDGET.fullscreen).needsDownscale).toBe(false)
  })

  it('the budgets are ordered, and each is a power of two', () => {
    const { fullscreen, board, marker, icon } = TEXTURE_BUDGET
    expect(icon).toBeLessThan(marker)
    expect(marker).toBeLessThan(board)
    expect(board).toBeLessThan(fullscreen)
    for (const b of [fullscreen, board, marker, icon]) expect(Math.log2(b) % 1).toBe(0)
  })

  it('each budget covers its documented surface at a 3x device pixel ratio', () => {
    // The derivation, restated as arithmetic so a future edit to a number has to face it.
    expect(TEXTURE_BUDGET.icon).toBeGreaterThanOrEqual(60 * 3) //  --worker-icon-size-detail
    expect(TEXTURE_BUDGET.marker).toBeGreaterThanOrEqual(110 * 3) // the widest overlay tile
    expect(TEXTURE_BUDGET.board).toBeGreaterThanOrEqual(340 * 3) // an order marker at maximum zoom
  })
})
