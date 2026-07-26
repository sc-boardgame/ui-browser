/**
 * Pure geometry for turning the building-modal's marker SCANS (physical, two-sided cardboard
 * tokens photographed front+back in one JPG) into front-face-only, background-keyed icons. See
 * docs/agents/tasks/iteration4/02-marker-art-processing.md for the full recipe this module
 * implements the decision-making half of; `scripts/prep-assets.mjs` wires it into the actual
 * sharp pixel pipeline (crop/trim/alpha-key/resize/write) — this file only computes RECTANGLES
 * and THRESHOLDS from measured/row-profile data, so every decision here is testable without
 * touching a real image (`buildArtCrop.test.ts`).
 *
 * Three art families, three sets of geometry:
 *
 *  - WORKER icon (`marker/special/worker.jpg`, 1024x1024 on every leader): one faction-coloured
 *    marker blob on black, plus a small solid-colour print-reference swatch in the bottom-left
 *    corner that is NOT part of the token and must be blanked before content-bbox trimming (else
 *    a naive trim keeps the swatch and misses the actual blob's true bbox — see
 *    `workerSwatchMaskRect`).
 *
 *  - TRANSPORT icon (`marker/special/transport.jpg`, 672x280 on every leader): two round coin
 *    faces side by side; front/back is scan noise, not two designs (measured RMSE ≈0.28-0.33), so
 *    we always take the LEFT half (`transportLeftHalfRect`).
 *
 *  - BUILDING front face (`marker/buildings/*.jpg`): a colour bar, then two STACKED trapezoid
 *    faces separated by a black seam. `frontBandRect` finds that seam by scanning per-row mean
 *    luminance (computed by `rowLuminanceMeans`, a pure buffer->array transform reused by
 *    `prep-assets.mjs` against a real raw pixel buffer) for the widest near-black run in the
 *    middle 60% of the post-colour-bar remainder, and returns whichever side `BUILDING_FRONT_BAND`
 *    names. When no run qualifies (`barracks2.jpg` — its two faces touch, no gap at all) it falls
 *    back to `BUILDING_FRONT_OVERRIDE`.
 *
 *    IMPORTANT resolution wrinkle, found while writing this (NOT assumed from the plan doc): the
 *    building-marker source JPGs are almost all 1024x1024, but
 *    `main/terran/arcturusmengsk/marker/buildings/barracks2.jpg` specifically is 4267x4267 (its
 *    sibling `jimraynor/marker/buildings/barracks2.jpg` — same printed card — is a normal 1024).
 *    Every reference measurement in doc 02 §1.3/§2.4 (the row-band table, the override's
 *    `top: 92, height: 461`) was taken against 1024-tall scans, so every constant here is defined
 *    at a `REFERENCE_HEIGHT = 1024` scale and SCALED by `actualHeight / REFERENCE_HEIGHT` before
 *    use (`scaleToHeight`) — never applied as a literal pixel offset. This is what makes the
 *    override still land in the right place on the 4267 outlier (scaled top/height land within
 *    ~1px of the fraction the 1024-scale measurement implies) instead of cropping nonsense.
 */

// --- shared scale (every row/pixel constant below is defined at this reference height) ---

/** The height every row-based constant in this module is measured against (matches doc 02's
 *  1024-tall reference scans). Real images are scaled to/from this via `scaleToHeight`. */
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
 * Key near-black pixels to transparent alpha (a binary cutout, not a soft chroma key — matches
 * the "luminance-alpha-keyed silhouette" technique already used elsewhere in this codebase, e.g.
 * the z-axis markers, per docs/design/ui-design/10-known-limitations.md). Pure buffer transform:
 * takes a raw RGB(A) buffer and a threshold, returns a NEW RGBA buffer — never touches sharp/disk.
 * Input channels may be 3 (RGB) or 4 (RGBA, alpha ignored/overwritten); output is always 4.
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

// --- worker icon geometry (doc 02 §2.2) ---

/** The swatch rect to blank BEFORE trimming: x in [0, 0.18*W), y in (0.84*H, H] — covers every
 *  leader's measured swatch (largest: 120x128) with margin; the blob itself never occupies that
 *  corner (see doc 02 §1.1's per-leader bbox table). */
export const WORKER_SWATCH_MASK_X_FRAC = 0.18
export const WORKER_SWATCH_MASK_Y_FRAC = 0.84

/** `(width, height)` -> the rect to fill black before content-bbox trimming. Pure, total. */
export function workerSwatchMaskRect(width, height) {
  const top = Math.round(height * WORKER_SWATCH_MASK_Y_FRAC)
  return { left: 0, top, width: Math.round(width * WORKER_SWATCH_MASK_X_FRAC), height: height - top }
}

/** ~5% of 255 — sharp's `.trim({ threshold })` allowed difference from the (post-mask) top-left
 *  background pixel, used to find the worker blob's real content bbox. */
export const WORKER_TRIM_THRESHOLD = 13
/** ~12% of 255 — the luminance cutoff below which a worker-icon pixel keys to transparent. */
export const WORKER_ALPHA_THRESHOLD = 31
/** Fit-inside box (doc 02 §2.2 step 4). */
export const WORKER_ICON_MAX_SIZE = 256

// --- transport icon geometry (doc 02 §2.5) ---

/** `(width, height)` -> the LEFT half rect (front/back is scan noise for the transport, not two
 *  designs — doc 02 §1.2 measured RMSE ≈0.28-0.33 between the halves — so we always take left). */
export function transportLeftHalfRect(width, height) {
  return { left: 0, top: 0, width: Math.round(width / 2), height }
}

/** Same cutoff family as the worker icon's alpha-key (both are "marker on a black field" scans). */
export const TRANSPORT_ALPHA_THRESHOLD = 31
export const TRANSPORT_ICON_MAX_SIZE = 256

// --- building front-face geometry (doc 02 §2.3/§2.4) ---

/** Rows to drop for the printed colour bar every building-marker JPG opens with (doc 02 §1.3:
 *  "rows 0-77 in every single file" at the 1024-tall reference scale — scaled via
 *  `scaleToHeight` for any other actual height). */
export const COLOR_BAR_REFERENCE_ROWS = 85

/** Below this per-row mean luminance (out of 255), a row counts as part of the black seam between
 *  the two stacked trapezoid faces (doc 02 §2.3 step 2: "< 16/255"). */
export const SEAM_LUMINANCE_THRESHOLD = 16

/**
 * A seam run shorter than this (at the 1024-tall reference scale) is noise, not a real gap
 * between faces. Doc 02 §2.3 step 2 suggested "≥ 8px tall", but measuring every real building
 * marker (see `buildArtCrop.test.ts`'s full-coverage sweep) shows the true seam width varies
 * WILDLY by leader/file — from a full ~9-18px black band (most terran/protoss/zerg files) down
 * to a single 1-2px dark row (several of Tassadar's protoss scans: `robo1.jpg`/`robo2.jpg`/
 * `stargate1.jpg`/`stargate3.jpg` all have real, correctly-positioned seams only 1-2px tall).
 * Requiring 8px would silently mis-detect (or reject) those. Since the search is already
 * confined to the middle-60% window AND requires a run at least this tall of rows below
 * `SEAM_LUMINANCE_THRESHOLD` (16 — deliberately strict, not the lenient ~30 that would be needed
 * to catch Tassadar's shallowest dips, because at that lenient a threshold several KNOWN-GOOD
 * files' own near-seam shading register as 30-50px-wide false runs — see this module's git
 * history / PR description for the measurements), 1px is the correct minimum: a single
 * qualifying dark row inside that narrow window is real signal, not noise, in every file this
 * was checked against.
 */
export const MIN_SEAM_REFERENCE_ROWS = 1

/** The seam must fall within the middle 60% of the post-colour-bar remainder (doc 02 §2.3 step 2)
 *  — guards against a stray dark row near either face's own art being mistaken for the seam. */
export const SEAM_WINDOW_START_FRAC = 0.2
export const SEAM_WINDOW_END_FRAC = 0.8

/**
 * Which of the two stacked marker faces is the "front" shown in the build modal's track tabs.
 * Upper = the unlocked-unit-silhouette face; lower = the cost-badge face. VISUALLY CONFIRMED
 * (doc 02 §2.3's `magick montage` check, run against all three races' level-3/level-2 tracks):
 * the upper band shows the level badge (a circled numeral) AND a strip of the unlocked units'
 * silhouette icons — the face a player actually references to see "what does this track unlock" —
 * while the lower band repeats the same building art but swaps that unit strip for a crystal/gas
 * cost badge. Flip this constant (and re-run `npm run prep-assets`) if the physical tokens say
 * otherwise; nothing else needs to change.
 */
export const BUILDING_FRONT_BAND = 'upper' // 'upper' | 'lower'

/**
 * Files whose two faces have no detectable dark seam (or whose seam never dips dark enough for
 * `SEAM_LUMINANCE_THRESHOLD` to catch). Format: fileName -> { top, height } of the FRONT band, in
 * REFERENCE-SCALE (1024-tall) source pixels — `frontBandRect` scales these to the actual image
 * height, so this table stays correct even for a differently-scanned file (see this module's
 * header re: `barracks2.jpg`'s 4267-tall outlier).
 *
 * IMPORTANT: this table is keyed by FILENAME only (matching doc 02 §2.4's design — building files
 * are shared per race, not per leader), but every entry below is, IN PRACTICE, only ever
 * consulted for ONE specific leader's copy of that filename — because `frontBandRect` tries
 * `detectSeam` FIRST and only falls back here when detection fails, and (empirically, verified by
 * `buildArtCrop.test.ts`'s full sweep) the SAME-NAMED file from the race's OTHER leader always
 * detects a normal seam just fine. Concretely:
 *  - `barracks2.jpg`/`barracks3.jpg`/`starport2.jpg`: fail ONLY for arcturusmengsk's own scans;
 *    jimraynor's identically-named terran files (proven byte-DIFFERENT from arcturusmengsk's via
 *    `cmp` — same filename does NOT mean same scan) detect a normal ~548 seam without help. These
 *    are 3 of doc 02 §1.3's "four terran files [that] break a 50/50 split" (the fourth,
 *    `starport3.jpg`, DOES auto-detect correctly here — its dip is shallow but crosses the
 *    threshold for at least one row).
 *  - `gate2.jpg`/`gate3.jpg`/`stargate2.jpg`: fail ONLY for tassadar's own scans; aldaris's
 *    identically-named protoss files detect a normal ~548 seam fine.
 *
 * `barracks2.jpg`'s two faces touch with no dark gap at all (doc 02 §1.3); the override splits at
 * the measured midpoint between the colour-bar's end (~92) and the content's bottom edge (~1014
 * at reference scale) — front height 461 ≈ half of that span. Because the two faces genuinely
 * touch (no black separator to `.trim()` against), the processed PNG shows a hairline (1-3px)
 * sliver of the back face's own top edge at the very bottom — visually negligible at the track
 * tab's actual on-screen size, and NOT the "doubled image" defect item 3 exists to fix (that was
 * a full second trapezoid, not a pixel-scale sliver); tuning the split point up or down does not
 * remove it, since there is no seam-free boundary to land on.
 *
 * `barracks3.jpg`/`starport2.jpg` use doc 02 §1.3's own hand-measured upper-band ranges (91-436
 * and 90-399 respectively) — an "early" split around y≈400-440, not the ~548 most files use.
 *
 * `gate3.jpg`/`stargate2.jpg`: tassadar's own scans have the SAME "early" split shape as the two
 * terran files above (a real, if shallow, dip measured directly at y≈441 for both — see this
 * module's test/PR notes for the row-profile evidence) — front height 441-85=356.
 *
 * `gate2.jpg`: tassadar's own scan is the one genuinely hard case — a busy, noisy piece of art
 * with several shallow local dips (none of them a clean black gap) and no single obvious seam;
 * directly measuring every candidate found no row anywhere in the search window that reads as an
 * unambiguous seam. Defaulted to the same ~548 split every other protoss/zerg file (including
 * aldaris's own `gate2.jpg`) uses, as the least-surprising choice — correcting this, if the
 * physical token disagrees, is a one-line change to this table.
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
 * Returns `{ top, height }` in full-image row coordinates, or `null` when no run in the search
 * window is both dark enough (`SEAM_LUMINANCE_THRESHOLD`) and tall enough (`MIN_SEAM_REFERENCE_ROWS`,
 * scaled). Pure, total, never throws.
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
 * `(fileName, rowMeans)` -> the FRONT band's `{ top, height }` rect, in full-image row coordinates
 * (spanning the full image WIDTH — callers crop `{ left: 0, top, width: imageWidth, height }`,
 * then `.trim()` tightens to the actual content bbox). Tries `detectSeam` first; falls back to
 * `BUILDING_FRONT_OVERRIDE[fileName]` (scaled to `rowMeans.length`, the image's actual height)
 * when no seam qualifies. Throws when NEITHER applies — a data-coverage gap this module's own
 * test (`buildArtCrop.test.ts`) guards against for every real building-marker file, so this should
 * never fire outside a genuinely new, un-triaged asset.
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
      'add one (see this module\'s header) once the real band positions are measured.',
  )
}

export const BUILDING_TRIM_THRESHOLD = 13
export const BUILDING_ALPHA_THRESHOLD = 31
export const BUILDING_ICON_MAX_SIZE = 512
