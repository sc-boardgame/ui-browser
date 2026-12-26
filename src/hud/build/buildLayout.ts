/**
 * Shared placement constants for the three panels that appear together while the build overlay
 * is open: the Resources modal (left), the Staging modal (centre-top), and the Inventory modal
 * (right).
 *
 * It is its own content minimum by construction, so it never shrinks.
 */
import type { ModalPlacement } from '../common/Modal'
import { DETAIL_CARD_WIDTH_PX } from '../bottom/resourceLayout'
import { UI_SCALE_REF_H, computeUiScale } from '../../state/uiScale'

// Shared numeric geometry pieces. Every placement below is BUILT from these — no constant here
// is duplicated as a bare literal inside a placement string — so the three panels can never
// silently drift out of alignment with each other.

/**
 * `.hud-modal`'s own border width (Modal.css), one side — border-box, so it counts toward the
 * panel's own `width`. No CSS var exists for this (it's a single, never-varied 1px), and it is
 * deliberately NOT scaled: a border thinner than a device pixel is a border that disappears.
 */
const MODAL_BORDER_PX = 1

/** Both of `.hud-modal`'s side borders — the unscaled part of every panel-width sum below. */
const MODAL_BORDERS_PX = 2 * MODAL_BORDER_PX

/** `index.css`'s `--space-2` at `--ui-scale: 1`. */
const SPACE_2_BASE_PX = 8

/**
 * PURE.
 *
 * Deliberately NOT `state/uiScale.ts`'s `scaledPx`, which rounds: CSS `calc(8px * 0.5)` resolves
 * to exactly `4px` with no rounding step, and at a scale like `0.546` it resolves to `4.368px`,
 * which `Math.round` would turn into `4`.
 */
export function space2Px(scale: number): number {
  return SPACE_2_BASE_PX * scale
}

/**
 * The Resources modal's two `DetailColumn`s side by side — `resourceLayout.ts`'s
 * `DETAIL_CARD_WIDTH_PX`, the exact width `ResourceModal.tsx` renders them at.
 */
const RESOURCES_CARDS_PX = 2 * DETAIL_CARD_WIDTH_PX // 232

/** How many `var(--space-2)` gaps the Resources modal's own width reserves: one between the two
 *  columns, plus one `.hud-modal` padding on each side (left + right). */
const RESOURCES_SPACE2_COUNT = 3

/** One `var(--space-2)` gap between each pair of adjacent re-tiled panels (Resources↔Staging,
 *  Staging↔Inventory) — the same token used INSIDE each panel, so the three-panel row reads as
 *  one consistently spaced system instead of a mix of ad hoc margins. */
const PANEL_GAP_SPACE2_COUNT = 1

/**
 * Staging's PREFERRED width, unchanged since the re-tile. It still wins outright at every
 * viewport ≥ ~460px, desktop included.
 */
const STAGING_WIDTH_VW = 38

/** Staging's `left` keeps the SAME `1vw` origin Resources' own `left` uses (matching Resources'
 *  own `left`, since Staging now sits flush against it). */
const STAGING_LEFT_BASE_VW = 1

/** Inventory's own right inset — the row's right-hand end. */
const INVENTORY_RIGHT_VW = 1.5

const STAGING_HEIGHT_VH = 30

/**
 * Staging's MINIMUM height, in UNSCALED px.
 *
 * ⚠️ **Growing this further has a cost that is already close to a pinned floor.**
 */
const STAGING_MIN_HEIGHT_PX = 168

/**
 * Staging's maximum height as a share of the viewport — the guard that keeps
 * `STAGING_MIN_HEIGHT_PX` from eating a degenerately short viewport whole (at 300px tall an
 * unbounded 168px floor would be 56% of the screen and would drive the map band to nothing).
 */
const STAGING_MAX_HEIGHT_VH = 55

/** How many `var(--space-2)` gaps have accumulated by Staging's own left edge: Resources' own
 *  three (its two side paddings + its inter-column gap) plus the one panel-to-panel gap between
 *  Resources and Staging. */
const STAGING_SPACE2_COUNT = RESOURCES_SPACE2_COUNT + PANEL_GAP_SPACE2_COUNT // 4

/** How many `var(--space-2)` gaps have accumulated by Inventory's own left edge: Staging's count
 *  above, plus one more panel-to-panel gap between Staging and Inventory. Inventory's own
 *  interior padding doesn't add to this — that's handled by the browser once `width: 'auto'` is
 *  in play (see `INVENTORY_PLACEMENT`'s doc comment). */
const INVENTORY_SPACE2_COUNT = STAGING_SPACE2_COUNT + PANEL_GAP_SPACE2_COUNT // 5

/**
 * The horizontal span the three panels tile across: everything between Resources' own `1vw` left
 * inset and Inventory's own `1.5vw` right inset. 97.5vw.
 */
const ROW_SPAN_VW = 100 - STAGING_LEFT_BASE_VW - INVENTORY_RIGHT_VW // 97.5

/** Staging's minimum content width at `--ui-scale: 1`, SCALED at the point of use. */
const STAGING_MIN_PX = 220

/**
 * The widest grid-track minimum any Inventory page uses (`BuildOverlay.css`'s
 * `.build-modal__unit-grid--buildings`, `minmax(150px, 1fr)`), at `--ui-scale: 1`. SCALED at the
 * point of use.
 */
const INVENTORY_MIN_TILE_PX = 150

/** `.hud-modal`'s own left+right padding (`var(--space-2)` each side, Modal.css) — the padding
 *  half of the Inventory's minimum width. */
const INVENTORY_MIN_SPACE2_COUNT = 2

/**
 * [maintainer] *"The Inventory panel (right panel) is too large (on desktop). Make it only as
 * large as it has to be in order for the 3 buildings (build page) to fit. Important, the size
 * should still be static and never change!
 */
const INVENTORY_BUILDINGS_COLUMNS = 3

/** Inter-tile gaps between `INVENTORY_BUILDINGS_COLUMNS` tiles — one fewer than the columns. */
const INVENTORY_BUILDINGS_GAP_COUNT = INVENTORY_BUILDINGS_COLUMNS - 1 // 2

/** A vertical scrollbar's own width where the platform gives it space rather than overlaying it.
 *  See `INVENTORY_BUILDINGS_COLUMNS` for the measurement and why this is unscaled. */
const INVENTORY_SCROLLBAR_PX = 15

/** The `--space-2` count in the Inventory's fixed width: the two inter-tile grid gaps plus the
 *  panel's own two side paddings. */
const INVENTORY_FIXED_SPACE2_COUNT = INVENTORY_BUILDINGS_GAP_COUNT + INVENTORY_MIN_SPACE2_COUNT // 4

/**
 * The gate multiplier for "apply A only if B is non-zero", the same trick — and for the same
 * reason, CSS has no boolean — that `hud/common/Modal.css`'s `--hud-modal-close-shift` uses.
 * Large enough that the only inputs it mis-resolves are a gate under `INVENTORY_FIXED / 10000`,
 * i.e. a sub-0.05px window of viewport widths.
 */
const INVENTORY_FIT_GATE_MULTIPLIER = 10000

// CSS fragments. Built once, here, and used BOTH in the placements below and (via
// `buildLayout.test.ts`'s evaluator) as the thing the pure helpers at the bottom of this file
// are checked against.

/** `232px * var(--ui-scale) + 2px` — the Resources panel's card columns (scaled) plus its two
 *  borders (not scaled). Appears in all three panels' geometry, because Staging's and Inventory's
 *  left edges are both measured from Resources' own resolved right edge. */
const RESOURCES_CONTENT_CSS = `${RESOURCES_CARDS_PX}px * var(--ui-scale) + ${MODAL_BORDERS_PX}px`

/** The Resources panel's full resolved width. */
const RESOURCES_WIDTH_CSS = `calc(${RESOURCES_CONTENT_CSS} + ${RESOURCES_SPACE2_COUNT} * var(--space-2))`

/** The Inventory's minimum content width — one scaled buildings-grid track, the panel's own two
 *  side paddings, and its two borders. */
const INVENTORY_MIN_WIDTH_CSS = `calc(${INVENTORY_MIN_TILE_PX}px * var(--ui-scale) + ${MODAL_BORDERS_PX}px + ${INVENTORY_MIN_SPACE2_COUNT} * var(--space-2))`

/**
 * Every pixel between Resources' own right edge and Inventory's `1.5vw` right inset, minus the
 * two panel gaps — i.e. what Staging could take if the Inventory were allowed to vanish. Floored
 * at `0px` so an absurd viewport degenerates rather than inverting.
 */
const STAGING_HARD_REMAINING_CSS = `max(0px, calc(${ROW_SPAN_VW}vw - ${RESOURCES_WIDTH_CSS} - ${2 * PANEL_GAP_SPACE2_COUNT} * var(--space-2)))`

/** What is left for Staging once the Inventory has its own minimum too — the shrink-to-fit rule
 *  proper. Can go negative at a viewport too narrow to satisfy both; `STAGING_WIDTH_CSS`'s
 *  `max()` is what stops that mattering. */
const STAGING_AVAILABLE_CSS = `calc(${STAGING_HARD_REMAINING_CSS} - ${INVENTORY_MIN_WIDTH_CSS})`

/** Staging's resolved width, in the order a flex row would resolve it. */
const STAGING_SHRINK_WIDTH_CSS = `min(max(calc(${STAGING_MIN_PX}px * var(--ui-scale)), min(${STAGING_WIDTH_VW}vw, ${STAGING_AVAILABLE_CSS})), ${STAGING_HARD_REMAINING_CSS})`

/**
 * The Inventory's own content width — three Buildings tiles, their two gaps, the panel's two
 * side paddings and its two borders, plus the scrollbar the page's own scroller takes on a
 * platform that gives scrollbars space. `499px` at `--ui-scale: 1`, `258px` at `0.5`.
 */
const INVENTORY_FIXED_WIDTH_CSS = `calc(${INVENTORY_BUILDINGS_COLUMNS * INVENTORY_MIN_TILE_PX}px * var(--ui-scale) + ${INVENTORY_FIXED_SPACE2_COUNT} * var(--space-2) + ${MODAL_BORDERS_PX}px + ${INVENTORY_SCROLLBAR_PX}px)`

/** What the Inventory could have if Staging were shrunk to its own canvas floor — the most the row
 *  can offer it. `INVENTORY_FIXED_WIDTH_CSS` fits exactly when this is at least as large. */
const INVENTORY_AFFORDABLE_CSS = `calc(${STAGING_HARD_REMAINING_CSS} - ${STAGING_MIN_PX}px * var(--ui-scale))`

/** `> 0px` exactly when the fixed width fits — the gate's condition, as a length. */
const INVENTORY_FIT_GATE_CSS = `max(0px, calc(${INVENTORY_AFFORDABLE_CSS} - ${INVENTORY_FIXED_WIDTH_CSS}))`

/** `INVENTORY_FIXED_WIDTH_CSS` when it fits, `0px` when it does not — see
 *  `INVENTORY_FIT_GATE_MULTIPLIER` for why this is a multiplication and not an `if`. */
const INVENTORY_FIXED_IF_FITS_CSS = `min(${INVENTORY_FIXED_WIDTH_CSS}, calc(${INVENTORY_FIT_GATE_CSS} * ${INVENTORY_FIT_GATE_MULTIPLIER}))`

/**
 * What the Inventory resolved to BEFORE this change: whatever the row had left once Staging took
 * `STAGING_SHRINK_WIDTH_CSS`. Kept as a live term, not as history — it is the width the
 * Inventory still gets on a viewport too narrow for the fixed one.
 */
const INVENTORY_SHRINK_WIDTH_CSS = `max(0px, calc(${STAGING_HARD_REMAINING_CSS} - ${STAGING_SHRINK_WIDTH_CSS}))`

/**
 * The Inventory's resolved width — the panel that is now sized, and Staging the panel that
 * flexes.
 */
const INVENTORY_WIDTH_CSS = `min(${INVENTORY_FIXED_WIDTH_CSS}, max(${INVENTORY_SHRINK_WIDTH_CSS}, ${INVENTORY_FIXED_IF_FITS_CSS}))`

/**
 * Staging's resolved width: *"Stretch the staging area longer accordingly"* — everything the row
 * has left once the Inventory has taken its own. Floored at `0px` so an absurd viewport
 * degenerates rather than inverting, the same guard `STAGING_HARD_REMAINING_CSS` carries.
 */
const STAGING_WIDTH_CSS = `max(0px, calc(${STAGING_HARD_REMAINING_CSS} - ${INVENTORY_WIDTH_CSS}))`

/**
 * Staging's resolved height: `30vh`, but never below the un-scalable chrome floor and never past
 * the short-viewport cap — see `STAGING_MIN_HEIGHT_PX` for the whole argument and the numbers.
 */
const STAGING_HEIGHT_CSS = `min(max(${STAGING_HEIGHT_VH}vh, ${STAGING_MIN_HEIGHT_PX}px), ${STAGING_MAX_HEIGHT_VH}vh)`

/**
 * Resources modal placement WHILE the build overlay is open. When the build overlay is closed,
 * `ResourceSummaryPanel` passes no placement at all and the modal keeps its original far-left/
 * far-top default (Modal.css) — no regression to the standalone flow.
 */
export const RESOURCE_BUILD_PLACEMENT: ModalPlacement = {
  top: '2.5vh',
  left: `${STAGING_LEFT_BASE_VW}vw`,
  right: 'auto',
  width: RESOURCES_WIDTH_CSS,
  bottom: 'var(--hud-safe-bottom)',
  height: 'auto',
}

/**
 * - `left`: Resources' own `1vw` left edge, plus Resources' own resolved width, plus ONE more
 *   `--space-2` panel-to-panel gap so Staging sits flush against — not on top of — Resources.
 * - `height`: `30vh`, down from `42vh` — a deliberate ~29% reduction, sized to keep visible room
 *   for the canvas plus the Requested/Available readout rows below it while meaningfully growing
 *   the map band beneath it.
 *
 * See `STAGING_MIN_HEIGHT_PX` for why the floor does NOT scale and what it costs the map band.
 */
export const STAGING_PLACEMENT: ModalPlacement = {
  top: '2.5vh',
  left: `calc(${STAGING_LEFT_BASE_VW}vw + ${RESOURCES_CONTENT_CSS} + ${STAGING_SPACE2_COUNT} * var(--space-2))`,
  right: 'auto',
  width: STAGING_WIDTH_CSS,
  height: STAGING_HEIGHT_CSS,
}

/** Renamed from `BUILDING_PLACEMENT`. */
/**
 * *"On mobile devices, make the inventory ui (right modal) stretch over the entire height of the
 * screen."*
 *
 * ⚠ Only the INVENTORY panel takes this.
 */
export const INVENTORY_PLACEMENT: ModalPlacement = {
  top: 'var(--build-inventory-top, 2.5vh)',
  left: `calc(${STAGING_LEFT_BASE_VW}vw + ${RESOURCES_CONTENT_CSS} + ${INVENTORY_SPACE2_COUNT} * var(--space-2) + ${STAGING_WIDTH_CSS})`,
  right: `${INVENTORY_RIGHT_VW}vw`,
  width: 'auto',
  bottom: 'var(--build-inventory-bottom, var(--hud-safe-bottom))',
  height: 'auto',
}

/**
 * @deprecated Byte-identical alias of `INVENTORY_PLACEMENT`.
 *
 * The alias survives only as `buildLayout.test.ts`'s identity pin, and nothing in `src/` outside
 * a test imports it; a future cleanup may delete both together. Mirrors `buildStepFlow.ts`'s own
 * `BuildPage`/`buildPageForStep` `@deprecated` alias precedent — new code must use
 * `INVENTORY_PLACEMENT`.
 */
export const BUILDING_PLACEMENT = INVENTORY_PLACEMENT

// Pure map-band geometry. Resolves the placements above into actual pixel rects at a GIVEN
// viewport, so the size of the free map drop band can be PINNED by a test instead of eyeballed
// from a screenshot — "a test that pins the band's size is worth more than an assertion that it
// looks fine."

function clampPx(min: number, value: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}

/**
 * PURE. `index.css`'s `--bottom-h` — `clamp(calc(120px * var(--ui-scale)), 16.5vh, calc(200px *
 * var(--ui-scale)))` — resolved to px at a given viewport height and scale.
 */
export function bottomBarHeightPx(viewportHeightPx: number, scale: number): number {
  return clampPx(120 * scale, viewportHeightPx * 0.165, 200 * scale)
}

/** A screen rect in px, `left`/`top`/`right`/`bottom` (not `left`/`top`/`width`/`height` — the
 *  natural shape for band math, which is all about edges). */
export interface EdgeRect {
  left: number
  top: number
  right: number
  bottom: number
}

/**
 * The three panels' resolved horizontal edges at a given viewport width — the whole row, in one
 * value.
 */
export interface PanelRowEdges {
  resources: { left: number; right: number }
  staging: { left: number; right: number }
  inventory: { left: number; right: number }
}

/** PURE. The Resources panel's resolved width (px) — `RESOURCES_WIDTH_CSS`'s TS mirror. */
export function resourcesWidthPx(scale: number): number {
  return RESOURCES_CARDS_PX * scale + MODAL_BORDERS_PX + RESOURCES_SPACE2_COUNT * space2Px(scale)
}

/** PURE. The Inventory's minimum content width (px) — `INVENTORY_MIN_WIDTH_CSS`'s TS mirror. */
export function inventoryMinWidthPx(scale: number): number {
  return (
    INVENTORY_MIN_TILE_PX * scale + MODAL_BORDERS_PX + INVENTORY_MIN_SPACE2_COUNT * space2Px(scale)
  )
}

/** PURE. `STAGING_HARD_REMAINING_CSS`'s TS mirror — the row's hard ceiling for Staging. */
function stagingHardRemainingPx(viewportWidthPx: number, scale: number): number {
  return Math.max(
    0,
    (ROW_SPAN_VW / 100) * viewportWidthPx -
      resourcesWidthPx(scale) -
      2 * PANEL_GAP_SPACE2_COUNT * space2Px(scale),
  )
}

/**
 * PURE. `STAGING_SHRINK_WIDTH_CSS`'s TS mirror — the width Staging took while it was the row's
 * PREFERRED panel: `38vw` while there is room for it, then a shrink that pays for the
 * Inventory's minimum, then a floor of its own, then the row's hard ceiling.
 */
function stagingShrinkWidthPx(viewportWidthPx: number, scale: number): number {
  const hardRemaining = stagingHardRemainingPx(viewportWidthPx, scale)
  const available = hardRemaining - inventoryMinWidthPx(scale)
  return Math.min(
    Math.max(
      STAGING_MIN_PX * scale,
      Math.min((STAGING_WIDTH_VW / 100) * viewportWidthPx, available),
    ),
    hardRemaining,
  )
}

/** PURE. `INVENTORY_FIXED_WIDTH_CSS`'s TS mirror — three Buildings tiles and everything around
 *  them. 499px at `--ui-scale: 1`. */
export function inventoryFixedWidthPx(scale: number): number {
  return (
    INVENTORY_BUILDINGS_COLUMNS * INVENTORY_MIN_TILE_PX * scale +
    INVENTORY_FIXED_SPACE2_COUNT * space2Px(scale) +
    MODAL_BORDERS_PX +
    INVENTORY_SCROLLBAR_PX
  )
}

/**
 * PURE. The Inventory's resolved width (px) — `INVENTORY_WIDTH_CSS`'s TS mirror, and now the
 * panel the row is sized around.
 *
 * ⚠ `fixedIfFits` spells the same `min(fixed, gate × N)` the CSS does rather than the `if` a
 * reader would write here.
 */
export function inventoryWidthPx(viewportWidthPx: number, scale: number): number {
  const hardRemaining = stagingHardRemainingPx(viewportWidthPx, scale)
  const fixed = inventoryFixedWidthPx(scale)
  const affordable = hardRemaining - STAGING_MIN_PX * scale
  const shrink = Math.max(0, hardRemaining - stagingShrinkWidthPx(viewportWidthPx, scale))
  const fixedIfFits = Math.min(
    fixed,
    Math.max(0, affordable - fixed) * INVENTORY_FIT_GATE_MULTIPLIER,
  )
  return Math.min(fixed, Math.max(shrink, fixedIfFits))
}

/** PURE. Staging's resolved width (px) — `STAGING_WIDTH_CSS`'s TS mirror. Everything the row has
 *  left once the Inventory has taken its own width. */
export function stagingWidthPx(viewportWidthPx: number, scale: number): number {
  return Math.max(
    0,
    stagingHardRemainingPx(viewportWidthPx, scale) - inventoryWidthPx(viewportWidthPx, scale),
  )
}

/**
 * PURE.
 *
 * Deliberately takes only the viewport HEIGHT, not the scale: none of its three terms scales
 * (see `STAGING_MIN_HEIGHT_PX`).
 */
export function stagingHeightPx(viewportHeightPx: number): number {
  return Math.min(
    Math.max((STAGING_HEIGHT_VH / 100) * viewportHeightPx, STAGING_MIN_HEIGHT_PX),
    (STAGING_MAX_HEIGHT_VH / 100) * viewportHeightPx,
  )
}

/** Resources' own resolved right edge (px) at a given viewport WIDTH — `left` (1vw) plus its
 *  resolved `width`. Viewport-HEIGHT independent (Resources' width has no vh/vh-derived term). */
function resourcesRightEdgePx(viewportWidthPx: number, scale: number): number {
  return (STAGING_LEFT_BASE_VW / 100) * viewportWidthPx + resourcesWidthPx(scale)
}

/**
 * PURE. All three panels' resolved horizontal edges at a given viewport width.
 *
 * `scale` defaults to the `--ui-scale` a viewport of this WIDTH implies when the height is not
 * known (i.e. assuming the height is not the binding term). Pass the live scale whenever you have
 * it — `stagingRectPx`/`mapDropBandPx` below, which do know the height, always do.
 */
export function buildPanelEdgesPx(
  viewportWidthPx: number,
  scale: number = computeUiScale(viewportWidthPx, UI_SCALE_REF_H),
): PanelRowEdges {
  const resourcesLeft = (STAGING_LEFT_BASE_VW / 100) * viewportWidthPx
  const resourcesRight = resourcesRightEdgePx(viewportWidthPx, scale)
  const stagingLeft = resourcesRight + PANEL_GAP_SPACE2_COUNT * space2Px(scale)
  const stagingRight = stagingLeft + stagingWidthPx(viewportWidthPx, scale)
  const inventoryLeft = stagingRight + PANEL_GAP_SPACE2_COUNT * space2Px(scale)
  const inventoryRight = viewportWidthPx - (INVENTORY_RIGHT_VW / 100) * viewportWidthPx
  return {
    resources: { left: resourcesLeft, right: resourcesRight },
    staging: { left: stagingLeft, right: stagingRight },
    inventory: { left: inventoryLeft, right: inventoryRight },
  }
}

/**
 * Staging's own resolved rect (px) at a given viewport. Exported so a test can check Inventory's
 * resolved left edge (`inventoryLeftEdgePx`) against Staging's own resolved right edge directly,
 * at any viewport width — the actual "no overlap" claim, not just the band's own lower bound.
 */
export function stagingRectPx(
  viewportWidthPx: number,
  viewportHeightPx: number,
  scale: number = computeUiScale(viewportWidthPx, viewportHeightPx),
): EdgeRect {
  const { staging } = buildPanelEdgesPx(viewportWidthPx, scale)
  const top = 0.025 * viewportHeightPx // 2.5vh
  // …and the bottom edge is `stagingHeightPx` — NOT a bare `0.3 * h`, which is what it said while
  // the placement said `'30vh'` and would have gone on saying after the height gained its floor.
  return {
    left: staging.left,
    top,
    right: staging.right,
    bottom: top + stagingHeightPx(viewportHeightPx),
  }
}

/** Inventory's own resolved LEFT edge (px) at a given viewport width — exported (alongside
 *  `stagingRectPx`'s right edge, via `mapDropBandPx`'s underlying data) purely so a test can
 *  assert the "no overlap, at any viewport width, by construction" claim directly rather than by
 *  re-deriving it. `scale` defaults as `buildPanelEdgesPx`'s does. */
export function inventoryLeftEdgePx(
  viewportWidthPx: number,
  scale: number = computeUiScale(viewportWidthPx, UI_SCALE_REF_H),
): number {
  return buildPanelEdgesPx(viewportWidthPx, scale).inventory.left
}

/**
 * The guaranteed-free map drop band below the (short) Staging panel, at a given viewport size —
 * see the section header comment above for the exact definition and why it's a conservative
 * lower bound. `x ∈ [left, right]` is Staging's own column; `y ∈ [top, bottom]` runs from
 * Staging's own bottom edge down to the bottom bar's own top edge.
 */
export function mapDropBandPx(
  viewportWidthPx: number,
  viewportHeightPx: number,
  scale: number = computeUiScale(viewportWidthPx, viewportHeightPx),
): EdgeRect {
  const staging = stagingRectPx(viewportWidthPx, viewportHeightPx, scale)
  const barTopPx = viewportHeightPx - bottomBarHeightPx(viewportHeightPx, scale)
  const left = clampPx(0, staging.left, viewportWidthPx)
  const top = clampPx(0, staging.bottom, viewportHeightPx)
  return {
    left,
    top,
    right: clampPx(left, staging.right, viewportWidthPx),
    bottom: clampPx(top, barTopPx, viewportHeightPx),
  }
}
