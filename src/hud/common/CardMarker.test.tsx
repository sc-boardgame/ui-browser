// @vitest-environment jsdom
/**
 * `CardMarker`'s own props test — the C.1 milestone (Iteration 8, doc 05 §2) that moved this
 * component verbatim out of `hud/build/buildModels.tsx` and gave it a `rotationY` prop is required
 * to prove the pre-existing `hud/build/**` suite (which exercises this same component indirectly,
 * through `ModelView`'s `technology` branch) still passes UNTOUCHED, and to cover the one thing
 * that suite never had a reason to: `rotationY` itself.
 *
 * `CardMarker` renders plain R3F intrinsics (`<group>`/`<mesh>`/`<planeGeometry>`) with no
 * `@react-three/fiber` hooks of its own, so — as `hud/build/**`'s existing tests do when they mount
 * `ModelView` through a stubbed `<Canvas>` — a real `<Canvas>`/WebGL context is unnecessary here.
 * Unlike those tests, this file mounts the component directly (no `Canvas` stub needed, since
 * nothing here calls `useThree`/`useFrame`/`useLoader`): plain `react-dom` renders each unrecognized
 * lowercase tag as a generic DOM element and serializes array-valued props (`position`, `rotation`,
 * `planeGeometry`'s `args`) as comma-joined attributes, which is enough to assert on exactly the
 * props this milestone is responsible for. `three`'s own `TextureLoader.load` is async and never
 * resolves synchronously in jsdom (no network), so every assertion below sees the component's
 * INITIAL (pre-texture-load) state deterministically.
 */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { CARD_ASPECT } from './cardGeometry'
import { CardMarker } from './CardMarker'

let container: HTMLDivElement
let root: Root

function render(el: React.ReactElement): void {
  act(() => {
    root = createRoot(container)
    root.render(el)
  })
}

const group = () => container.querySelector('group')
const mesh = () => container.querySelector('mesh')
const planeGeometry = () => container.querySelector('planegeometry')

/** Parses the comma-joined attribute react-dom serializes an array-valued prop into. */
function floats(attr: string | null): number[] {
  return (attr ?? '').split(',').map(Number)
}

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
})

describe('CardMarker — props', () => {
  it('rotationY defaults to 0: the group only carries the fixed ground-lying X rotation', () => {
    render(<CardMarker textureUrl={null} fallbackColor="#123456" />)
    const [x, y, z] = floats(group()!.getAttribute('rotation'))
    expect(x).toBeCloseTo(-Math.PI / 2)
    expect(y).toBe(0)
    expect(z).toBe(0)
  })

  it('a supplied rotationY is applied as the Y component, alongside the same fixed X rotation', () => {
    render(<CardMarker textureUrl={null} fallbackColor="#123456" rotationY={Math.PI} />)
    const [x, y, z] = floats(group()!.getAttribute('rotation'))
    expect(x).toBeCloseTo(-Math.PI / 2)
    expect(y).toBeCloseTo(Math.PI)
    expect(z).toBe(0)
  })

  it('forwards `position` to the group unchanged', () => {
    render(<CardMarker textureUrl={null} fallbackColor="#123456" position={[1, 2, 3]} />)
    const [x, y, z] = floats(group()!.getAttribute('position'))
    expect([x, y, z]).toEqual([1, 2, 3])
  })

  it('`position` is optional — omitting it does not throw and mounts no position attribute', () => {
    render(<CardMarker textureUrl={null} fallbackColor="#123456" />)
    expect(group()!.getAttribute('position')).toBeNull()
  })

  it('a null textureUrl (the fallback-colour degrade path) still mounts a mesh with a material', () => {
    render(<CardMarker textureUrl={null} fallbackColor="#abcdef" />)
    expect(mesh()).not.toBeNull()
    expect(mesh()!.getAttribute('material')).not.toBeNull()
  })

  it('a non-null textureUrl mounts without throwing (texture load is async and unresolved here)', () => {
    expect(() =>
      render(<CardMarker textureUrl="/assets/cards/technology/some/card.jpg" fallbackColor="#abcdef" />),
    ).not.toThrow()
    expect(mesh()).not.toBeNull()
  })

  it('sizes the plane at the PRINTED card aspect before any texture has loaded', () => {
    render(<CardMarker textureUrl={null} fallbackColor="#123456" />)
    const [width, height] = floats(planeGeometry()!.getAttribute('args'))
    // height = width / aspect, and aspect starts at 1 / CARD_ASPECT (see the component's own
    // header) — i.e. height/width settles on CARD_ASPECT itself, independent of the exact
    // `CARD_MARKER_WIDTH` constant, which is not this milestone's to re-derive or re-assert.
    expect(height / width).toBeCloseTo(CARD_ASPECT)
  })
})
