/** cappedTexture — never upload a texture larger than this app can possibly display. */
import * as THREE from 'three'

/** ## The budgets, and how each number was derived */
export const TEXTURE_BUDGET = {
  /**
   * A surface that fills the viewport. `hud/combat/CombatBackdrop.tsx` is the only one: it is a
   * quad behind the whole combat scene, so its on-screen size is the viewport's. 2048 clears the
   * largest committed backdrop (1774px) outright, which is the point — the asset is *already*
   * smaller than this surface can show, so it must reach the GPU untouched.
   */
  fullscreen: 2048,

  /**
   * Board-scale art: something that can fill a large part of the map at maximum zoom. A planet
   * is the reference — `PLANET_DISC_RADIUS` 3.4 world units across against the 2.91 units of
   * world height visible at `CAMERA_MIN_DISTANCE` (4) through a 40° FOV, i.e. **a planet is
   * wider than the viewport is tall** when fully zoomed in.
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
 * **Idempotent** — a second call sees an image already at or under the cap and does nothing,
 * which matters precisely because `useLoader`'s cache means the same texture object is handed to
 * every render and every consumer.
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
 * Name a smaller one only with the surface's real maximum display size to hand.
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
