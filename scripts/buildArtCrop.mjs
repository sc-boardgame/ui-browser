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

// --- luminance (shared by row-profiling AND the alpha-key step, so the 0.299/0.587/0.114
// Rec.601 weights live in exactly one place) ---

/** Standard Rec.601 luma weights — the same "how bright is this pixel" formula used both to find
 *  the building-marker seam (row means) and to decide which pixels key to transparent alpha. */
export function luminance(r, g, b) {
  return 0.299 * r + 0.587 * g + 0.114 * b
}

/**
 * Per-row mean luminance of a raw (no alpha) pixel buffer — a pure buffer-in/array-out transform
 * with no file I/O, so it's directly unit-testable against a hand-built buffer. `prep-assets.mjs`
 * supplies the buffer via `sharp(...).raw().toBuffer()`; this function never touches sharp itself.
 */
export function rowLuminanceMeans(data, width, height, channels) {
  const means = new Array(height)
  for (let y = 0; y < height; y++) {
    let sum = 0
    const rowBase = y * width * channels
    for (let x = 0; x < width; x++) {
      const idx = rowBase + x * channels
      sum += luminance(data[idx], data[idx + 1], data[idx + 2])
    }
    means[y] = sum / width
  }
  return means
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

/** `(width, height)` -> the LEFT half rect. */
export function transportLeftHalfRect(width, height) {
  return { left: 0, top: 0, width: Math.round(width / 2), height }
}

/** Same cutoff family as the worker icon's alpha-key (both are "marker on a black field" scans). */
export const TRANSPORT_ALPHA_THRESHOLD = 31
export const TRANSPORT_ICON_MAX_SIZE = 256

// building front-face geometry ---

/** Rows to drop for the printed colour bar every building-marker JPG opens with. */
export const COLOR_BAR_REFERENCE_ROWS = 85

/**
 * Below this per-row mean luminance (out of 255), a row counts as part of the black seam between
 * the two stacked trapezoid faces.
 */
export const SEAM_LUMINANCE_THRESHOLD = 16

/**
 * A seam run shorter than this (at the 1024-tall reference scale) is noise, not a real gap
 * between faces.
 */
export const MIN_SEAM_REFERENCE_ROWS = 1

/**
 * The seam must fall within the middle 60% of the post-colour-bar remainder — guards against a
 * stray dark row near either face's own art being mistaken for the seam.
 */
export const SEAM_WINDOW_START_FRAC = 0.2
export const SEAM_WINDOW_END_FRAC = 0.8

/**
 * Which of the two stacked marker faces is the "front" shown in the build modal's track tabs.
 * Upper = the unlocked-unit-silhouette face; lower = the cost-badge face.
 */
export const BUILDING_FRONT_BAND = 'upper' // 'upper' | 'lower'

/**
 * Files whose two faces have no detectable dark seam (or whose seam never dips dark enough for
 * `SEAM_LUMINANCE_THRESHOLD` to catch). Format: fileName -> { top, height } of the FRONT band,
 * in REFERENCE-SCALE (1024-tall) source pixels — `frontBandRect` scales these to the actual
 * image height, so this table stays correct even for a differently-scanned file.
 * - `barracks2.jpg`/`barracks3.jpg`/`starport2.jpg`: fail ONLY for arcturusmengsk's own scans;
 *   jimraynor's identically-named terran files (proven byte-DIFFERENT from arcturusmengsk's via
 *   `cmp` — same filename does NOT mean same scan) detect a normal ~548 seam without help.
 * - `gate2.jpg`/`gate3.jpg`/`stargate2.jpg`: fail ONLY for tassadar's own scans; aldaris's
 *   identically-named protoss files detect a normal ~548 seam fine.
 */
export const BUILDING_FRONT_OVERRIDE = {
  'barracks2.jpg': { top: 92, height: 461 },
  'barracks3.jpg': { top: 91, height: 345 },
  'starport2.jpg': { top: 90, height: 309 },
  'gate2.jpg': { top: 85, height: 463 },
  'gate3.jpg': { top: 85, height: 356 },
  'stargate2.jpg': { top: 85, height: 356 },
}

/**
 * Find the widest qualifying dark seam in `rowMeans` (one entry per FULL-IMAGE row, i.e.
 * `rowMeans.length === image height`) — the gap between the building marker's two stacked faces.
 */
export function detectSeam(rowMeans) {
  const height = rowMeans.length
  const barRows = scaleToHeight(COLOR_BAR_REFERENCE_ROWS, height)
  const minGap = Math.max(1, scaleToHeight(MIN_SEAM_REFERENCE_ROWS, height))
  const remainder = rowMeans.slice(barRows)
  const windowStart = Math.floor(remainder.length * SEAM_WINDOW_START_FRAC)
  const windowEnd = Math.ceil(remainder.length * SEAM_WINDOW_END_FRAC)

  let best = null
  let runStart = null
  const consider = (start, end) => {
    const len = end - start
    if (len >= minGap && (!best || len > best.height)) {
      best = { top: barRows + start, height: len }
    }
  }
  for (let i = windowStart; i < windowEnd; i++) {
    const dark = remainder[i] !== undefined && remainder[i] < SEAM_LUMINANCE_THRESHOLD
    if (dark) {
      if (runStart === null) runStart = i
    } else if (runStart !== null) {
      consider(runStart, i)
      runStart = null
    }
  }
  if (runStart !== null) consider(runStart, windowEnd)

  return best
}

/**
 * `(fileName, rowMeans)` -> the FRONT band's `{ top, height }` rect, in full-image row
 * coordinates (spanning the full image WIDTH — callers crop `{ left: 0, top, width: imageWidth,
 * height }`, then `.trim` tightens to the actual content bbox).
 */
export function frontBandRect(fileName, rowMeans) {
  const height = rowMeans.length
  const barRows = scaleToHeight(COLOR_BAR_REFERENCE_ROWS, height)
  const seam = detectSeam(rowMeans)

  if (seam) {
    if (BUILDING_FRONT_BAND === 'upper') {
      return { top: barRows, height: Math.max(0, seam.top - barRows) }
    }
    const lowerTop = seam.top + seam.height
    return { top: lowerTop, height: Math.max(0, height - lowerTop) }
  }

  const override = BUILDING_FRONT_OVERRIDE[fileName]
  if (override) {
    const scale = height / REFERENCE_HEIGHT
    return { top: Math.round(override.top * scale), height: Math.round(override.height * scale) }
  }

  throw new Error(
    `buildArtCrop: "${fileName}" has no detectable seam and no BUILDING_FRONT_OVERRIDE entry — ` +
      "add one (see this module's header) once the real band positions are measured.",
  )
}

export const BUILDING_TRIM_THRESHOLD = 13
export const BUILDING_ALPHA_THRESHOLD = 31
export const BUILDING_ICON_MAX_SIZE = 512
