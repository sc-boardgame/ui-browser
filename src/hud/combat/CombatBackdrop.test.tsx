// @vitest-environment jsdom
/**
 * CombatBackdrop's own test — milestone B.4 (Iteration 8 part one, doc 03 §6.1; doc 07 §3's
 * acceptance list for this milestone).
 *
 * `CombatBackdrop` renders plain R3F intrinsics (`<mesh>`/`<planeGeometry>`) with no
 * `@react-three/fiber` hooks of its own, so — exactly as `hud/common/CardMarker.test.tsx` (the
 * precedent this file follows) documents — a real `<Canvas>`/WebGL context is unnecessary: plain
 * `react-dom` renders each unrecognized lowercase tag as a generic DOM element and serializes
 * array-valued props (`position`, `planeGeometry`'s `args`) as comma-joined attributes, which is
 * enough to assert on every geometric claim this milestone makes.
 *
 * Three acceptance items (doc 07 §3):
 *  1. `textureUrl={null}` renders flat colour and issues NO texture load — proved by spying on
 *     `THREE.TextureLoader.prototype.load` rather than looking for a DOM `<img>`, because
 *     `TextureLoader`'s underlying `ImageLoader` constructs an `Image()` that is never attached to
 *     the React tree even when a load DOES happen — a DOM query would pass vacuously either way.
 *  2. The wall's base (its `z` position — a vertical plane at one `z` has no depth, so `z` IS "the
 *     base") sits behind row 0 at every row count 1..`MAX_RENDERED_ROWS`, against
 *     `rowZ(0, rowCount) - BACKDROP_SETBACK` computed, not a literal.
 *  3. The ground is sized from `table.halfExtentX`, against the table, not a constant.
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  BACKDROP_SETBACK,
  combatSlots,
  MAX_RENDERED_ROWS,
  rowZ,
} from './combatSceneLayout'
import { CombatBackdrop, GROUND_MARGIN } from './CombatBackdrop'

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

describe('CombatBackdrop — the ground is sized from table.halfExtentX (doc 07 §3)', () => {
  it('ground width is 2 * (table.halfExtentX + GROUND_MARGIN)', () => {
    const table = tableWithRowCount(2)
    render(<CombatBackdrop textureUrl={null} table={table} />)
    const ground = planeGeometries()[0]
    const [width] = floats(ground.getAttribute('args'))
    expect(width).toBeCloseTo(2 * (table.halfExtentX + GROUND_MARGIN))
  })

  it('a wider battle (more supporters => larger halfExtentX) gets wider ground, tracking the table', () => {
    const narrow = combatSlots({ rowCount: 2, supportCounts: { viewer: [], opponent: [] } })
    const wide = combatSlots({
      rowCount: 2,
      supportCounts: { viewer: [5, 0], opponent: [] },
    })
    expect(wide.halfExtentX).toBeGreaterThan(narrow.halfExtentX)

    render(<CombatBackdrop textureUrl={null} table={narrow} />)
    const narrowWidth = floats(planeGeometries()[0].getAttribute('args'))[0]
    act(() => root.unmount())

    render(<CombatBackdrop textureUrl={null} table={wide} />)
    const wideWidth = floats(planeGeometries()[0].getAttribute('args'))[0]

    expect(narrowWidth).toBeCloseTo(2 * (narrow.halfExtentX + GROUND_MARGIN))
    expect(wideWidth).toBeCloseTo(2 * (wide.halfExtentX + GROUND_MARGIN))
    expect(wideWidth).toBeGreaterThan(narrowWidth)
  })

  it('the wall shares the ground\'s width, so the two placeholder meshes read as one backdrop', () => {
    const table = tableWithRowCount(3)
    render(<CombatBackdrop textureUrl={null} table={table} />)
    const [groundWidth] = floats(planeGeometries()[0].getAttribute('args'))
    const [wallWidth] = floats(planeGeometries()[1].getAttribute('args'))
    expect(wallWidth).toBeCloseTo(groundWidth)
  })
})
