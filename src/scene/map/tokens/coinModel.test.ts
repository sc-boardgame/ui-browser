/**
 * Regression test for the invisible-transport-coin bug (root-caused via `OBJLoader.parse()`
 * against the real file): `../assets/main/shared/models/coin8.obj` carries a stray OBJ `l`
 * (line-element) primitive alongside its real `f` faces. three.js's `OBJLoader` reacts to that
 * by emitting the WHOLE object as a single `LineSegments` child with NO `Mesh` at all — so
 * `useTransportModel.ts`'s `firstMeshGeometry` (which only looks for `isMesh` children) silently
 * returned an empty geometry against the byte-copied original, and the coin rendered nothing.
 *
 * `scripts/prep-assets.mjs` now copies `coin8.obj` via `copyObjStrippingLineElements` (which
 * strips every `l` line before writing) instead of a byte copy. This test is the guarantee that
 * fix actually holds:
 *   1. an end-to-end assertion that the REAL asset `prep-assets` emits
 *      (`public/assets/models/coin8.obj`) parses, via the SAME `OBJLoader` the app uses, to an
 *      object containing a `Mesh` with a real (>0) vertex count — this is exactly what would
 *      have failed against the old byte-copied file (it parsed to a `Mesh`-less `LineSegments`
 *      object instead).
 *   2. a unit test of the pure `stripObjLineElements` helper itself against a small fixture,
 *      confirming it removes `l` lines only and leaves every other line untouched.
 */
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js'
// `stripObjLineElements`'s type comes from the co-located `scripts/prep-assets.d.mts` (a plain
// Node script has no other type-checking of its own; that sibling declaration file is what lets
// `tsc -b` resolve this import instead of reporting TS7016).
import { stripObjLineElements } from '../../../../scripts/prep-assets.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const PUBLIC_COIN_OBJ = resolve(__dirname, '..', '..', '..', '..', 'public', 'assets', 'models', 'coin8.obj')

describe('public/assets/models/coin8.obj — parses to a real Mesh (invisible-coin regression)', () => {
  it('contains no OBJ line-element ("l ") primitives', () => {
    const text = readFileSync(PUBLIC_COIN_OBJ, 'utf8')
    const lineElementLines = text
      .split(/\r\n|\r|\n/)
      .filter((line) => line.trim().split(/\s+/)[0] === 'l')
    expect(lineElementLines).toEqual([])
  })

  it('parses (via the same OBJLoader the app uses) to an object with a real Mesh child', () => {
    const text = readFileSync(PUBLIC_COIN_OBJ, 'utf8')
    const parsed = new OBJLoader().parse(text)

    let meshCount = 0
    let positionCount = 0
    parsed.traverse((child) => {
      // `as unknown as` (not a direct `as`) — `THREE.Object3D` and this minimal structural
      // shape don't "sufficiently overlap" per TS's assertion check, even though every real
      // `Mesh` at runtime satisfies it.
      const maybeMesh = child as unknown as THREE_Object3D_Mesh
      if (maybeMesh.isMesh) {
        meshCount += 1
        positionCount = maybeMesh.geometry.attributes.position.count
      }
    })

    // This is exactly the assertion that failed against the old byte-copied file: OBJLoader
    // parsed it as a Mesh-less LineSegments object (meshCount === 0) because of the stray `l`
    // primitive — see this file's header comment.
    expect(meshCount).toBeGreaterThan(0)
    expect(positionCount).toBeGreaterThan(0)
  })
})

describe('stripObjLineElements — pure helper unit test', () => {
  it('removes lines whose first token is exactly "l", keeps everything else untouched', () => {
    const src = [
      '# a comment',
      'o Circle',
      'v 0 0 0',
      'v 1 0 0',
      'vt 0 0',
      'vn 0 1 0',
      'usemtl Spite_mat',
      'f 1/1 2/1 3/1',
      'l 1 2',
      's off',
      '',
    ].join('\n')

    const cleaned = stripObjLineElements(src)
    const lines = cleaned.split('\n')

    expect(lines).not.toContain('l 1 2')
    expect(lines).toContain('# a comment')
    expect(lines).toContain('o Circle')
    expect(lines).toContain('v 0 0 0')
    expect(lines).toContain('v 1 0 0')
    expect(lines).toContain('vt 0 0')
    expect(lines).toContain('vn 0 1 0')
    expect(lines).toContain('usemtl Spite_mat')
    expect(lines).toContain('f 1/1 2/1 3/1')
    expect(lines).toContain('s off')
  })

  it('removes multiple "l" lines and is a no-op when there are none', () => {
    const withTwo = ['f 1 2 3', 'l 1 2', 'f 4 5 6', 'l 2 3'].join('\n')
    expect(stripObjLineElements(withTwo).split('\n')).toEqual(['f 1 2 3', 'f 4 5 6'])

    const withNone = ['f 1 2 3', 'f 4 5 6'].join('\n')
    expect(stripObjLineElements(withNone).split('\n')).toEqual(['f 1 2 3', 'f 4 5 6'])
  })

  it('does not remove a face/vertex line merely because it contains an "l" somewhere', () => {
    // Guard against an overly-broad substring match — only the FIRST token matters.
    const src = ['usemtl leather', 'o CoinShell', 'f 1 2 3'].join('\n')
    const lines = stripObjLineElements(src).split('\n')
    expect(lines).toContain('usemtl leather')
    expect(lines).toContain('o CoinShell')
    expect(lines).toContain('f 1 2 3')
  })
})

// Minimal structural type for the traverse callback above — avoids importing THREE's full
// `Object3D`/`Mesh` types just to narrow `isMesh`/`geometry.attributes.position.count`.
interface THREE_Object3D_Mesh {
  isMesh?: boolean
  geometry: { attributes: { position: { count: number } } }
}
