/**
 * cappedTexture — never upload a texture larger than this app can possibly display.
 *
 * ## The measured problem
 *
 * A `THREE.Texture` costs GPU memory in proportion to its PIXELS, not its file size, and the figure
 * is `width * height * 4` bytes (plus ~⅓ again for the mip chain) regardless of how well the source
 * compressed. This repo's committed art is scanned at print resolution:
 *
 * | Asset | Source pixels | On the GPU, uncompressed |
 * |---|---|---|
 * | `markers/special/worker.png` | 6000 × 9000 | **~216 MB** (~288 MB with mips) |
 * | a technology / combat / leadership card scan | ~4267 × 4267 | **~73 MB** each |
 * | a per-leader building or base marker scan | 1024 × 1024 | ~4 MB each |
 *
 * The worker marker's oversized source has been a known limitation since Iteration 3
 * (`docs/design/ui-design/10-known-limitations.md`), recorded there as a *download-size* and
 * *rendering-scale* problem. Its real cost is this one. A desktop GPU absorbs a few hundred MB
 * without complaint, which is why it never showed; a phone does not.
 *
 * This is the missing piece of the Android report *"when holding on a technology card in the
 * inventory and starting drag, the map background / the entire map asset just disappears"*: the
 * drag mounts a `CardMarker` carrying that technology's full card scan, ~73 MB lands on the GPU in
 * one upload, and the browser answers memory pressure the only way it can — by killing a WebGL
 * context, oldest first, which is always the map. `state/webglContextBudget.ts` caps how MANY
 * contexts exist; this caps how much each one may cost.
 *
 * ## The cap
 *
 * Nothing in this app displays a texture above a few hundred CSS pixels: a marker on the board, a
 * thumbnail in a staging tile, a card lying flat on the parking surface. `MAX_TEXTURE_EDGE_PX` is
 * therefore set well above the largest of those and still far below the sources — the worker marker
 * drops from ~216 MB to ~4 MB, a card scan from ~73 MB to ~4 MB, and a 1024² marker scan is
 * untouched because it is already under the cap.
 *
 * The full-resolution art is NOT wasted: the enlarged-card overlay (`hud/common/Card.tsx` →
 * `CardEnlargedOverlay.tsx`) renders card art as a DOM `<img>`, which never becomes a texture and
 * is unaffected by anything here. The cap governs the 3D path only.
 *
 * ## Degrade, never fail
 *
 * Downscaling needs a 2D canvas context. jsdom has none, and neither does a browser with canvas
 * disabled, so `downscaledImage` returns the source image untouched there and the texture uploads
 * exactly as it did before this module existed. An environment that cannot downscale must still get
 * a working texture — "showed nothing" is never an acceptable answer to "could not optimise",
 * which is the same rule `canvasBudget.ts` states for its own observer.
 */
import * as THREE from 'three'

/**
 * ## The budgets, and how each number was derived
 *
 * A single global cap was the first cut and it was wrong in both directions: too generous for an
 * icon, and **too tight for the one full-screen surface in the app**. The combat backdrop is 1774px
 * wide native and fills the combat viewport, so a flat 1024 cap softened it visibly on any desktop
 * — a real quality regression, caught by asking the question this table now answers for every
 * caller: *how many device pixels can this surface actually show?*
 *
 * Each budget is `max CSS px the surface is ever drawn at × 3` (a DPR ceiling that covers every
 * phone; desktops report 2), rounded up to a power of two. A texture at or under its budget is
 * passed through byte-identically, so a budget that is generous costs nothing but bytes — and one
 * that is too tight costs image quality, which is why they are derived rather than guessed.
 */
export const TEXTURE_BUDGET = {
  /**
   * A surface that fills the viewport. `hud/combat/CombatBackdrop.tsx` is the only one: it is a
   * quad behind the whole combat scene, so its on-screen size is the viewport's. 2048 clears the
   * largest committed backdrop (1774px) outright, which is the point — the asset is *already*
   * smaller than this surface can show, so it must reach the GPU untouched.
   */
  fullscreen: 2048,

  /**
   * Board-scale art: something that can fill a large part of the map at maximum zoom. A planet is
   * the reference — `PLANET_DISC_RADIUS` 3.4 world units across against the 2.91 units of world
   * height visible at `CAMERA_MIN_DISTANCE` (4) through a 40° FOV, i.e. **a planet is wider than
   * the viewport is tall** when fully zoomed in. On a 1080p screen at 2× DPR that is >2000 device
   * pixels, so 1024 is already the *floor* here rather than a saving; it is the default because
   * anything on the board that this file cannot bound more tightly belongs in this row.
   */
  board: 1024,

  /**
   * A token or marker sitting on a planet, or a tile in an overlay. Reference:
   * `ROUTE_MARKER_RADIUS` = `PLANET_DISC_RADIUS * 0.16`, so ~0.54 world units across — 19% of the
   * visible world height at maximum zoom, ~200 CSS px on a 1080p screen, ~400 device px at 2×.
   * An overlay tile is smaller still (60–110 CSS px).
   */
  marker: 512,

  /**
   * An icon: a worker badge, a resource disc. `--worker-icon-size-detail` is 60px, the largest of
   * them, and 256 covers 85 CSS px at 3×.
   */
  icon: 256,
} as const

export type TextureBudget = (typeof TEXTURE_BUDGET)[keyof typeof TEXTURE_BUDGET]

/**
 * The default budget for a caller that does not name one — `board`, the conservative choice: it is
 * the largest budget that is not the full-screen special case, so an un-audited call site errs
 * toward too many pixels rather than a soft texture.
 */
export const MAX_TEXTURE_EDGE_PX: number = TEXTURE_BUDGET.board

export interface CappedSize {
  width: number
  height: number
  /** False when the source already fits — the caller must then use the image AS IS, untouched. */
  needsDownscale: boolean
}

/**
 * The size an image of `width` × `height` should be uploaded at. PURE.
 *
 * Preserves aspect ratio, scaling by the longest edge, and never rounds an edge below 1. A
 * degenerate or unknown size (0, negative, `NaN`) reports `needsDownscale: false` rather than
 * inventing a size — an image the browser has not measured is one to leave alone.
 */
export function cappedSize(width: number, height: number, cap = MAX_TEXTURE_EDGE_PX): CappedSize {
  const longest = Math.max(width, height)
  if (!(longest > 0) || longest <= cap) return { width, height, needsDownscale: false }
  const scale = cap / longest
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
    needsDownscale: true,
  }
}

/** What a loaded `THREE.Texture`'s `image` looks like to this module — the two fields it reads, and
 *  the two an `HTMLImageElement`, an `ImageBitmap` and a `<canvas>` all have. */
interface SizedImage {
  width: number
  height: number
}

/**
 * The image a texture should carry: a downscaled canvas when the source exceeds the cap, otherwise
 * the source itself.
 *
 * Returns the source unchanged where no 2D context can be obtained (jsdom, canvas disabled) — see
 * this module's degrade rule.
 */
export function downscaledImage<T extends SizedImage>(
  image: T,
  cap = MAX_TEXTURE_EDGE_PX,
): T | HTMLCanvasElement {
  const size = cappedSize(image.width, image.height, cap)
  if (!size.needsDownscale) return image
  if (typeof document === 'undefined') return image

  const canvas = document.createElement('canvas')
  canvas.width = size.width
  canvas.height = size.height
  const ctx = canvas.getContext('2d')
  if (!ctx) return image

  // `drawImage` accepts every `CanvasImageSource`; the loader only ever hands us one of those, and
  // the structural `SizedImage` type is what keeps this module free of a DOM-shaped signature its
  // pure half does not need.
  ctx.drawImage(image as unknown as CanvasImageSource, 0, 0, size.width, size.height)
  return canvas
}

/**
 * Downscale an already-loaded texture in place, and return it.
 *
 * The half `loadCappedTexture` uses, exposed on its own for the suspense path: `useLoader` owns the
 * load and hands back a finished, globally-cached texture, so the cap has to be applied where the
 * caller already sets `colorSpace`/`anisotropy` on it (`scene/map/tokens/OrderSlots.tsx`).
 * **Idempotent** — a second call sees an image already at or under the cap and does nothing, which
 * matters precisely because `useLoader`'s cache means the same texture object is handed to every
 * render and every consumer.
 */
export function capTextureSize(
  texture: THREE.Texture,
  budget: number = MAX_TEXTURE_EDGE_PX,
): THREE.Texture {
  const image = texture.image as SizedImage | undefined
  if (!image) return texture
  const capped = downscaledImage(image, budget)
  if (capped !== image) {
    // `Texture.image` is typed `HTMLImageElement` by three's own `.d.ts`, but the runtime accepts
    // any `TexImageSource` — a `<canvas>` is the documented way to hand it resized pixels, and
    // three's own `CanvasTexture` does exactly this. The cast is the type definition being narrower
    // than the API, not a claim about the value.
    texture.image = capped as unknown as HTMLImageElement
    texture.needsUpdate = true
  }
  return texture
}

/**
 * Load a texture, downscaled to the cap before it is ever used.
 *
 * A drop-in for the `new THREE.TextureLoader().load(url, onLoad)` pair every texture call site in
 * this repo previously wrote inline — same callback timing (the texture is fully ready when
 * `onLoad` runs), same ownership (the caller still disposes it), one behaviour added.
 *
 * `colorSpace`, `anisotropy` and friends stay the caller's to set, exactly as before: this function
 * decides size and nothing else.
 *
 * `options.budget` names the caller's surface from {@link TEXTURE_BUDGET}. Omitting it takes
 * `board` — the conservative default, so a new call site errs toward too many pixels rather than a
 * soft texture. Name a smaller one only with the surface's real maximum display size to hand.
 */
export function loadCappedTexture(
  url: string,
  onLoad: (texture: THREE.Texture) => void,
  options?: { budget?: number; onError?: (err: unknown) => void },
): void {
  new THREE.TextureLoader().load(
    url,
    (texture) => onLoad(capTextureSize(texture, options?.budget)),
    undefined,
    options?.onError,
  )
}
