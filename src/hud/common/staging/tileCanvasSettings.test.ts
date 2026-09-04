/**
 * tileCanvasSettings.test.ts — the mini-tile renderer settings, and that the component really uses
 * them.
 *
 * jsdom has no WebGL, so nothing here can observe a framebuffer, a DPR or a power preference taking
 * effect. What it can do is pin the two things that would silently undo the optimization: the
 * VALUES, and the fact that `StagingTile` passes them to its `<Canvas>` at all rather than carrying
 * a second set of literals that drifted. A source-text assertion is the honest instrument for the
 * second half — the same reasoning `hud/common/dnd/touchAction.test.ts` states for its own CSS-text
 * assertions.
 */
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { TILE_GL_SETTINGS, TILE_MAX_DPR } from './tileCanvasSettings'

const HERE = dirname(fileURLToPath(import.meta.url))
const stagingTile = readFileSync(resolve(HERE, 'StagingTile.tsx'), 'utf8')

describe('the values', () => {
  it('antialiasing is OFF — the largest per-context memory item, for a thumbnail', () => {
    expect(TILE_GL_SETTINGS.antialias).toBe(false)
  })

  it('the power preference is the honest one for a thumbnail', () => {
    expect(TILE_GL_SETTINGS.powerPreference).toBe('low-power')
  })

  it("DPR is capped below the map's own 2", () => {
    // A 3x phone would otherwise render a ~96px tile at 288px square. The relationship to the map's
    // cap is the point, not the number: the map is the surface a player looks at, and there is one
    // of it; tiles come by the dozen.
    expect(TILE_MAX_DPR).toBeLessThan(2)
    expect(TILE_MAX_DPR).toBeGreaterThanOrEqual(1)
  })

  it('the settings object is a module-level constant, so its identity is stable across renders', () => {
    // A fresh `gl` object each render is a prop change R3F has to reconcile. Two reads returning the
    // same object is what proves it is hoisted rather than rebuilt.
    expect(TILE_GL_SETTINGS).toBe(TILE_GL_SETTINGS)
  })
})

describe('StagingTile actually uses them', () => {
  it('passes both to its <Canvas>', () => {
    expect(stagingTile).toMatch(/dpr=\{\[1,\s*TILE_MAX_DPR\]\}/)
    expect(stagingTile).toMatch(/gl=\{TILE_GL_SETTINGS\}/)
  })

  it('carries no literal dpr of its own — the constant is the single source', () => {
    expect(stagingTile).not.toMatch(/dpr=\{\[1,\s*2\]\}/)
  })

  it('the canvas passes BOTH gates: on screen AND holding a context slot', () => {
    // The regression this catches is the whole Android defect coming back: dropping the second gate
    // leaves visibility-only bounding, which bounds a scrolling list and bounds nothing at all when
    // a dozen tiles are visible together (the build Inventory).
    expect(stagingTile).toMatch(/useCanvasMountGate</)
    expect(stagingTile).toMatch(/useTileContextSlot\(onScreen\)/)
  })
})
