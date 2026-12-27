/**
 * Pure geometry for turning the building-modal's marker SCANS (physical, two-sided cardboard
 * tokens photographed front+back in one JPG) into front-face-only, background-keyed icons.
 */

// --- shared scale (every row/pixel constant below is defined at this reference height) ---

/**
 * The height every row-based constant in this module is measured against. Real images are scaled
 * to/from this via `scaleToHeight`.
 */
export const REFERENCE_HEIGHT = 1024

/** `referencePixels` (a count measured against `REFERENCE_HEIGHT`) -> the equivalent pixel count
 *  for an image whose actual height is `actualHeight`. Pure, total, never throws. */
export function scaleToHeight(referencePixels, actualHeight) {
  return Math.round((referencePixels / REFERENCE_HEIGHT) * actualHeight)
}

// --- luminance ---

/** Standard Rec.601 luma weights — the same "how bright is this pixel" formula used to
 *  decide which pixels key to transparent alpha. */
export function luminance(r, g, b) {
  return 0.299 * r + 0.587 * g + 0.114 * b
}

/**
 * Key near-black pixels to transparent alpha. Pure buffer transform: takes a raw RGB(A) buffer
 * and a threshold, returns a NEW RGBA buffer — never touches sharp/disk.
 */
export function keyLuminanceToAlpha(data, width, height, channels, threshold) {
  const out = Buffer.alloc(width * height * 4)
  for (let i = 0; i < width * height; i++) {
    const srcIdx = i * channels
    const dstIdx = i * 4
    const r = data[srcIdx]
    const g = data[srcIdx + 1]
    const b = data[srcIdx + 2]
    out[dstIdx] = r
    out[dstIdx + 1] = g
    out[dstIdx + 2] = b
    out[dstIdx + 3] = luminance(r, g, b) < threshold ? 0 : 255
  }
  return out
}

// worker icon size ---

/** Fit-inside box. */
export const WORKER_ICON_MAX_SIZE = 256

// worker icon cutout (replaces the plain luminance key for the worker icon) ---

/** Luminance above which a worker-scan pixel counts as token rather than black field. */
export const WORKER_SILHOUETTE_THRESHOLD = 40
/** Square radius (px at the 1024 reference) of the closing that bridges dark notches on the rim. */
export const WORKER_CLOSE_RADIUS = 6
/** Pixels shaved off the silhouette's rim to drop the JPEG's dark halo before feathering. */
export const WORKER_RIM_SHAVE = 2
/** Leaders whose scanned token has worn, pale-grey cardboard on its rim (tassadar's top edge),
 *  which the silhouette would otherwise keep as an off-colour flap. */
export const WORKER_PEEL_GREY_RIM = new Set(['tassadar'])
/** `max(rgb) - min(rgb)` below which a rim pixel counts as grey cardboard rather than faction ink. */
export const WORKER_GREY_RIM_SATURATION = 60

/** Separable square dilation (`radius` px, Chebyshev); outside the image counts as 0. */
export function dilateMask(mask, width, height, radius) {
  const tmp = new Uint8Array(width * height)
  const out = new Uint8Array(width * height)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let v = 0
      for (let dx = -radius; dx <= radius && !v; dx++) {
        const xx = x + dx
        if (xx >= 0 && xx < width && mask[y * width + xx]) v = 1
      }
      tmp[y * width + x] = v
    }
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let v = 0
      for (let dy = -radius; dy <= radius && !v; dy++) {
        const yy = y + dy
        if (yy >= 0 && yy < height && tmp[yy * width + x]) v = 1
      }
      out[y * width + x] = v
    }
  }
  return out
}

/** Separable square erosion (`radius` px); outside the image counts as 0, so it erodes too. */
export function erodeMask(mask, width, height, radius) {
  const inv = new Uint8Array(width * height)
  for (let i = 0; i < inv.length; i++) inv[i] = mask[i] ? 0 : 1
  // pad: a pixel within `radius` of the border is eroded (outside counts as background)
  const grown = dilateMask(inv, width, height, radius)
  const out = new Uint8Array(width * height)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const nearBorder = x < radius || y < radius || x >= width - radius || y >= height - radius
      out[y * width + x] = !grown[y * width + x] && !nearBorder ? 1 : 0
    }
  }
  return out
}

/** Label `mask`'s connected components (8-connected); returns `{ labels, sizes }`, `sizes[0]`
 *  unused, label 0 = background. */
function labelComponents(mask, width, height) {
  const labels = new Int32Array(width * height)
  const sizes = [0]
  const stack = []
  for (let start = 0; start < mask.length; start++) {
    if (!mask[start] || labels[start]) continue
    const label = sizes.length
    let size = 0
    labels[start] = label
    stack.push(start)
    while (stack.length) {
      const i = stack.pop()
      size++
      const x = i % width
      const y = (i - x) / width
      for (let dy = -1; dy <= 1; dy++) {
        const yy = y + dy
        if (yy < 0 || yy >= height) continue
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx
          if (xx < 0 || xx >= width) continue
          const j = yy * width + xx
          if (mask[j] && !labels[j]) {
            labels[j] = label
            stack.push(j)
          }
        }
      }
    }
    sizes.push(size)
  }
  return { labels, sizes }
}

/** Keep only `mask`'s largest connected component (drops the print swatch and stray specks). */
export function largestComponent(mask, width, height) {
  const { labels, sizes } = labelComponents(mask, width, height)
  let best = 0
  for (let l = 1; l < sizes.length; l++) if (best === 0 || sizes[l] > sizes[best]) best = l
  const out = new Uint8Array(width * height)
  if (best === 0) return out
  for (let i = 0; i < out.length; i++) out[i] = labels[i] === best ? 1 : 0
  return out
}

/** Fill every hole in `mask`: any 0-pixel not 4-connected to the image border becomes 1. */
export function fillHoles(mask, width, height) {
  const outside = new Uint8Array(width * height)
  const stack = []
  const seed = (i) => {
    if (!mask[i] && !outside[i]) {
      outside[i] = 1
      stack.push(i)
    }
  }
  for (let x = 0; x < width; x++) {
    seed(x)
    seed((height - 1) * width + x)
  }
  for (let y = 0; y < height; y++) {
    seed(y * width)
    seed(y * width + width - 1)
  }
  while (stack.length) {
    const i = stack.pop()
    const x = i % width
    if (x > 0) seed(i - 1)
    if (x < width - 1) seed(i + 1)
    if (i >= width) seed(i - width)
    if (i < (height - 1) * width) seed(i + width)
  }
  const out = new Uint8Array(width * height)
  for (let i = 0; i < out.length; i++) out[i] = outside[i] ? 0 : 1
  return out
}

/** Drop pale-grey regions of `mask` that touch its outside rim (worn cardboard), then re-tidy. */
function peelGreyRim(mask, data, width, height, channels) {
  const grey = new Uint8Array(width * height)
  for (let i = 0; i < grey.length; i++) {
    if (!mask[i]) continue
    const r = data[i * channels]
    const g = data[i * channels + 1]
    const b = data[i * channels + 2]
    grey[i] = Math.max(r, g, b) - Math.min(r, g, b) < WORKER_GREY_RIM_SATURATION ? 1 : 0
  }
  const greyGrown = dilateMask(grey, width, height, 2)
  for (let i = 0; i < greyGrown.length; i++) greyGrown[i] &= mask[i]
  const outside = new Uint8Array(width * height)
  for (let i = 0; i < outside.length; i++) outside[i] = mask[i] ? 0 : 1
  const rim = dilateMask(outside, width, height, 3)
  const { labels, sizes } = labelComponents(greyGrown, width, height)
  const touching = new Uint8Array(sizes.length)
  for (let i = 0; i < labels.length; i++) if (labels[i] && rim[i]) touching[labels[i]] = 1
  let peeled = new Uint8Array(width * height)
  for (let i = 0; i < peeled.length; i++) peeled[i] = mask[i] && !touching[labels[i]] ? 1 : 0
  peeled = dilateMask(erodeMask(peeled, width, height, 4), width, height, 4)
  return fillHoles(largestComponent(peeled, width, height), width, height)
}

/**
 * The worker token's alpha channel (0..255 per pixel) from its raw RGB(A) scan — the silhouette
 * recipe described above. `options.peelGreyRim` additionally drops worn grey cardboard on the
 * rim.
 */
export function workerCutoutAlpha(data, width, height, channels, options = {}) {
  let mask = new Uint8Array(width * height)
  for (let i = 0; i < mask.length; i++) {
    const idx = i * channels
    mask[i] =
      luminance(data[idx], data[idx + 1], data[idx + 2]) > WORKER_SILHOUETTE_THRESHOLD ? 1 : 0
  }
  // an opening first, so a thin bright speck chain can't tie the swatch or noise to the token
  mask = dilateMask(erodeMask(mask, width, height, 2), width, height, 2)
  mask = largestComponent(mask, width, height)
  const close = Math.max(1, scaleToHeight(WORKER_CLOSE_RADIUS, height))
  mask = erodeMask(dilateMask(mask, width, height, close), width, height, close)
  mask = fillHoles(mask, width, height)
  if (options.peelGreyRim) mask = peelGreyRim(mask, data, width, height, channels)
  mask = erodeMask(mask, width, height, Math.max(1, scaleToHeight(WORKER_RIM_SHAVE, height)))
  // feather: two 3x3 box blurs, then a contrast stretch so the edge stays crisp at icon size
  let soft = Float32Array.from(mask)
  for (let pass = 0; pass < 2; pass++) {
    const next = new Float32Array(width * height)
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        let sum = 0
        let n = 0
        for (let dy = -1; dy <= 1; dy++) {
          const yy = y + dy
          if (yy < 0 || yy >= height) continue
          for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx
            if (xx < 0 || xx >= width) continue
            sum += soft[yy * width + xx]
            n++
          }
        }
        next[y * width + x] = sum / n
      }
    }
    soft = next
  }
  const alpha = new Uint8Array(width * height)
  for (let i = 0; i < alpha.length; i++) {
    const a = Math.min(1, Math.max(0, (soft[i] - 0.5) * 2.2 + 0.5))
    alpha[i] = Math.round(a * 255)
  }
  return alpha
}

// transport icon geometry ---

/** The left of the two coins on every leader's 672x280 transport scan. */
export const TRANSPORT_COIN = { centerX: 161.5, centerY: 143, radius: 123 }

/** Player-card icons: darker than this is the black field around the marker. */
export const TRANSPORT_ALPHA_THRESHOLD = 31
export const TRANSPORT_ICON_MAX_SIZE = 256

// building and module front faces ---

/** Size of a building tile's picture. */
export const BUILDING_ICON_WIDTH = 512
export const BUILDING_ICON_HEIGHT = 256
/** How far in from the picture's side the trapezoid's top corners sit, as a share of its width. */
export const BUILDING_ICON_TOP_INSET = 0.25

/** Height of the bottom rim on Terran and Protoss building tiles. */
export const BUILDING_ICON_RIM = 0.045
/** The part of a face's top edge the rim is drawn from, as shares of the face. */
const RIM_SOURCE_DEPTH = 0.03
const RIM_SOURCE_WIDTH = 0.07
/** The dark line between art and rim, as a share of the rim. */
const RIM_SEAM = 0.15

/**
 * Redraw the trapezoid `quad` of a raw RGB picture as an upright `outWidth` x `outHeight` one that
 * fills its picture: opaque inside, transparent outside. Every building tile gets the same shape,
 * however its scan was cut.
 *
 * `rim` is the share of the height given to a bottom rim. Terran and Protoss markers print a frame
 * around three sides only, so their bottom edge looks cut off; the rim repeats the frame's own top
 * edge there.
 */
export function straightenTrapezoid(
  data,
  width,
  height,
  channels,
  quad,
  outWidth,
  outHeight,
  rim = 0,
) {
  const out = Buffer.alloc(outWidth * outHeight * 4)
  const sample = (x, y, c) => {
    const x0 = Math.min(width - 1, Math.max(0, Math.floor(x)))
    const y0 = Math.min(height - 1, Math.max(0, Math.floor(y)))
    const x1 = Math.min(width - 1, x0 + 1)
    const y1 = Math.min(height - 1, y0 + 1)
    const fx = Math.min(1, Math.max(0, x - x0))
    const fy = Math.min(1, Math.max(0, y - y0))
    const at = (px, py) => data[(py * width + px) * channels + c]
    return (
      (at(x0, y0) * (1 - fx) + at(x1, y0) * fx) * (1 - fy) +
      (at(x0, y1) * (1 - fx) + at(x1, y1) * fx) * fy
    )
  }
  for (let y = 0; y < outHeight; y++) {
    const v = (y + 0.5) / outHeight
    const inset = BUILDING_ICON_TOP_INSET * (1 - v) * outWidth
    // 0 where the rim meets the art, 1 at the picture's bottom; negative above the rim.
    const down = rim > 0 ? (v - (1 - rim)) / rim : -1
    const inRim = down >= 0
    const faceV = inRim ? RIM_SOURCE_DEPTH * (1 - down * 0.8) : v / (1 - rim)
    const shade = inRim && down < RIM_SEAM ? 0.35 : 1
    const sourceY = quad.top + faceV * (quad.bottom - quad.top)
    const left = quad.topLeft + faceV * (quad.bottomLeft - quad.topLeft)
    const right = quad.topRight + faceV * (quad.bottomRight - quad.topRight)
    for (let x = 0; x < outWidth; x++) {
      const u = (x + 0.5 - inset) / (outWidth - 2 * inset)
      const i = (y * outWidth + x) * 4
      // Colour runs past the edge too, so that shrinking the picture can't draw a dark rim.
      const across = Math.min(1, Math.max(0, u))
      // The rim repeats a plain piece of the top edge, mirrored, between the corner rivet and the badge.
      const faceU = inRim ? 0.08 + RIM_SOURCE_WIDTH * (1 - Math.abs(2 * across - 1)) : across
      const sourceX = left + faceU * (right - left)
      for (let c = 0; c < 3; c++) {
        out[i + c] = Math.round(shade * sample(sourceX - 0.5, sourceY - 0.5, c))
      }
      out[i + 3] = u >= 0 && u <= 1 ? 255 : 0
    }
  }
  return out
}

/** The columns of a module or base marker's square face, as shares of the scan's width. The rows
 *  come from `moduleBaseFrontCrop.ts`; coloured flaps surround the face on all four sides. */
export const MODULE_FACE_LEFT = 304 / 1024
export const MODULE_FACE_RIGHT = 747 / 1024
/** Trimmed off the top and bottom rows, which can still show the flap. */
export const MODULE_FACE_ROW_INSET = 3 / 1024
