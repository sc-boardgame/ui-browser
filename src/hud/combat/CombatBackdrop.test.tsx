// @vitest-environment jsdom
/**
 * CombatBackdrop's own test.
 *
 * > **CORRECTION (Iteration 8, single-plane-backdrop task).** B.4's two-mesh model (ground quad +
 * > backdrop wall) and G.3's static full-bleed width are GONE — the maintainer's ask is one plane
 * > carrying the 2D image. The assertions that went with them are not deleted, they are REPLACED,
 * > one for one, by assertions about the invariants that took over their jobs:
 * >
 * > | old assertion | replaced by |
 * > |---|---|
 * > | "renders exactly two meshes (ground, wall)" | **"renders exactly ONE mesh"** — the same structural claim, inverted, so a re-introduced second mesh fails |
 * > | "the wall sits at `rowZ(0, n) - BACKDROP_SETBACK`", every row count | **"the plane sits behind every slot in the table, and behind the whole visible ground plane"**, every row count — the wall's setback existed to keep it behind the far row; that *purpose* is now asserted directly, for every slot rather than for one mesh |
 * > | "the wall shares the ground's width" | dropped with the second mesh; nothing to keep consistent |
 * > | "ground width is independent of `rowCount`/`halfExtentX`" | **width now DEPENDS on both, deliberately** (`distance` grows with row count; the pan-travel term grows with `halfExtentX`) — replaced by the coverage sweep below, which is what those independence tests were proxying for |
 * > | "ground covers the visible width at aspect 0.5…3.0, both pan extremes" (static bound) | **the same sweep, against the LIVE aspect** the component now reads, plus a matching half-HEIGHT claim the old flat-colour ground never needed |
 * > | — (new) | the plane faces the camera exactly; the cover crop never stretches the picture; the plane stays inside the canvas `far` |
 *
 * `@react-three/fiber` is mocked so `useThree(selector)` resolves against a fake `size` the test
 * drives — `CombatDragGhost.test.tsx`'s established shape in this same directory, and the reason a
 * plain-`react-dom` mount still works for a component that now reads the canvas size. Everything
 * else is unchanged: plain `react-dom` renders each unrecognized lowercase tag as a generic DOM
 * element and serializes array-valued props as comma-joined attributes, which is enough to assert
 * every geometric claim below.
 *
 * **Nothing here is a literal.** Every expected position, size and depth is recomputed in the test
 * from `combatSceneLayout.ts`'s own exported camera functions — and the depth/coverage checks are
 * deliberately computed from the RENDERED position (recovering the plane's depth as
 * `|centre - combatCameraPosition(...)|`) rather than by calling `combatBackdropPlane` again, so
 * they cross-check the component against the camera module rather than against themselves.
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

interface FakeSize {
  width: number
  height: number
}
let fakeSize: FakeSize = { width: 1600, height: 900 }

vi.mock('@react-three/fiber', () => ({
  useThree: (selector: (state: { size: FakeSize }) => unknown) => selector({ size: fakeSize }),
}))

import {
  COMBAT_CAMERA_DISTANCE_MAX,
  COMBAT_UNIT_HEIGHT_ALLOWANCE,
  MAX_RENDERED_ROWS,
  combatCameraDistance,
  combatCameraPosition,
  combatCameraTarget,
  combatGroundPoint,
  combatPanLimit,
  combatSlots,
  visibleHalfWidth,
} from './combatSceneLayout'
import { CombatBackdrop } from './CombatBackdrop'
// The pure geometry the component renders — its own module (see `combatBackdropPlane.ts`'s header
// for why), tested HERE, beside the rendered DOM it produces, rather than in a second file that
// would have to re-import the same camera fixtures.
import {
  BACKDROP_FAR_BUDGET,
  BACKDROP_OVERSCAN,
  backdropCoverCrop,
  combatBackdropPlane,
} from './combatBackdropPlane'

/** An aspect wide enough that nothing has to move closer together. */
const ROOMY = 8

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
  return combatSlots({ rowCount, supportCounts: { viewer: [], opponent: [] } }, ROOMY)
}

/** The real camera basis for a given distance, written out independently of the component. */
function cameraBasis(distance: number) {
  const camera = combatCameraPosition(0, distance)
  const target = combatCameraTarget(0)
  const d = Math.hypot(target[0] - camera[0], target[1] - camera[1], target[2] - camera[2])
  const forward: [number, number, number] = [
    (target[0] - camera[0]) / d,
    (target[1] - camera[1]) / d,
    (target[2] - camera[2]) / d,
  ]
  return { camera, forward, d }
}

/** Along-axis depth of a world point — how far it is from the camera, measured along the view
 *  direction. This is THE ordering number for a view-perpendicular backdrop. */
function alongAxisDepth(point: readonly [number, number, number], distance: number): number {
  const { camera, forward } = cameraBasis(distance)
  return (
    (point[0] - camera[0]) * forward[0] +
    (point[1] - camera[1]) * forward[1] +
    (point[2] - camera[2]) * forward[2]
  )
}

/** What the component actually rendered, read back off the DOM. Uses its own throwaway
 *  container/root so it can be called any number of times inside one `it`. */
function rendered(table: ReturnType<typeof tableWithRowCount>, distance: number) {
  const scratch = document.createElement('div')
  document.body.appendChild(scratch)
  const scratchRoot = createRoot(scratch)
  act(() =>
    scratchRoot.render(<CombatBackdrop textureUrl={null} table={table} distance={distance} />),
  )
  const mesh = scratch.querySelector('mesh')!
  const [x, y, z] = floats(mesh.getAttribute('position'))
  const [rotationX] = floats(mesh.getAttribute('rotation'))
  const [width, height] = floats(scratch.querySelector('planegeometry')!.getAttribute('args'))
  act(() => scratchRoot.unmount())
  scratch.remove()
  return { position: [x, y, z] as [number, number, number], rotationX, width, height }
}

beforeEach(() => {
  fakeSize = { width: 1600, height: 900 }
  container = document.createElement('div')
  document.body.appendChild(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  vi.restoreAllMocks()
})

// ---------------------------------------------------------------------------------------------

describe('CombatBackdrop — structure: ONE plane, not two meshes', () => {
  it('renders exactly one mesh, with one planeGeometry and one material', () => {
    render(<CombatBackdrop textureUrl={null} table={tableWithRowCount(2)} distance={9.6} />)
    expect(meshes().length).toBe(1)
    expect(planeGeometries().length).toBe(1)
    expect(meshes()[0].getAttribute('material')).not.toBeNull()
  })

  it.each([0, 1, 2, 3, 5, MAX_RENDERED_ROWS])(
    'rowCount=%i: still exactly one mesh — no row count re-introduces a second (ground/wall) mesh',
    (rowCount) => {
      const table = tableWithRowCount(rowCount)
      render(
        <CombatBackdrop
          textureUrl={null}
          table={table}
          distance={combatCameraDistance(table.rowCount)}
        />,
      )
      expect(meshes().length).toBe(1)
    },
  )

  it('a non-null textureUrl still renders exactly one mesh (the image plane IS the backdrop)', () => {
    render(
      <CombatBackdrop
        textureUrl="/assets/combat/backdrops/desert.png"
        table={tableWithRowCount(3)}
        distance={9.6}
      />,
    )
    expect(meshes().length).toBe(1)
  })
})

// ---------------------------------------------------------------------------------------------

describe('CombatBackdrop — the textureUrl seam (README D5, unchanged by the refactor)', () => {
  it('textureUrl={null}: THREE.TextureLoader.prototype.load is never called — no texture load', () => {
    const loadSpy = vi.spyOn(THREE.TextureLoader.prototype, 'load')
    render(<CombatBackdrop textureUrl={null} table={tableWithRowCount(2)} distance={9.6} />)
    expect(loadSpy).not.toHaveBeenCalled()
  })

  it('a non-null textureUrl calls TextureLoader.load exactly once, with that url', () => {
    const loadSpy = vi.spyOn(THREE.TextureLoader.prototype, 'load')
    const url = '/assets/combat/backdrops/desert.png'
    expect(() =>
      render(<CombatBackdrop textureUrl={url} table={tableWithRowCount(2)} distance={9.6} />),
    ).not.toThrow()
    expect(loadSpy).toHaveBeenCalledTimes(1)
    expect(loadSpy.mock.calls[0][0]).toBe(url)
  })

  it('unmounting after a non-null textureUrl render does not throw (dispose path)', () => {
    render(
      <CombatBackdrop textureUrl="/some/backdrop.png" table={tableWithRowCount(2)} distance={9.6} />,
    )
    expect(() => act(() => root.unmount())).not.toThrow()
  })
})

// ---------------------------------------------------------------------------------------------

describe('CombatBackdrop — the loaded texture (one image, one plane, one Texture)', () => {
  // `TextureLoader.load` never resolves synchronously in jsdom (no network — CardMarker.test.tsx's
  // own established reason). Stubbed here to invoke `onLoad` synchronously with a real
  // `THREE.Texture` the test constructs and keeps a handle to.
  function loadSynchronously(image?: { width: number; height: number }): THREE.Texture {
    const tex = new THREE.Texture()
    if (image) tex.image = image
    vi.spyOn(THREE.TextureLoader.prototype, 'load').mockImplementation(function (
      this: THREE.TextureLoader,
      _url: string,
      onLoad?: (t: THREE.Texture) => void,
    ) {
      onLoad?.(tex as THREE.Texture)
      return tex
    } as unknown as THREE.TextureLoader['load'])
    return tex
  }

  it("sets colorSpace = SRGBColorSpace and anisotropy >= 16 (CardMarker.tsx's own bar)", () => {
    const tex = loadSynchronously()
    render(
      <CombatBackdrop
        textureUrl="/assets/combat/backdrops/desert.png"
        table={tableWithRowCount(2)}
        distance={9.6}
      />,
    )
    expect(tex.colorSpace).toBe(THREE.SRGBColorSpace)
    expect(tex.anisotropy).toBeGreaterThanOrEqual(16)
  })

  it('never clones the loaded texture — one image, one Texture instance, one plane', () => {
    const cloneSpy = vi.spyOn(THREE.Texture.prototype, 'clone')
    loadSynchronously()
    render(
      <CombatBackdrop
        textureUrl="/assets/combat/backdrops/desert.png"
        table={tableWithRowCount(2)}
        distance={9.6}
      />,
    )
    expect(cloneSpy).not.toHaveBeenCalled()
  })

  it('unmounting disposes the loaded texture (no leaked THREE.Texture)', () => {
    const tex = loadSynchronously()
    render(
      <CombatBackdrop
        textureUrl="/assets/combat/backdrops/desert.png"
        table={tableWithRowCount(2)}
        distance={9.6}
      />,
    )
    const disposeSpy = vi.spyOn(tex, 'dispose')
    act(() => root.unmount())
    expect(disposeSpy).toHaveBeenCalledTimes(1)
  })

  // The real art: every file in public/assets/combat/backdrops is ~1778 x 885 (2.01 : 1).
  const ART = { width: 1782, height: 883 }

  it(
    'the loaded texture is cover-cropped to the plane: the sub-rectangle it samples has the ' +
      "IMAGE's aspect once mapped onto the plane, i.e. the picture is never stretched",
    () => {
      const tex = loadSynchronously(ART)
      const table = tableWithRowCount(3)
      const distance = combatCameraDistance(table.rowCount)
      render(<CombatBackdrop textureUrl="/x.png" table={table} distance={distance} />)

      const { width, height } = rendered(table, distance)
      // The sub-rectangle of the IMAGE that gets sampled, measured in image pixels, must have the
      // PLANE's aspect — that is exactly the condition for "stretched onto the plane" to be a
      // no-op scaling rather than a distortion.
      const sampledAspect = (tex.repeat.x * ART.width) / (tex.repeat.y * ART.height)
      expect(sampledAspect).toBeCloseTo(width / height, 6)
      // Exactly one axis is cropped, and the kept band is centred.
      expect(Math.max(tex.repeat.x, tex.repeat.y)).toBeCloseTo(1)
      expect(tex.offset.x).toBeCloseTo((1 - tex.repeat.x) / 2)
      expect(tex.offset.y).toBeCloseTo((1 - tex.repeat.y) / 2)
    },
  )

  it(
    'at every viewport aspect at or below the art\'s own 2.01:1, the FULL image height is shown ' +
      '(repeat.y === 1) — so the painted ground line sits at a fixed fraction of canvas height ' +
      'and never moves under a resize. This is the code half of the horizon claim.',
    () => {
      const table = tableWithRowCount(3)
      const distance = combatCameraDistance(table.rowCount)
      for (const [w, h] of [
        [800, 1200], // 0.67, a tall window
        [1024, 768], // 1.33
        [1280, 800], // 1.6
        [1600, 900], // 1.78
        [1920, 1080], // 1.78
      ]) {
        fakeSize = { width: w, height: h }
        const tex = loadSynchronously(ART)
        const scratch = document.createElement('div')
        document.body.appendChild(scratch)
        const scratchRoot = createRoot(scratch)
        act(() =>
          scratchRoot.render(<CombatBackdrop textureUrl="/x.png" table={table} distance={distance} />),
        )
        expect(tex.repeat.y).toBeCloseTo(1)
        expect(tex.repeat.x).toBeLessThanOrEqual(1)
        act(() => scratchRoot.unmount())
        scratch.remove()
      }
    },
  )
})

// ---------------------------------------------------------------------------------------------

describe('backdropCoverCrop — CSS `background-size: cover`, as a UV transform', () => {
  it('a wider-than-plane image keeps its full height and crops the sides, centred', () => {
    const { repeat, offset } = backdropCoverCrop(2, 1)
    expect(repeat).toEqual([0.5, 1])
    expect(offset).toEqual([0.25, 0])
  })

  it('a taller-than-plane image keeps its full width and crops top/bottom, centred', () => {
    const { repeat, offset } = backdropCoverCrop(1, 2)
    expect(repeat).toEqual([1, 0.5])
    expect(offset).toEqual([0, 0.25])
  })

  it('a matching aspect crops nothing', () => {
    const { repeat, offset } = backdropCoverCrop(1.78, 1.78)
    expect(repeat[0]).toBeCloseTo(1)
    expect(repeat[1]).toBeCloseTo(1)
    expect(offset).toEqual([0, 0])
  })

  it.each([
    [2.0, 1.78],
    [2.0, 0.5],
    [2.0, 3.0],
    [1.0, 1.78],
  ])(
    'imageAspect=%f planeAspect=%f: the sampled slice has the PLANE\'s aspect, so nothing stretches',
    (imageAspect, planeAspect) => {
      const { repeat } = backdropCoverCrop(imageAspect, planeAspect)
      expect((repeat[0] / repeat[1]) * imageAspect).toBeCloseTo(planeAspect, 10)
      expect(repeat[0]).toBeLessThanOrEqual(1)
      expect(repeat[1]).toBeLessThanOrEqual(1)
    },
  )

  it('is TOTAL: a texture with no image (NaN/0 aspect) falls back to no crop, never NaN', () => {
    for (const bad of [NaN, 0, -1, Infinity]) {
      const { repeat, offset } = backdropCoverCrop(bad, 1.78)
      expect(repeat.every(Number.isFinite)).toBe(true)
      expect(offset.every(Number.isFinite)).toBe(true)
      expect(repeat).toEqual([1, 1])
    }
    for (const bad of [NaN, 0, -1]) {
      const { repeat, offset } = backdropCoverCrop(2, bad)
      expect(repeat.every(Number.isFinite)).toBe(true)
      expect(offset.every(Number.isFinite)).toBe(true)
    }
  })
})

// ---------------------------------------------------------------------------------------------

describe('CombatBackdrop — the plane faces the camera exactly', () => {
  it.each([0, 1, 3, 5, MAX_RENDERED_ROWS])(
    'rowCount=%i: the quad\'s normal is antiparallel to the camera forward vector',
    (rowCount) => {
      const table = tableWithRowCount(rowCount)
      const distance = combatCameraDistance(table.rowCount)
      const { rotationX } = rendered(table, distance)
      // A planeGeometry's normal is +Z; rotating it by `rotationX` about X gives this.
      const normal: [number, number, number] = [0, -Math.sin(rotationX), Math.cos(rotationX)]
      const { forward } = cameraBasis(distance)
      const dot = normal[0] * forward[0] + normal[1] * forward[1] + normal[2] * forward[2]
      expect(dot).toBeCloseTo(-1, 10)
    },
  )

  it('the plane centre lies ON the camera\'s view axis (so the image is centred on screen)', () => {
    for (const rowCount of [1, 3, MAX_RENDERED_ROWS]) {
      const table = tableWithRowCount(rowCount)
      const distance = combatCameraDistance(table.rowCount)
      const { position } = rendered(table, distance)
      const { camera, forward } = cameraBasis(distance)
      const depth = alongAxisDepth(position, distance)
      // centre === camera + forward * depth, component-wise.
      for (let i = 0; i < 3; i++) {
        expect(position[i]).toBeCloseTo(camera[i] + forward[i] * depth, 10)
      }
    }
  })

  it('the plane is centred on x = 0 — world-static, so a pan slides the view across it', () => {
    const { position } = rendered(tableWithRowCount(3), combatCameraDistance(3))
    expect(position[0]).toBeCloseTo(0)
  })
})

// ---------------------------------------------------------------------------------------------

describe(
  'CombatBackdrop — depth: units and cards are ALWAYS in front (this replaces the wall-setback ' +
    'assertions, whose whole purpose was to keep the wall behind the far row)',
  () => {
    const rowCounts = Array.from({ length: MAX_RENDERED_ROWS + 1 }, (_, i) => i)

    it.each(rowCounts)(
      'rowCount=%i: EVERY slot in the table — its centre, its footprint corners, and a standing ' +
        'unit\'s full height — is nearer the camera than the plane',
      (rowCount) => {
        const table = tableWithRowCount(rowCount)
        const distance = combatCameraDistance(table.rowCount)
        const { position } = rendered(table, distance)
        const planeDepth = alongAxisDepth(position, distance)
        expect(Number.isFinite(planeDepth)).toBe(true)

        for (const slot of table.slots) {
          for (const sx of [-1, 1]) {
            for (const sz of [-1, 1]) {
              for (const y of [0, COMBAT_UNIT_HEIGHT_ALLOWANCE]) {
                const corner: [number, number, number] = [
                  slot.position[0] + sx * slot.half[0],
                  y,
                  slot.position[2] + sz * slot.half[1],
                ]
                expect(alongAxisDepth(corner, distance)).toBeLessThan(planeDepth)
              }
            }
          }
        }
      },
    )

    // The strongest form of the claim, and the one that also covers the drag ghost (which follows
    // the pointer anywhere on the ground plane, not just onto a slot): the plane sits past the
    // farthest point of the `y = 0` plane the camera can see AT ALL. `combatGroundPoint` is the
    // camera module's own inverse projection, so this is measured against the real camera.
    it.each(rowCounts)(
      'rowCount=%i: the plane is behind the entire VISIBLE ground plane, at every aspect, every ' +
        'canvas corner and both pan extremes — so a drag ghost can never be swallowed by it',
      (rowCount) => {
        const table = tableWithRowCount(rowCount)
        const distance = combatCameraDistance(table.rowCount)
        for (const [w, h] of [
          [800, 1600],
          [1024, 768],
          [1600, 900],
          [2560, 1080],
          [3000, 1000],
        ]) {
          fakeSize = { width: w, height: h }
          const aspect = w / h
          const { position } = rendered(table, distance)
          const planeDepth = alongAxisDepth(position, distance)
          const panLimit = combatPanLimit(table.halfExtentX, aspect, distance)
          for (const panX of [0, panLimit, -panLimit]) {
            // Canvas corners and edge midpoints; y = 0 is the TOP of the canvas, which is the
            // farthest the ground can be.
            for (const cx of [0, 0.5, 1]) {
              for (const cy of [0, 0.25, 0.5, 1]) {
                const ground = combatGroundPoint(cx, cy, aspect, panX, distance)
                expect(alongAxisDepth(ground, distance)).toBeLessThan(planeDepth)
              }
            }
          }
        }
      },
    )
  },
)

// ---------------------------------------------------------------------------------------------

describe('CombatBackdrop — coverage: the plane fills the frame at every aspect, distance and pan', () => {
  const viewports: [number, number][] = [
    [500, 1000], // 0.5  — narrowest the old static bound was swept over
    [600, 800], // 0.75
    [768, 768], // 1.0
    [1024, 768], // 1.33
    [1600, 900], // 1.78
    [2560, 1080], // 2.37 — past 21:9
    [3000, 1000], // 3.0  — the old BACKDROP_MAX_ASPECT, now a live case rather than a bound
  ]
  const rowCounts = Array.from({ length: MAX_RENDERED_ROWS + 1 }, (_, i) => i)

  it.each(rowCounts)(
    'rowCount=%i: half-width >= the visible half-width at the plane\'s own depth PLUS the full pan ' +
      'travel, and half-height >= the visible half-height, at every tested aspect',
    (rowCount) => {
      const table = tableWithRowCount(rowCount)
      const distance = combatCameraDistance(table.rowCount)
      for (const [w, h] of viewports) {
        fakeSize = { width: w, height: h }
        const aspect = w / h
        const { position, width, height } = rendered(table, distance)
        const planeDepth = alongAxisDepth(position, distance)

        // The frustum's own half-extents at the plane's depth — `visibleHalfWidth` is the camera
        // module's own function, and at aspect 1 it is exactly the half-HEIGHT.
        const halfW = visibleHalfWidth(aspect, planeDepth)
        const halfH = visibleHalfWidth(1, planeDepth)
        const panLimit = combatPanLimit(table.halfExtentX, aspect, distance)

        // The window at pan p spans [p - halfW, p + halfW] in world X; the plane is centred on 0.
        for (const panX of [panLimit, -panLimit, 0]) {
          expect(width / 2).toBeGreaterThanOrEqual(panX + halfW)
          expect(-width / 2).toBeLessThanOrEqual(panX - halfW)
        }
        expect(height / 2).toBeGreaterThanOrEqual(halfH)
        // ...and the overscan is real, not accidental — a strictly-larger-than-exact fit.
        expect(height / 2).toBeCloseTo(halfH * BACKDROP_OVERSCAN)
      }
    },
  )

  it(
    'a wide battle at a narrow aspect genuinely engages the pan rail (panLimit > 0), and the ' +
      'plane still covers both pan extremes there',
    () => {
      fakeSize = { width: 500, height: 1000 }
      const aspect = 0.5
      const wide = combatSlots({ rowCount: 2, supportCounts: { viewer: [6, 0], opponent: [] } }, ROOMY)
      const distance = combatCameraDistance(wide.rowCount)
      const panLimit = combatPanLimit(wide.halfExtentX, aspect, distance)
      expect(panLimit).toBeGreaterThan(0)

      const { position, width } = rendered(wide, distance)
      const halfW = visibleHalfWidth(aspect, alongAxisDepth(position, distance))
      for (const panX of [panLimit, -panLimit]) {
        expect(width / 2).toBeGreaterThanOrEqual(panX + halfW)
        expect(-width / 2).toBeLessThanOrEqual(panX - halfW)
      }
    },
  )

  it('the plane grows with the viewport aspect rather than being sized for a fixed worst case', () => {
    const table = tableWithRowCount(3)
    const distance = combatCameraDistance(table.rowCount)
    fakeSize = { width: 1600, height: 900 }
    const narrow = rendered(table, distance)
    fakeSize = { width: 3000, height: 1000 }
    const wide = rendered(table, distance)
    expect(wide.width).toBeGreaterThan(narrow.width)
    // ...but the HEIGHT is aspect-independent, which is what keeps the picture's vertical framing
    // (and therefore its painted ground line) fixed on screen across a resize.
    expect(wide.height).toBeCloseTo(narrow.height)
  })

  it('the plane\'s farthest CORNER stays inside the canvas `far` clip plane, worst case', () => {
    // Worst case: the deepest camera (COMBAT_CAMERA_DISTANCE_MAX, reached at high row counts) and
    // the widest aspect swept above. A plane past `far` is clipped away entirely.
    fakeSize = { width: 3000, height: 1000 }
    const table = combatSlots({
      rowCount: MAX_RENDERED_ROWS,
      supportCounts: { viewer: [6, 6, 6, 6, 6, 6, 6, 6], opponent: [] },
    }, ROOMY)
    const distance = combatCameraDistance(table.rowCount)
    expect(distance).toBe(COMBAT_CAMERA_DISTANCE_MAX)
    const { position, width, height } = rendered(table, distance)
    const depth = alongAxisDepth(position, distance)
    const corner = Math.hypot(depth, width / 2, height / 2)
    expect(corner).toBeLessThan(BACKDROP_FAR_BUDGET)
  })
})

// ---------------------------------------------------------------------------------------------

describe('combatBackdropPlane — TOTAL for every degenerate input (doc 03 §3.4 discipline)', () => {
  it.each([
    ['distance = 0', 0],
    ['distance negative', -5],
    ['distance NaN', NaN],
    ['distance Infinity', Infinity],
  ])('%s: still a finite plane (the camera\'s own safeDistance is inherited)', (_label, distance) => {
    const plane = combatBackdropPlane(distance, 1.78, 2)
    expect(plane.position.every(Number.isFinite)).toBe(true)
    expect(Number.isFinite(plane.rotationX)).toBe(true)
    expect(plane.width).toBeGreaterThan(0)
    expect(plane.height).toBeGreaterThan(0)
    expect(plane.depth).toBeGreaterThan(0)
  })

  it.each([
    ['aspect 0', 0],
    ['aspect negative', -2],
    ['aspect NaN', NaN],
  ])('%s: still a finite plane', (_label, aspect) => {
    const plane = combatBackdropPlane(9.6, aspect, 2)
    expect(plane.width).toBeGreaterThan(0)
    expect(plane.height).toBeGreaterThan(0)
  })

  it('a NaN halfExtentX still yields a finite width', () => {
    expect(Number.isFinite(combatBackdropPlane(9.6, 1.78, NaN).width)).toBe(true)
  })

  it('the degenerate rowCount === 0 table renders a finite plane', () => {
    const table = tableWithRowCount(0)
    expect(table.rowCount).toBe(0)
    render(<CombatBackdrop textureUrl={null} table={table} distance={combatCameraDistance(0)} />)
    const [x, y, z] = floats(meshes()[0].getAttribute('position'))
    expect([x, y, z].every(Number.isFinite)).toBe(true)
    const [w, h] = floats(planeGeometries()[0].getAttribute('args'))
    expect(w).toBeGreaterThan(0)
    expect(h).toBeGreaterThan(0)
  })

  it('a `useThree` mock with no `size` (the repo\'s common shallow stub) does not throw', () => {
    // `size` is read defensively; a bare `{}` degrades to a square frame rather than crashing.
    fakeSize = undefined as unknown as FakeSize
    expect(() =>
      render(<CombatBackdrop textureUrl={null} table={tableWithRowCount(2)} distance={9.6} />),
    ).not.toThrow()
  })
})
