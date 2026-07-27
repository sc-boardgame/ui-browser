/**
 * Shared placement constants for the three panels that appear together while the build overlay
 * is open (Iteration 4, Stream B — docs .../iteration4/01-resource-modal-coupling.md §5): the
 * Resources modal (left), the Staging modal (centre-top), and the Inventory modal (right).
 *
 * Lives in its own module, outside `BuildOverlay.tsx`, so `ResourceSummaryPanel` (a sibling
 * three levels away in `hud/bottom/`) can read the resource-modal placement without importing a
 * component module — see doc 01 §5.
 *
 * These three tile across the top and both edges, leaving a contiguous free MAP BAND across the
 * centre-bottom (see `mapDropBandPx` below for the exact, testable geometry — Stream D's/Stream
 * J's drop surface). Checked against a real screenshot at 16:9 and at a narrow window (see the
 * iteration4 task folder for the shots); re-tune here, not in the components, if the band ever
 * shrinks to nothing.
 *
 * [Iteration 6, Stream D, docs .../iteration6/06 §2] `RESOURCE_BUILD_PLACEMENT`/
 * `INVENTORY_PLACEMENT` (then still `BUILDING_PLACEMENT`) used to specify a flat `height: '92vh'`,
 * which put their bottom edge at 94.5vh — well past the bottom bar's own top edge
 * (`100vh - var(--bottom-h)` ≈ 83.5vh) and overlapping the hand, draw/discard piles, faction logo
 * and compact resource summary by ~11vh. Both anchor their bottom edge to the bar-aware
 * `--hud-safe-bottom` var (index.css) instead of guessing a height — see each constant's own doc
 * comment. `STAGING_PLACEMENT` was deliberately left untouched by Stream D (already clear of the
 * bar at 44.5vh) for Stream J to re-tile later — see below.
 *
 * [Iteration 6, Stream J2, docs .../iteration6/12-inventory-overlay.md §2] The re-tile: Resources
 * goes narrower (driven by its actual two-column content, not a guessed vw), Staging goes shorter
 * and moves left to sit against Resources, and the Building modal — renamed **Inventory** here,
 * matching doc 12's terminology, though `BuildingModal.tsx`'s own component/CSS-class names stay
 * as they are until the sibling streams that restructure its CONTENT (doc 12 §3-§7, M20-M23) —
 * goes wider, taking the remaining width up to the right inset. See each constant's doc comment
 * for the exact derivation; the file-header numbers below are the same numbers, spelled out once.
 */
import type { ModalPlacement } from '../common/Modal'
import { DETAIL_CARD_WIDTH_PX } from '../bottom/resourceLayout'

// ---------------------------------------------------------------------------------------------
// Shared numeric geometry pieces (Iteration 6, Stream J2). Every placement below is BUILT from
// these — no constant here is duplicated as a bare literal inside a placement string — so the
// three panels can never silently drift out of alignment with each other.
// ---------------------------------------------------------------------------------------------

/** `.hud-modal`'s own border width (Modal.css), one side — border-box, so it counts toward the
 *  panel's own `width`. No CSS var exists for this (it's a single, never-varied 1px), so it's
 *  mirrored here as a literal, same as `SPACE_2_PX` below. */
const MODAL_BORDER_PX = 1

/** Mirrors `index.css`'s `--space-2` (8px) token. Every PLACEMENT below still references the
 *  real CSS var symbolically (`var(--space-2)`, never this literal) so a future edit to
 *  `--space-2` propagates automatically — this number exists ONLY so the pure band-geometry
 *  helpers at the bottom of this file (and their tests) can resolve an expected pixel value
 *  without a DOM. Keep the two in sync by hand if `--space-2` ever changes. */
const SPACE_2_PX = 8

/** [doc 12 §2.1] Resources modal content: the Minerals + Gas `DetailColumn`s
 *  (`resourceLayout.ts`'s `DETAIL_CARD_WIDTH_PX` — the exact width `ResourceModal.tsx` renders
 *  them at) side by side, plus the row's own `gap` between them (`.resource-modal__row`,
 *  `var(--space-2)`) and the modal's own left/right padding (`.hud-modal`, `var(--space-2)`
 *  each side) and left/right border (`MODAL_BORDER_PX` each side). "27vw is far more than that
 *  needs" (doc 12 §2.1) — this is the real number instead of a guessed vw.
 *  Fixed-px pieces (no `--space-2` folded in yet — that's added separately below, so the
 *  `--space-2` COUNT stays an explicit, readable multiplier rather than baked into one literal). */
const RESOURCES_FIXED_PX = 2 * DETAIL_CARD_WIDTH_PX + 2 * MODAL_BORDER_PX // 234
/** How many `var(--space-2)` gaps the Resources modal's own width reserves: one between the two
 *  columns, plus one `.hud-modal` padding on each side (left + right). */
const RESOURCES_SPACE2_COUNT = 3

/** One `var(--space-2)` gap between each pair of adjacent re-tiled panels (Resources↔Staging,
 *  Staging↔Inventory) — the same token used INSIDE each panel, so the three-panel row reads as
 *  one consistently spaced system instead of a mix of ad hoc margins. */
const PANEL_GAP_SPACE2_COUNT = 1

/** [doc 12 §2.2] Staging's own WIDTH is deliberately UNCHANGED by this re-tile — the doc only
 *  asks to shorten the height and move it left, not to resize it. Named so `INVENTORY_PLACEMENT`
 *  below can add it to Staging's own `left` without a second `38` literal. */
const STAGING_WIDTH_VW = 38
/** Staging's `left` keeps the SAME `1vw` origin Resources' own `left` uses (matching Resources'
 *  own `left`, since Staging now sits flush against it) — named for the same reason as
 *  `STAGING_WIDTH_VW` above. */
const STAGING_LEFT_BASE_VW = 1

/** How many `var(--space-2)` gaps have accumulated by Staging's own left edge: Resources' own
 *  three (its two side paddings + its inter-column gap) plus the one panel-to-panel gap between
 *  Resources and Staging. */
const STAGING_SPACE2_COUNT = RESOURCES_SPACE2_COUNT + PANEL_GAP_SPACE2_COUNT // 4

/** How many `var(--space-2)` gaps have accumulated by Inventory's own left edge: Staging's count
 *  above, plus one more panel-to-panel gap between Staging and Inventory. Inventory's own
 *  interior padding doesn't add to this — that's handled by the browser once `width: 'auto'` is
 *  in play (see `INVENTORY_PLACEMENT`'s doc comment). */
const INVENTORY_SPACE2_COUNT = STAGING_SPACE2_COUNT + PANEL_GAP_SPACE2_COUNT // 5

/** Inventory's `left` origin in the vw terms that accumulate ahead of it: Resources' own `1vw`
 *  left, plus the full `STAGING_WIDTH_VW` Staging spans before Inventory begins. */
const INVENTORY_LEFT_BASE_VW = STAGING_LEFT_BASE_VW + STAGING_WIDTH_VW // 39

/** Resources modal placement WHILE the build overlay is open. When the build overlay is closed,
 *  `ResourceSummaryPanel` passes no placement at all and the modal keeps its original far-left/
 *  far-top default (Modal.css) — no regression to the standalone flow.
 *
 *  [Iteration 6, Stream D, docs .../iteration6/06 §2.2] `top` is unchanged (the brief: only the
 *  BOTTOM was wrong) but the modal no longer specifies a fixed `height` at all — `bottom` anchors
 *  the bottom edge to the bar-aware `--hud-safe-bottom` (index.css) instead, so it can never
 *  overlap the bottom bar regardless of window height. `height: 'auto'` is REQUIRED alongside
 *  `bottom`: `.hud-modal` hard-codes `height: var(--modal-h)` in CSS, so a placement that sets
 *  `bottom` but leaves `height` undefined would have the CSS height silently win and `bottom`
 *  would be ignored — see `Modal.tsx`/`Modal.css` and doc 06 §2.3.
 *
 *  [Iteration 6, Stream J2, doc 12 §2.1] `width` is NEW and REPLACES the old flat `'27vw'` guess:
 *  `RESOURCES_FIXED_PX` (234px — the two Minerals/Gas detail columns + their gap + the modal's
 *  own padding/border) plus `RESOURCES_SPACE2_COUNT` (3) `var(--space-2)` gaps. Resolves to
 *  `calc(234px + 3 * var(--space-2))` — 258px at the shipped `--space-2: 8px`. Deliberately a
 *  fixed/calc width, not a vw one: the content it holds (two `DETAIL_CARD_WIDTH_PX` columns) is
 *  itself fixed-px, so a vw width would either clip that content on a narrow window or waste
 *  space on a wide one — the exact "27vw is far more than that needs" problem restated. */
export const RESOURCE_BUILD_PLACEMENT: ModalPlacement = {
  top: '2.5vh',
  left: `${STAGING_LEFT_BASE_VW}vw`,
  right: 'auto',
  width: `calc(${RESOURCES_FIXED_PX}px + ${RESOURCES_SPACE2_COUNT} * var(--space-2))`,
  bottom: 'var(--hud-safe-bottom)',
  height: 'auto',
}

/** [Iteration 6, Stream J2, doc 12 §2.2 — "renamed, shorter, moved left"] `top` and `width` are
 *  UNCHANGED (the doc asks only for a shorter height and a leftward move); `left` and `height`
 *  are the deliberate change:
 *
 *  - `left`: `calc(1vw + 234px + 4 * var(--space-2))` — Resources' own `1vw` left edge, plus
 *    Resources' own resolved width (`RESOURCES_FIXED_PX` + its 3 `--space-2` gaps), plus ONE more
 *    `--space-2` panel-to-panel gap so Staging sits flush against — not on top of — Resources.
 *    258px + 8px = 266px past Resources' own left edge at the shipped `--space-2: 8px`, i.e.
 *    Staging now starts at `calc(1vw + 266px)` instead of the old flat `30vw`.
 *  - `height`: `30vh`, down from `42vh` — a deliberate ~29% reduction. Unlike Resources' width,
 *    nothing here is derived from fixed content (`<StagingCanvas>` is a free-drop area with no
 *    intrinsic size, and `.staging-modal__drop` is already `flex: 1 1 auto; min-height: 0`, so it
 *    absorbs whatever height it's given); the number is a deliberate, documented choice, sized to
 *    keep visible room for the canvas plus the Requested/Available readout rows below it while
 *    meaningfully growing the map band beneath it (see `mapDropBandPx` below — the band grows by
 *    ~31% at 16:9 from this one change).
 *
 *  **This is the geometry M6/D2's own negative test used to pin as UNCHANGED
 *  (`buildLayout.test.ts`, "STAGING_PLACEMENT is untouched") — that pin is Stream J's to break,
 *  on purpose, per the plan (doc 12 §2.2: "D2 before J2. Get the bottom edge right in the
 *  two-constant fix, then re-tile on top of it."). `buildLayout.test.ts` now pins THIS geometry
 *  with the same rigour instead of the old one.** */
export const STAGING_PLACEMENT: ModalPlacement = {
  top: '2.5vh',
  left: `calc(${STAGING_LEFT_BASE_VW}vw + ${RESOURCES_FIXED_PX}px + ${STAGING_SPACE2_COUNT} * var(--space-2))`,
  right: 'auto',
  width: `${STAGING_WIDTH_VW}vw`,
  height: '30vh',
}

/** [Iteration 6, Stream J2, doc 12 §2.3 — "Inventory — bigger. Takes the remaining width and
 *  full bar-aware height."] Renamed from `BUILDING_PLACEMENT` (the constant only — see this
 *  file's header comment for why `BuildingModal.tsx`'s own component/class names are untouched
 *  here). `top`/`right`/`bottom` are UNCHANGED from Stream D's fix; `left` and `width` are the
 *  deliberate change:
 *
 *  - `left`: `calc(39vw + 234px + 5 * var(--space-2))` — Staging's own right edge
 *    (`INVENTORY_LEFT_BASE_VW` = Resources' `1vw` + Staging's full `38vw`, plus Resources' fixed
 *    234px, plus the accumulated 5 `--space-2` gaps: Resources' 3, the Resources↔Staging gap, and
 *    one more Staging↔Inventory gap) — i.e. exactly one `--space-2` past Staging's own resolved
 *    right edge, at every viewport width, by construction (not just checked at one reference
 *    size — see `INVENTORY_SPACE2_COUNT`'s derivation above and this module's `describe('no
 *    overlap...')` test).
 *  - `width: 'auto'` — REQUIRED alongside both `left` AND `right` being set: `.hud-modal` hard-
 *    codes `width: var(--modal-w)` in CSS, so a placement that sets `left`/`right` but leaves
 *    `width` undefined would have the CSS width silently win, the same `height: 'auto'` trap
 *    Stream D's own doc comment above already documents for the vertical axis (doc 06 §2.3) —
 *    this is that trap's horizontal twin. With `width: 'auto'`, the browser computes the width as
 *    exactly the space between `left` and `right`, which is precisely "takes the remaining
 *    width" (doc 12 §2.3) — literally, not approximately, at any viewport size, rather than a
 *    guessed vw number tuned to fit only one reference width (see this file's header comment for
 *    why a fixed vw number was rejected: it either overlaps Staging on a narrow window or wastes
 *    space on a wide one, the same failure mode `RESOURCE_BUILD_PLACEMENT`'s width rejects). */
export const INVENTORY_PLACEMENT: ModalPlacement = {
  top: '2.5vh',
  left: `calc(${INVENTORY_LEFT_BASE_VW}vw + ${RESOURCES_FIXED_PX}px + ${INVENTORY_SPACE2_COUNT} * var(--space-2))`,
  right: '1.5vw',
  width: 'auto',
  bottom: 'var(--hud-safe-bottom)',
  height: 'auto',
}

/** @deprecated Byte-identical alias of `INVENTORY_PLACEMENT`, kept SOLELY so
 *  `buildComposition.test.ts` (a pre-existing test this milestone must not edit — every
 *  pre-existing test passes unmodified except D2's own deliberately-updated pin, see
 *  `buildLayout.test.ts`) keeps compiling against the old name. Mirrors `buildStepFlow.ts`'s own
 *  `BuildPage`/`buildPageForStep` `@deprecated` alias precedent (doc .../iteration6/13-build-
 *  modal.md §13.15) — new code must use `INVENTORY_PLACEMENT`. */
export const BUILDING_PLACEMENT = INVENTORY_PLACEMENT

// ---------------------------------------------------------------------------------------------
// Pure map-band geometry (Iteration 6, Stream J2, doc 12 §2.2's "check the map band before
// committing the numbers" / "verify the map drop band survives" caution). Resolves the
// placements above into actual pixel rects at a GIVEN viewport, so the size of the free map drop
// band can be PINNED by a test instead of eyeballed from a screenshot — "a test that pins the
// band's size is worth more than an assertion that it looks fine."
//
// The band is defined the same conservative way this file's own header comment has described it
// since Iteration 4: the x-range Staging itself occupies, from Staging's own bottom edge down to
// the bottom bar's own top edge (`100vh - var(--bottom-h)`) — the region nothing else in this
// three-panel layout ever covers, since Resources and Inventory tile to Staging's LEFT and RIGHT
// respectively and never share its x-range. This is a LOWER BOUND: the (usually larger) gaps
// either side of Staging, and the full height available in those gaps, are real free space too,
// but aren't counted here — a passing assertion is conservative, never optimistic.
//
// Mirrors ONE more CSS value with no JS source of truth elsewhere in this codebase (`index.css`'s
// `--bottom-h: clamp(120px, 16.5vh, 200px)`) for the same reason `SPACE_2_PX` above does — keep
// the two in sync by hand if `--bottom-h` ever changes.
// ---------------------------------------------------------------------------------------------

function clampPx(min: number, value: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}

/** `index.css`'s `--bottom-h`, resolved to px at a given viewport height. */
function bottomBarHeightPx(viewportHeightPx: number): number {
  return clampPx(120, viewportHeightPx * 0.165, 200)
}

/** A screen rect in px, `left`/`top`/`right`/`bottom` (not `left`/`top`/`width`/`height` — the
 *  natural shape for band math, which is all about edges). */
export interface EdgeRect {
  left: number
  top: number
  right: number
  bottom: number
}

/** Resources' own resolved right edge (px) at a given viewport WIDTH — `left` (1vw) plus its
 *  resolved `width`. Viewport-HEIGHT independent (Resources' width has no vh/vh-derived term). */
function resourcesRightEdgePx(viewportWidthPx: number): number {
  const left = (STAGING_LEFT_BASE_VW / 100) * viewportWidthPx
  const width = RESOURCES_FIXED_PX + RESOURCES_SPACE2_COUNT * SPACE_2_PX
  return left + width
}

/** Staging's own resolved rect (px) at a given viewport. Exported so a test can check Inventory's
 *  resolved left edge (`inventoryLeftEdgePx`) against Staging's own resolved right edge directly,
 *  at any viewport width — the actual "no overlap" claim, not just the band's own lower bound. */
export function stagingRectPx(viewportWidthPx: number, viewportHeightPx: number): EdgeRect {
  const left = resourcesRightEdgePx(viewportWidthPx) + PANEL_GAP_SPACE2_COUNT * SPACE_2_PX
  const top = 0.025 * viewportHeightPx // 2.5vh
  const right = left + (STAGING_WIDTH_VW / 100) * viewportWidthPx
  const bottom = top + 0.3 * viewportHeightPx // 30vh
  return { left, top, right, bottom }
}

/** Inventory's own resolved LEFT edge (px) at a given viewport width — exported (alongside
 *  `stagingRectPx`'s right edge, via `mapDropBandPx`'s underlying data) purely so a test can
 *  assert the "no overlap, at any viewport width, by construction" claim directly rather than by
 *  re-deriving it. */
export function inventoryLeftEdgePx(viewportWidthPx: number): number {
  const left = (INVENTORY_LEFT_BASE_VW / 100) * viewportWidthPx
  return left + RESOURCES_FIXED_PX + INVENTORY_SPACE2_COUNT * SPACE_2_PX
}

/** The guaranteed-free map drop band below the (short) Staging panel, at a given viewport size —
 *  see the section header comment above for the exact definition and why it's a conservative
 *  lower bound. `x ∈ [left, right]` is Staging's own column; `y ∈ [top, bottom]` runs from
 *  Staging's own bottom edge down to the bottom bar's own top edge. */
export function mapDropBandPx(viewportWidthPx: number, viewportHeightPx: number): EdgeRect {
  const staging = stagingRectPx(viewportWidthPx, viewportHeightPx)
  const barTopPx = viewportHeightPx - bottomBarHeightPx(viewportHeightPx)
  return { left: staging.left, top: staging.bottom, right: staging.right, bottom: barTopPx }
}
