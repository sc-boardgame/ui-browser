// @vitest-environment jsdom
/**
 * CombatBackdrop's own test — milestone B.4 (Iteration 8 part one, doc 03 §6.1; doc 07 §3's
 * acceptance list for this milestone), extended by Iteration 8 wave 2's **G.3** (item 5 — the
 * backdrop fills the viewport, doc 10 §2.5) for the full-bleed width.
 *
 * `CombatBackdrop` renders plain R3F intrinsics (`<mesh>`/`<planeGeometry>`) with no
 * `@react-three/fiber` hooks of its own, so — exactly as `hud/common/CardMarker.test.tsx` (the
 * precedent this file follows) documents — a real `<Canvas>`/WebGL context is unnecessary: plain
 * `react-dom` renders each unrecognized lowercase tag as a generic DOM element and serializes
 * array-valued props (`position`, `planeGeometry`'s `args`) as comma-joined attributes, which is
 * enough to assert on every geometric claim this milestone makes.
 *
 * Acceptance items (doc 07 §3 for B.4, doc 10 §2.5 for G.3):
 *  1. `textureUrl={null}` renders flat colour and issues NO texture load — proved by spying on
 *     `THREE.TextureLoader.prototype.load` rather than looking for a DOM `<img>`, because
 *     `TextureLoader`'s underlying `ImageLoader` constructs an `Image()` that is never attached to
 *     the React tree even when a load DOES happen — a DOM query would pass vacuously either way.
 *  2. The wall's base (its `z` position — a vertical plane at one `z` has no depth, so `z` IS "the
 *     base") sits behind row 0 at every row count 1..`MAX_RENDERED_ROWS`, against
 *     `rowZ(0, rowCount) - BACKDROP_SETBACK` computed, not a literal. Item 5 is about extent, not
 *     placement, so this must hold completely unmodified.
 *  3. (G.3) The ground/wall width is independent of `table.rowCount`/`table.halfExtentX` for every
 *     battle the fixture can produce, and covers the visible width at every aspect 0.5…3.0, at both
 *     pan extremes, and at every row count — all computed live against `visibleHalfWidth`/
 *     `combatPanLimit`, never a literal. A pathological `halfExtentX` beyond the viewport-derived
 *     floor still widens the ground (the `Math.max` in `CombatBackdrop.tsx` is exercised both ways).
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  BACKDROP_SETBACK,
  combatPanLimit,
  combatSlots,
  COMBAT_CAMERA_DISTANCE_MAX,
  MAX_RENDERED_ROWS,
  rowZ,
  visibleHalfWidth,
} from './combatSceneLayout'
import { BACKDROP_MAX_ASPECT, CombatBackdrop, GROUND_MARGIN } from './CombatBackdrop'

let container: HTMLDivElement
let root: Root

function render(el: React.ReactElement): void {
  act(() => {
    root = createRoot(container)
    root.render(el)
  })
}

const meshes = () => container.querySelectorAll('mesh')
const planeGeometries = () => container.querySelectorAll('planegeometry')

/** Parses the comma-joined attribute react-dom serializes an array-valued prop into. */
function floats(attr: string | null): number[] {
  return (attr ?? '').split(',').map(Number)
}

function tableWithRowCount(rowCount: number) {
  return combatSlots({ rowCount, supportCounts: { viewer: [], opponent: [] } })
}

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  vi.restoreAllMocks()
})

describe('CombatBackdrop — structure', () => {
  it('renders exactly two meshes (ground, wall), each with a planeGeometry and a material', () => {
    render(<CombatBackdrop textureUrl={null} table={tableWithRowCount(2)} />)
    expect(meshes().length).toBe(2)
    expect(planeGeometries().length).toBe(2)
    for (const m of meshes()) {
      expect(m.getAttribute('material')).not.toBeNull()
    }
  })
})

describe('CombatBackdrop — the textureUrl seam (doc 07 §3, README D5)', () => {
  it('textureUrl={null}: THREE.TextureLoader.prototype.load is never called — no texture load', () => {
    const loadSpy = vi.spyOn(THREE.TextureLoader.prototype, 'load')
    render(<CombatBackdrop textureUrl={null} table={tableWithRowCount(2)} />)
    expect(loadSpy).not.toHaveBeenCalled()
  })

  it('a non-null textureUrl calls TextureLoader.load exactly once, with that url', () => {
    const loadSpy = vi.spyOn(THREE.TextureLoader.prototype, 'load')
    const url = '/assets/combat/backdrops/tarsonis.jpg'
    expect(() => render(<CombatBackdrop textureUrl={url} table={tableWithRowCount(2)} />)).not.toThrow()
    expect(loadSpy).toHaveBeenCalledTimes(1)
    expect(loadSpy.mock.calls[0][0]).toBe(url)
  })

  it('unmounting after a non-null textureUrl render does not throw (dispose path)', () => {
    render(<CombatBackdrop textureUrl="/some/backdrop.jpg" table={tableWithRowCount(2)} />)
    expect(() => act(() => root.unmount())).not.toThrow()
  })
})

describe(
  'CombatBackdrop — the wall\'s loaded texture (Iteration 8, real-backdrop-art task; the ground ' +
    'stays untextured — see the file header, "Which mesh gets the texture")',
  () => {
    // `TextureLoader.load` never resolves synchronously in jsdom (no network — CardMarker.test.tsx's
    // own established reason). Stubbed here to invoke `onLoad` synchronously with a real
    // `THREE.Texture` the test constructs and keeps a handle to, mirroring CardMarker.test.tsx's
    // `loadSynchronously` helper verbatim in shape.
    function loadSynchronously(): THREE.Texture<HTMLImageElement> {
      const tex = new THREE.Texture() as THREE.Texture<HTMLImageElement>
      vi.spyOn(THREE.TextureLoader.prototype, 'load').mockImplementation(function (
        this: THREE.TextureLoader,
        _url: string,
        onLoad?: (t: THREE.Texture<HTMLImageElement>) => void,
      ) {
        onLoad?.(tex)
        return tex
      })
      return tex
    }

    it('sets colorSpace = SRGBColorSpace and anisotropy >= 16 on the loaded texture (CardMarker.tsx\'s own bar)', () => {
      const tex = loadSynchronously()
      render(<CombatBackdrop textureUrl="/assets/combat/backdrops/desert.png" table={tableWithRowCount(2)} />)
      expect(tex.colorSpace).toBe(THREE.SRGBColorSpace)
      expect(tex.anisotropy).toBeGreaterThanOrEqual(16)
    })

    it('never clones the loaded texture — one image, one Texture instance, one object (the wall)', () => {
      const cloneSpy = vi.spyOn(THREE.Texture.prototype, 'clone')
      loadSynchronously()
      render(<CombatBackdrop textureUrl="/assets/combat/backdrops/desert.png" table={tableWithRowCount(2)} />)
      expect(cloneSpy).not.toHaveBeenCalled()
    })

    it('unmounting disposes the loaded texture (no leaked THREE.Texture)', () => {
      const tex = loadSynchronously()
      render(<CombatBackdrop textureUrl="/assets/combat/backdrops/desert.png" table={tableWithRowCount(2)} />)
      const disposeSpy = vi.spyOn(tex, 'dispose')
      act(() => root.unmount())
      expect(disposeSpy).toHaveBeenCalledTimes(1)
    })
  },
)

describe('CombatBackdrop — the wall base (doc 07 §3)', () => {
  it.each(Array.from({ length: MAX_RENDERED_ROWS }, (_, i) => i + 1))(
    'rowCount=%i: the wall sits at rowZ(0, rowCount) - BACKDROP_SETBACK',
    (rowCount) => {
      const table = tableWithRowCount(rowCount)
      render(<CombatBackdrop textureUrl={null} table={table} />)
      const wall = meshes()[1]
      const [, , z] = floats(wall.getAttribute('position'))
      expect(z).toBeCloseTo(rowZ(0, table.rowCount) - BACKDROP_SETBACK)
    },
  )

  it('the degenerate rowCount===0 table still positions the wall at a finite, computed z', () => {
    const table = tableWithRowCount(0)
    expect(table.rowCount).toBe(0)
    render(<CombatBackdrop textureUrl={null} table={table} />)
    const wall = meshes()[1]
    const [, , z] = floats(wall.getAttribute('position'))
    expect(Number.isFinite(z)).toBe(true)
    expect(z).toBeCloseTo(rowZ(0, 0) - BACKDROP_SETBACK)
  })
})

describe('CombatBackdrop — full-bleed width (Iteration 8 wave 2, item 5, milestone G.3)', () => {
  /**
   * Half-width the component actually rendered, read back off the ground's own planeGeometry.
   * Uses its own throwaway container/root rather than the shared `container`/`root` above, so it
   * can be called any number of times within one `it` without disturbing the outer
   * `beforeEach`/`afterEach` cleanup (which owns exactly one render per test elsewhere in this
   * file).
   */
  function renderedHalfWidth(table: ReturnType<typeof tableWithRowCount>): number {
    const scratch = document.createElement('div')
    document.body.appendChild(scratch)
    const scratchRoot = createRoot(scratch)
    act(() => scratchRoot.render(<CombatBackdrop textureUrl={null} table={table} />))
    const [width] = floats(
      scratch.querySelector('planegeometry')!.getAttribute('args'),
    )
    act(() => scratchRoot.unmount())
    scratch.remove()
    return width / 2
  }

  it(
    'ground width is independent of table.rowCount, for every row count the fixture can produce',
    () => {
      const widths = Array.from({ length: MAX_RENDERED_ROWS + 1 }, (_, rowCount) =>
        renderedHalfWidth(tableWithRowCount(rowCount)),
      )
      for (const w of widths) expect(w).toBeCloseTo(widths[0])
    },
  )

  it(
    "ground width is independent of table.halfExtentX for a realistic wide battle " +
      '(more supporters => larger halfExtentX does NOT widen the ground)',
    () => {
      const narrow = combatSlots({ rowCount: 2, supportCounts: { viewer: [], opponent: [] } })
      const wide = combatSlots({ rowCount: 2, supportCounts: { viewer: [8, 0], opponent: [] } })
      expect(wide.halfExtentX).toBeGreaterThan(narrow.halfExtentX)

      // A violating implementation (today's, pre-G.3, which scales width with halfExtentX) would
      // fail this: the two widths would differ.
      expect(renderedHalfWidth(wide)).toBeCloseTo(renderedHalfWidth(narrow))
    },
  )

  it(
    'a pathological halfExtentX larger than the viewport-derived floor still widens the ground ' +
      '(both branches of the Math.max are exercised)',
    () => {
      const normal = tableWithRowCount(2)
      // Enough supporters that table.halfExtentX + GROUND_MARGIN exceeds the viewport-derived
      // floor, visibleHalfWidth(BACKDROP_MAX_ASPECT, COMBAT_CAMERA_DISTANCE_MAX) + COMBAT_PAN_MARGIN.
      const pathological = combatSlots({
        rowCount: 2,
        supportCounts: { viewer: [200, 0], opponent: [] },
      })
      const floor = visibleHalfWidth(BACKDROP_MAX_ASPECT, COMBAT_CAMERA_DISTANCE_MAX)
      expect(pathological.halfExtentX + GROUND_MARGIN).toBeGreaterThan(floor)

      const normalHalfWidth = renderedHalfWidth(normal)
      const pathologicalHalfWidth = renderedHalfWidth(pathological)
      expect(pathologicalHalfWidth).toBeGreaterThan(normalHalfWidth)
      expect(pathologicalHalfWidth).toBeCloseTo(pathological.halfExtentX + GROUND_MARGIN)
    },
  )

  it('ground width strictly exceeds a 21:9 display\'s visible width at maximum camera distance', () => {
    const halfWidth = renderedHalfWidth(tableWithRowCount(2))
    expect(halfWidth).toBeGreaterThan(visibleHalfWidth(2.33, COMBAT_CAMERA_DISTANCE_MAX))
  })

  it('the wall shares the ground\'s width, so the two placeholder meshes read as one backdrop', () => {
    const table = tableWithRowCount(3)
    render(<CombatBackdrop textureUrl={null} table={table} />)
    const [groundWidth] = floats(planeGeometries()[0].getAttribute('args'))
    const [wallWidth] = floats(planeGeometries()[1].getAttribute('args'))
    expect(wallWidth).toBeCloseTo(groundWidth)
  })

  // The camera can appear at any aspect 0.5..3.0 (user resize), any row count's own distance
  // (bounded by COMBAT_CAMERA_DISTANCE_MAX), and any pan up to combatPanLimit in EITHER direction.
  // The ground, centred on x = 0 with the rendered halfWidth, must cover the visible window
  // [panX - v, panX + v] (v = visibleHalfWidth(aspect, distance)) at every combination — asserted
  // against the real geometry functions, never a literal.
  const aspects = [0.5, 0.75, 1.0, 1.33, 1.78, 2.33, 3.0]
  const rowCounts = Array.from({ length: MAX_RENDERED_ROWS + 1 }, (_, i) => i)

  it.each(rowCounts)(
    'rowCount=%i: the ground covers the visible width at every tested aspect and both pan extremes',
    (rowCount) => {
      const table = tableWithRowCount(rowCount)
      const halfWidth = renderedHalfWidth(table)
      for (const aspect of aspects) {
        // combatCameraDistance is not imported here (frozen module — this file only reads exports
        // it already imports); COMBAT_CAMERA_DISTANCE_MAX is itself the worst case any actual
        // per-row distance is bounded by, so testing against it is at least as strict.
        const v = visibleHalfWidth(aspect, COMBAT_CAMERA_DISTANCE_MAX)
        const panLimit = combatPanLimit(table.halfExtentX, aspect, COMBAT_CAMERA_DISTANCE_MAX)
        for (const panX of [panLimit, -panLimit]) {
          expect(halfWidth).toBeGreaterThanOrEqual(panX + v)
          expect(-halfWidth).toBeLessThanOrEqual(panX - v)
        }
      }
    },
  )

  it(
    'a wide battle at a narrow aspect genuinely engages the pan rail (panLimit > 0), and the ' +
      'ground still covers both pan extremes there — the sweep above alone never forces panLimit ' +
      'off zero, so this pins the case explicitly',
    () => {
      const wide = combatSlots({ rowCount: 2, supportCounts: { viewer: [6, 0], opponent: [] } })
      const aspect = 0.5
      const v = visibleHalfWidth(aspect, COMBAT_CAMERA_DISTANCE_MAX)
      const panLimit = combatPanLimit(wide.halfExtentX, aspect, COMBAT_CAMERA_DISTANCE_MAX)
      expect(panLimit).toBeGreaterThan(0)

      const halfWidth = renderedHalfWidth(wide)
      for (const panX of [panLimit, -panLimit]) {
        expect(halfWidth).toBeGreaterThanOrEqual(panX + v)
        expect(-halfWidth).toBeLessThanOrEqual(panX - v)
      }
    },
  )
})
