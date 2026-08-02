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
import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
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
  vi.restoreAllMocks()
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

describe('CardMarker — `width` prop [Iteration 8, C.2 live-smoke fix]', () => {
  it('omitting `width` keeps the pre-existing behaviour — every buildModels.tsx call site is unaffected', () => {
    render(<CardMarker textureUrl={null} fallbackColor="#123456" />)
    const [widthNoProp] = floats(planeGeometry()!.getAttribute('args'))

    act(() => root.unmount())
    render(<CardMarker textureUrl={null} fallbackColor="#123456" width={undefined} />)
    const [widthExplicitUndefined] = floats(planeGeometry()!.getAttribute('args'))

    expect(widthExplicitUndefined).toBe(widthNoProp)
  })

  it('a supplied `width` overrides the plane width, and height stays proportional (aspect unchanged)', () => {
    render(<CardMarker textureUrl={null} fallbackColor="#123456" width={1.234} />)
    const [width, height] = floats(planeGeometry()!.getAttribute('args'))
    expect(width).toBeCloseTo(1.234)
    expect(height / width).toBeCloseTo(CARD_ASPECT)
  })

  it('a real 1354x2089 combat-card texture resolves to height/width === CARD_ASPECT — the "texture-aspect path" hypothesis does not reproduce', () => {
    // C.2's live-smoke investigation: fed the ACTUAL on-disk combat-card image dimensions through
    // the same `useState(1 / CARD_ASPECT)` -> `height = width / aspect` path this component uses,
    // to check a hypothesized second bug (doc 03 §3.1's CORRECTION 3) independent of the `width`
    // prop above. It does not reproduce: the formula is correct once fed a correctly-shaped image.
    const loadSpy = vi
      .spyOn(THREE.TextureLoader.prototype, 'load')
      .mockImplementation(function (this: THREE.TextureLoader, _url, onLoad) {
        const tex = new THREE.Texture<HTMLImageElement>()
        Object.assign(tex, { image: { width: 1354, height: 2089 } as HTMLImageElement })
        onLoad?.(tex)
        return tex
      })
    render(<CardMarker textureUrl="/assets/cards/combat/0.jpg" fallbackColor="#123456" width={2} />)
    const [width, height] = floats(planeGeometry()!.getAttribute('args'))
    expect(width).toBeCloseTo(2)
    expect(height / width).toBeCloseTo(CARD_ASPECT, 3)
    loadSpy.mockRestore()
  })
})

describe('CardMarker — loaded-texture parameters (live-verification fix: the combat viewport\'s ' +
  'placed cards banded/moiréd at its shallow 34° camera; see the component header)', () => {
  // `TextureLoader.load` never resolves synchronously in jsdom (no network — see this file's own
  // header), so every test above sees only the PRE-load state. Here the load is driven by hand:
  // `THREE.TextureLoader.prototype.load` is stubbed to invoke `onLoad` synchronously with a texture
  // object the test itself constructs and keeps a reference to, so the assertions below read the
  // SAME object CardMarker's effect mutated — sidestepping the fact that a plain-`react-dom` `<mesh
  // material={...}>` attribute serializes an object prop to an opaque `"[object Object]"` string,
  // never the object itself (see `mesh()`'s existing null-check-only assertions above).
  function loadSynchronously(): THREE.Texture<HTMLImageElement> {
    const tex = new THREE.Texture() as THREE.Texture<HTMLImageElement>
    tex.image = { width: 1354, height: 2089 } as HTMLImageElement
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

  it('sets a generous anisotropy (>= 16) — GENEROUS on purpose: WebGLTextures.js clamps ' +
    '`Math.min(texture.anisotropy, capabilities.getMaxAnisotropy())` at apply time, inside the ' +
    'renderer, so this produces the identical rendered result a live `gl.capabilities.' +
    'getMaxAnisotropy()` query would, on every device, without the `useThree`-outside-`<Canvas>` ' +
    'hazard a live query would need to be guarded against here', () => {
    const tex = loadSynchronously()
    render(<CardMarker textureUrl="/assets/cards/technology/some/card.jpg" fallbackColor="#abcdef" />)
    expect(tex.anisotropy).toBeGreaterThanOrEqual(16)
  })

  it('sets colorSpace = SRGBColorSpace on the loaded texture (a colour map, not data)', () => {
    const tex = loadSynchronously()
    render(<CardMarker textureUrl="/assets/cards/technology/some/card.jpg" fallbackColor="#abcdef" />)
    expect(tex.colorSpace).toBe(THREE.SRGBColorSpace)
  })

  it('leaves mipmap generation and filtering at THREE.Texture\'s own correct defaults — never ' +
    'touched, because they were never the bug (generateMipmaps=true, minFilter=' +
    'LinearMipmapLinearFilter, magFilter=LinearFilter are already right for a colour map)', () => {
    const tex = loadSynchronously()
    render(<CardMarker textureUrl="/assets/cards/technology/some/card.jpg" fallbackColor="#abcdef" />)
    expect(tex.generateMipmaps).toBe(true)
    expect(tex.minFilter).toBe(THREE.LinearMipmapLinearFilter)
    expect(tex.magFilter).toBe(THREE.LinearFilter)
  })

  it('needsUpdate is already true after TextureLoader.load\'s own onLoad hand-off — nothing in ' +
    'CardMarker needs to (or does) set it again', () => {
    const tex = loadSynchronously()
    // `THREE.Texture#needsUpdate` is write-only (its setter bumps `.version` and there is no
    // getter — `node_modules/three/src/textures/Texture.js`), so `.version` is what is actually
    // observable here. `TextureLoader.load` itself sets `texture.needsUpdate = true` before
    // calling `onLoad` (`TextureLoader.js`) — reproduced here since the mock above replaces
    // `load` wholesale and would otherwise silently drop that real behaviour.
    tex.needsUpdate = true
    expect(tex.version).toBe(1)
    render(<CardMarker textureUrl="/assets/cards/technology/some/card.jpg" fallbackColor="#abcdef" />)
    // Still 1: CardMarker never touches `tex.needsUpdate` itself (only `material.needsUpdate`),
    // which is correct — a texture whose `.image` already changed needs no second bump.
    expect(tex.version).toBe(1)
  })
})
