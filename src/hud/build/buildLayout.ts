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
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * [Iteration 13, M8 — docs .../iteration13/03-scaling-and-fit.md §5, milestone 04 §2 "M8"]
 * **The row now scales, and every fixed-px term in this file is `--ui-scale`-aware.**
 *
 * Two things were wrong, and the second one is the dangerous one:
 *
 *  1. *The arithmetic assumed a viewport wide enough for 234 fixed pixels + 38vw + a remainder*,
 *     which is true from ~461px up. Below that the Inventory's computed width went NEGATIVE
 *     (−40.2px at 393×852 — the panel mounted, occupied no space and showed nothing) and Staging
 *     overhung the right edge by 26.3px. Every fixed-px term below is therefore multiplied by
 *     `var(--ui-scale)` (M1, `src/index.css`), exactly like `--rail-w`/`--bottom-h`/`--topbar-h`
 *     already are, and the `vw` terms are left alone. At `--ui-scale: 1` — i.e. at EVERY viewport
 *     ≥1280×720 — every `calc(Npx * 1)` resolves to `Npx` and the resolved geometry is
 *     byte-identical to what shipped (hazard **H8**; pinned numerically in `buildLayout.test.ts`).
 *
 *  2. **Hazard H1.** This file mirrored `--space-2` as a bare `SPACE_2_PX = 8` and `--bottom-h` as
 *     a bare `clamp(120, .165h, 200)`, each with a comment demanding manual sync. M1 scaled both
 *     CSS tokens, which made both mirrors silently wrong — the browser laid out against one number
 *     and `mapDropBandPx()` computed against another, *and every existing test still passed*.
 *     Both mirrors are now FUNCTIONS OF THE SCALE (`space2Px`, `bottomBarHeightPx`), every pure
 *     helper takes the scale as a parameter, and `buildLayout.test.ts` evaluates the shipped CSS
 *     strings with a real expression evaluator and asserts they agree with these functions at
 *     `--ui-scale: 0.5` as well as at `1`. A literal can no longer drift from the token, because
 *     the test reads the literal out of the CSS the browser is given.
 *
 * **Mechanism note (doc 06 Q4 — "record which was built"): the three panels are STILL three
 * independent `position: fixed` boxes.** Doc 03 §5.2 step 3's default was to fold them into one
 * fixed-position flex row, and §5.2 says outright: *"If an implementer finds a way to get the same
 * guarantee without step 3, take it."* This is that way. Instead of a flex container doing the
 * shrink-to-fit, the row's tiling arithmetic is expressed IN the placements with CSS `min()`/
 * `max()`:
 *
 *   Resources : a fixed content width — two scaled detail columns + gaps + padding + borders.
 *               It is its own content minimum by construction, so it never shrinks.
 *   Staging   : `max(<canvas floor>, min(38vw, <what is left after Resources and the Inventory's
 *               own minimum>))` — 38vw whenever there is room for it (every viewport ≥ ~460px,
 *               desktop included: the `min()` never binds there), and it yields width to the
 *               Inventory below that instead of pushing it off the screen.
 *   Inventory : `left` chained off Staging's REAL resolved width (not a hard-coded `39vw`), `right`
 *               pinned at `1.5vw`, `width: auto`. Because its left edge follows Staging's shrink,
 *               its own width can no longer go negative.
 *
 * That is a flex row's `flex-shrink` order (Inventory's minimum wins over Staging's preferred
 * width) written as arithmetic, and it buys three things the structural edit would have cost:
 * no component re-parenting, no change to `Modal.tsx`'s portal target, and — decisively — no need
 * to touch `hud/bottom/ResourceSummaryPanel.tsx`, which is where the Resources panel is actually
 * mounted and which M8 does not own. See the milestone report for the full argument.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * [live device defect, reported from a real phone] *"The staging area in the build menu is WAY too
 * thin (requested & available resources take too much space) -> make overall the staging area a
 * little bit bigger in height."*
 *
 * M8 fixed the row's WIDTH arithmetic and left the height alone. The height was the other half:
 * `30vh` is 117.9px on a 393px-tall landscape phone, against a Staging panel whose own chrome
 * (borders, the title line, the Requested/Available labels and numbers) is ≈86px there and CANNOT
 * shrink, because it is all text at or below the 16px floor doc 03 §2.3 forbids scaling. The drop
 * canvas — the entire point of the panel — was **21.7px tall**. `STAGING_PLACEMENT.height` now
 * carries an UNSCALED minimum (`STAGING_MIN_HEIGHT_PX`); read that constant's comment for why a
 * scaled floor would have been the wrong shape and for what the extra height costs the map band.
 * The other half of that report ("requested & available resources take too much space") is
 * `BuildOverlay.css`'s `.staging-modal__resource-*` rules, which owns the readout's own footprint.
 *
 * ⚠️ **Hazard H1, third instance.** `stagingRectPx` mirrored the `30vh` as a bare `0.3 * h` inline.
 * A height that is no longer a single `vh` token cannot be mirrored that way, so the mirror is now
 * `stagingHeightPx()` and `buildLayout.test.ts` evaluates the shipped CSS against it — the same
 * discipline `space2Px`/`bottomBarHeightPx` are already held to.
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 */
import type { ModalPlacement } from '../common/Modal'
import { DETAIL_CARD_WIDTH_PX } from '../bottom/resourceLayout'
import { UI_SCALE_REF_H, computeUiScale } from '../../state/uiScale'

// ---------------------------------------------------------------------------------------------
// Shared numeric geometry pieces (Iteration 6, Stream J2). Every placement below is BUILT from
// these — no constant here is duplicated as a bare literal inside a placement string — so the
// three panels can never silently drift out of alignment with each other.
//
// [Iteration 13, M8] Each piece now also declares whether it SCALES. A term written into a
// placement as `Npx * var(--ui-scale)` must be mirrored here as `N * scale`; a term written as a
// bare `Npx` must be mirrored as a bare `N`. `buildLayout.test.ts` checks that correspondence by
// evaluating the shipped strings, so the two cannot diverge silently (hazard H1).
// ---------------------------------------------------------------------------------------------

/** `.hud-modal`'s own border width (Modal.css), one side — border-box, so it counts toward the
 *  panel's own `width`. No CSS var exists for this (it's a single, never-varied 1px), and it is
 *  deliberately NOT scaled: a border thinner than a device pixel is a border that disappears
 *  (doc 03 §4's own argument for why `UI_SCALE_MIN` is 0.5 and not lower). */
const MODAL_BORDER_PX = 1

/** Both of `.hud-modal`'s side borders — the unscaled part of every panel-width sum below. */
const MODAL_BORDERS_PX = 2 * MODAL_BORDER_PX

/** `index.css`'s `--space-2` at `--ui-scale: 1`. **Never used bare.** M1 made the token
 *  `calc(8px * var(--ui-scale))`, so the only correct mirror is `space2Px(scale)` below — this
 *  constant exists solely as that function's design-time input and as the number the placement
 *  strings' `N * var(--space-2)` multipliers are counted against. (Hazard H1: the previous
 *  `SPACE_2_PX = 8` was read directly by the band maths, which is what made it silently wrong the
 *  moment M1 landed.) */
const SPACE_2_BASE_PX = 8

/**
 * PURE. `index.css`'s `--space-2` resolved at a given `--ui-scale` — the TS half of the mirror
 * hazard **H1** names.
 *
 * Deliberately NOT `state/uiScale.ts`'s `scaledPx()`, which rounds: CSS `calc(8px * 0.5)` resolves
 * to exactly `4px` with no rounding step, and at a scale like `0.546` it resolves to `4.368px`,
 * which `Math.round` would turn into `4`. Rounding here would reintroduce the very disagreement
 * between "what the browser lays out" and "what this file computes" that H1 is about. `scaledPx`
 * is right for its own job (a plain px NUMBER handed to `<Card width>`); it is wrong for mirroring
 * a CSS length.
 */
export function space2Px(scale: number): number {
  return SPACE_2_BASE_PX * scale
}

/** [doc 12 §2.1] The Resources modal's two `DetailColumn`s side by side — `resourceLayout.ts`'s
 *  `DETAIL_CARD_WIDTH_PX`, the exact width `ResourceModal.tsx` renders them at. SCALES: M8 also
 *  makes `ResourceModal.tsx` render them at `scaledPx(DETAIL_CARD_WIDTH_PX, uiScale)`, so the
 *  panel and its content shrink together. (Iteration 6 folded the two borders into a single
 *  `RESOURCES_FIXED_PX = 234`; M8 splits them back out because they scale differently — 232 × 0.5
 *  + 2 = 118, not 234 × 0.5 = 117, and the 1px difference is the panel clipping its own content.
 *  At `--ui-scale: 1` the sum is 234, exactly as before.) */
const RESOURCES_CARDS_PX = 2 * DETAIL_CARD_WIDTH_PX // 232

/** How many `var(--space-2)` gaps the Resources modal's own width reserves: one between the two
 *  columns, plus one `.hud-modal` padding on each side (left + right). */
const RESOURCES_SPACE2_COUNT = 3

/** One `var(--space-2)` gap between each pair of adjacent re-tiled panels (Resources↔Staging,
 *  Staging↔Inventory) — the same token used INSIDE each panel, so the three-panel row reads as
 *  one consistently spaced system instead of a mix of ad hoc margins. */
const PANEL_GAP_SPACE2_COUNT = 1

/** [doc 12 §2.2] Staging's PREFERRED width, unchanged since the re-tile. From Iteration 13 it is
 *  a preferred width rather than the width: see `STAGING_WIDTH_CSS`, where it is the `min()`'s
 *  first term. It still wins outright at every viewport ≥ ~460px, desktop included. */
const STAGING_WIDTH_VW = 38

/** Staging's `left` keeps the SAME `1vw` origin Resources' own `left` uses (matching Resources'
 *  own `left`, since Staging now sits flush against it). */
const STAGING_LEFT_BASE_VW = 1

/** Inventory's own right inset — the row's right-hand end. Named (it used to be a bare `'1.5vw'`
 *  in the placement) because `ROW_SPAN_VW` below is derived from it. */
const INVENTORY_RIGHT_VW = 1.5

/** [Iteration 6, Stream J2, doc 12 §2.2] Staging's PREFERRED height — the `30vh` that shipped, and
 *  still the value at every viewport ≥720px tall (desktop included: `STAGING_MIN_HEIGHT_PX` below
 *  never binds there). From this fix it is a preferred height rather than the height; see
 *  `STAGING_HEIGHT_CSS`. */
const STAGING_HEIGHT_VH = 30

/**
 * [live device defect — *"the staging area in the build menu is WAY too thin (requested & available
 * resources take too much space) -> make overall the staging area a little bit bigger in height"*]
 *
 * Staging's MINIMUM height, in UNSCALED px. This is the term that answers the report, and the
 * reason it does not scale is the same one doc 03 §6.1's correction (c) gives for the console
 * panel's width floor: **this panel's chrome does not scale, so a scaled floor would not track
 * it.** Everything between the panel's top edge and its drop canvas is either a 1px border or text
 * at 10–16px, and doc 03 §2.3 forbids scaling text at or below 16px — so the Staging panel's fixed
 * vertical cost is ≈ `56 + 60 × scale` px (2px borders, the 15px title line, the 10px area label,
 * the 16px value numbers, plus the paddings/gaps that DO scale), i.e. ≈116px at `--ui-scale: 1` and
 * still ≈86px at `--ui-scale: 0.546`. Against a `30vh` panel that is 54% of the panel on a
 * 393px-tall landscape phone, leaving a **21.7px** drop canvas — the reported "WAY too thin".
 *
 * 168px is `≈86px of un-scalable chrome + ≈82px of drop canvas` — about 80% of the 102.8px canvas
 * the same panel gets at the 1280×720 desktop minimum.
 *
 * **It cannot move desktop, by construction, and that is why it is 168 and not more:** `30vh` of
 * the documented desktop minimum height (720px) is 216px, so at every viewport ≥720px tall the
 * `max()` below selects `30vh` and the resolved height is byte-identical to what shipped (hazard
 * **H8**; pinned numerically in `buildLayout.test.ts`).
 *
 * ⚠️ **Growing this further has a cost that is already close to a pinned floor.** The map drop band
 * begins at Staging's own bottom edge, so every px added here is a px taken from the band. At
 * 852×393 the band goes from 64 679px² to 48 455px² — still above the 47 034px² pre-M8 baseline
 * `buildLayout.test.ts`'s "the band GROWS at every non-desktop reference viewport" pin requires,
 * but by only ~3%. Raising this past ~172px breaks that pin, and breaking it is a deliberate
 * re-baselining decision (docs .../iteration13/04-milestones.md §6), not a number to nudge.
 */
const STAGING_MIN_HEIGHT_PX = 168

/** Staging's maximum height as a share of the viewport — the guard that keeps
 *  `STAGING_MIN_HEIGHT_PX` from eating a degenerately short viewport whole (at 300px tall an
 *  unbounded 168px floor would be 56% of the screen and would drive the map band to nothing).
 *  Never binds at any reference viewport: 55vh of the shortest one (393px) is 216.2px, well above
 *  the 168px floor. */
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

/** [Iteration 13, M8] The horizontal span the three panels tile across: everything between
 *  Resources' own `1vw` left inset and Inventory's own `1.5vw` right inset. 97.5vw. */
const ROW_SPAN_VW = 100 - STAGING_LEFT_BASE_VW - INVENTORY_RIGHT_VW // 97.5

/** [Iteration 13, M8 — doc 03 §5.2 step 2, "Staging: its canvas floor"] Staging's minimum content
 *  width at `--ui-scale: 1`, SCALED at the point of use. `<StagingCanvas>` is a free-drop area
 *  with no intrinsic size, so this is not derived from content the way Resources' width is; it is
 *  the width below which the Requested/Available readout's two `flex: 1 1 0` areas (each with its
 *  own label and two icon+number items, `BuildOverlay.css` `.staging-modal__resource-area`) stop
 *  being readable side by side. It is the LAST thing to bind: it only takes effect once the
 *  viewport is too narrow for Staging's preferred `38vw` AND the Inventory's own minimum, i.e.
 *  below ~330px of viewport width — no reference viewport reaches it (pinned by test). */
const STAGING_MIN_PX = 220

/** [Iteration 13, M8 — doc 03 §5.2 step 2, "Inventory: one scaled tile plus padding"] The widest
 *  grid-track minimum any Inventory page uses (`BuildOverlay.css`'s
 *  `.build-modal__unit-grid--buildings`, `minmax(150px, 1fr)`), at `--ui-scale: 1`. SCALED at the
 *  point of use. This is the number that keeps the Inventory from being the "panel that exists and
 *  shows nothing" doc 03 §5.2 rejects scaling-alone for: below it, Staging yields width rather than
 *  the Inventory collapsing. */
const INVENTORY_MIN_TILE_PX = 150

/** `.hud-modal`'s own left+right padding (`var(--space-2)` each side, Modal.css) — the padding
 *  half of the Inventory's minimum width. */
const INVENTORY_MIN_SPACE2_COUNT = 2

/**
 * [maintainer] *"The Inventory panel (right panel) is too large (on desktop). Make it only as
 * large as it has to be in order for the 3 buildings (build page) to fit. Important, the size
 * should still be static and never change! Stretch the staging area longer accordingly."*
 *
 * ## What changed, in one sentence
 *
 * The Inventory used to be the row's FLEXIBLE panel — `width: 'auto'` between a `left` chained off
 * Staging's `38vw` and its own `1.5vw` right inset, so it simply absorbed whatever the viewport
 * had left. That is why it grew without bound: at 1920×1080 it resolved to ~868px to hold a page
 * whose widest content is three 150px tiles. The two roles are now SWAPPED — the Inventory takes a
 * width derived from its own content and Staging absorbs the remainder.
 *
 * ## The three constants below ARE the Buildings page
 *
 * `.build-modal__unit-grid--buildings` (BuildOverlay.css) is
 * `repeat(auto-fill, minmax(calc(150px * var(--ui-scale)), 1fr))` with `gap: var(--space-2)`, so
 * three tracks need `3 × 150px × scale` plus TWO inter-tile gaps. Add the panel's own two side
 * paddings (`INVENTORY_MIN_SPACE2_COUNT`, the same two `--space-2` the minimum width already
 * counts) and its two borders and that is the whole width — `482px × scale + 2px`, i.e. **484px at
 * `--ui-scale: 1`**. `auto-fill` then yields exactly three columns and never a fourth: a fourth
 * would need `4 × 150 + 3 × 8 = 624px` of content box against the 466px this leaves.
 *
 * Measured, not derived on paper: headless Chromium against the built stylesheet reports 484px as
 * the SMALLEST panel width whose Buildings grid resolves to three tracks at `--ui-scale: 1`, and
 * 388/292/243px at 0.8/0.6/0.5 — matching `482 × scale + 2` at every one.
 *
 * ⚠ `INVENTORY_SCROLLBAR_PX` is the term that paper would have missed, and it is not padding.
 * `.build-modal__page-scroll` is `overflow-y: auto`, and the Buildings page is taller than the
 * panel, so on any platform whose scrollbars take their own space (Linux/Windows Chrome — as
 * opposed to the overlay scrollbars macOS and headless Chromium use) the grid's content box loses
 * 15px. Measured directly: at 484px with a 15px scrollbar the grid resolves to **two** columns,
 * at 499px it resolves to three. Sizing without it would satisfy the ask on some machines and
 * silently fail it on others, which is the worst of the three options.
 *
 * It does NOT scale — a scrollbar is chrome the browser draws at a platform size, exactly the
 * argument `MODAL_BORDER_PX` and `STAGING_MIN_HEIGHT_PX` already make for their own terms. The
 * cost of carrying it on an overlay-scrollbar platform is 15px of slack inside the panel, which is
 * the right way round to be wrong.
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
 * reason, CSS has no boolean — that `hud/common/Modal.css`'s `--hud-modal-close-shift` uses. Large
 * enough that the only inputs it mis-resolves are a gate under `INVENTORY_FIXED / 10000`, i.e. a
 * sub-0.05px window of viewport widths. The TS mirror below spells the SAME multiplication rather
 * than a clean `if`, so the two cannot disagree even inside that window.
 */
const INVENTORY_FIT_GATE_MULTIPLIER = 10000

// ---------------------------------------------------------------------------------------------
// CSS fragments. Built once, here, and used BOTH in the placements below and (via
// `buildLayout.test.ts`'s evaluator) as the thing the pure helpers at the bottom of this file are
// checked against. Writing them as named fragments rather than inline strings is what makes
// "Inventory's left edge is Staging's real resolved right edge plus one gap" expressible at all —
// Staging's width is no longer a single `38vw` token that can be re-spelled by hand.
// ---------------------------------------------------------------------------------------------

/** `232px * var(--ui-scale) + 2px` — the Resources panel's card columns (scaled) plus its two
 *  borders (not scaled). Appears in all three panels' geometry, because Staging's and Inventory's
 *  left edges are both measured from Resources' own resolved right edge. */
const RESOURCES_CONTENT_CSS = `${RESOURCES_CARDS_PX}px * var(--ui-scale) + ${MODAL_BORDERS_PX}px`

/** The Resources panel's full resolved width. */
const RESOURCES_WIDTH_CSS = `calc(${RESOURCES_CONTENT_CSS} + ${RESOURCES_SPACE2_COUNT} * var(--space-2))`

/** The Inventory's minimum content width — one scaled buildings-grid track, the panel's own two
 *  side paddings, and its two borders. */
const INVENTORY_MIN_WIDTH_CSS = `calc(${INVENTORY_MIN_TILE_PX}px * var(--ui-scale) + ${MODAL_BORDERS_PX}px + ${INVENTORY_MIN_SPACE2_COUNT} * var(--space-2))`

/** Every pixel between Resources' own right edge and Inventory's `1.5vw` right inset, minus the
 *  two panel gaps — i.e. what Staging could take if the Inventory were allowed to vanish. It is
 *  the row's HARD ceiling: taking more than this is what used to push the Inventory's computed
 *  width negative, and taking more than this at a very narrow viewport is what would push Staging
 *  itself off the right edge (done-when 3). Floored at `0px` so an absurd viewport degenerates
 *  rather than inverting. */
const STAGING_HARD_REMAINING_CSS = `max(0px, calc(${ROW_SPAN_VW}vw - ${RESOURCES_WIDTH_CSS} - ${2 * PANEL_GAP_SPACE2_COUNT} * var(--space-2)))`

/** What is left for Staging once the Inventory has its own minimum too — the shrink-to-fit rule
 *  proper. Can go negative at a viewport too narrow to satisfy both; `STAGING_WIDTH_CSS`'s
 *  `max()` is what stops that mattering. */
const STAGING_AVAILABLE_CSS = `calc(${STAGING_HARD_REMAINING_CSS} - ${INVENTORY_MIN_WIDTH_CSS})`

/**
 * Staging's resolved width, in the order a flex row would resolve it:
 *
 *   1. `min(38vw, <available>)` — its preferred width, given up first so the Inventory can keep
 *      its own minimum. This is `flex-shrink` order: the Inventory shrinks last.
 *   2. `max(<canvas floor>, …)` — but not past the point where Staging's own drop canvas and
 *      Requested/Available readout stop working.
 *   3. `min(…, <hard remaining>)` — and never past the row's hard ceiling, so that at a viewport
 *      too narrow even for the floor it is STAGING that is clipped by arithmetic rather than the
 *      row overflowing the screen. Below ~254px this makes the Inventory degenerate to zero width
 *      again; that is a deliberate, documented floor well under any target device (the narrowest
 *      real phone viewport is 320 CSS px) and it is the honest end of "make it smaller".
 *
 * At `--ui-scale: 1` and any viewport ≥1280 wide, step 1's second term is ~806px against a 486px
 * `38vw` and step 3's is ~974px, so this resolves to exactly `38vw` — the shipped value,
 * unchanged (hazard H8).
 */
const STAGING_SHRINK_WIDTH_CSS = `min(max(calc(${STAGING_MIN_PX}px * var(--ui-scale)), min(${STAGING_WIDTH_VW}vw, ${STAGING_AVAILABLE_CSS})), ${STAGING_HARD_REMAINING_CSS})`

/** The Inventory's own content width — three Buildings tiles, their two gaps, the panel's two side
 *  paddings and its two borders, plus the scrollbar the page's own scroller takes on a platform
 *  that gives scrollbars space. `499px` at `--ui-scale: 1`, `258px` at `0.5`. STATIC: every term is
 *  either a constant or `--ui-scale`, and `--ui-scale` is itself `1` at every viewport ≥1280×720,
 *  so on desktop this is one number that does not move with the window. See
 *  `INVENTORY_BUILDINGS_COLUMNS` for the derivation and the measurements. */
const INVENTORY_FIXED_WIDTH_CSS = `calc(${INVENTORY_BUILDINGS_COLUMNS * INVENTORY_MIN_TILE_PX}px * var(--ui-scale) + ${INVENTORY_FIXED_SPACE2_COUNT} * var(--space-2) + ${MODAL_BORDERS_PX}px + ${INVENTORY_SCROLLBAR_PX}px)`

/** What the Inventory could have if Staging were shrunk to its own canvas floor — the most the row
 *  can offer it. `INVENTORY_FIXED_WIDTH_CSS` fits exactly when this is at least as large. */
const INVENTORY_AFFORDABLE_CSS = `calc(${STAGING_HARD_REMAINING_CSS} - ${STAGING_MIN_PX}px * var(--ui-scale))`

/** `> 0px` exactly when the fixed width fits — the gate's condition, as a length. */
const INVENTORY_FIT_GATE_CSS = `max(0px, calc(${INVENTORY_AFFORDABLE_CSS} - ${INVENTORY_FIXED_WIDTH_CSS}))`

/** `INVENTORY_FIXED_WIDTH_CSS` when it fits, `0px` when it does not — see
 *  `INVENTORY_FIT_GATE_MULTIPLIER` for why this is a multiplication and not an `if`. */
const INVENTORY_FIXED_IF_FITS_CSS = `min(${INVENTORY_FIXED_WIDTH_CSS}, calc(${INVENTORY_FIT_GATE_CSS} * ${INVENTORY_FIT_GATE_MULTIPLIER}))`

/** What the Inventory resolved to BEFORE this change: whatever the row had left once Staging took
 *  `STAGING_SHRINK_WIDTH_CSS`. Kept as a live term, not as history — it is the width the Inventory
 *  still gets on a viewport too narrow for the fixed one. */
const INVENTORY_SHRINK_WIDTH_CSS = `max(0px, calc(${STAGING_HARD_REMAINING_CSS} - ${STAGING_SHRINK_WIDTH_CSS}))`

/**
 * The Inventory's resolved width — the panel that is now sized, and Staging the panel that flexes.
 *
 *   1. `INVENTORY_FIXED_IF_FITS_CSS` — its content width, whenever the row can afford it while
 *      Staging keeps its own canvas floor. This is the desktop answer and it is a CONSTANT: 499px
 *      at `--ui-scale: 1`, at 1280×720 and at 3440×1440 alike.
 *   2. `max(…, INVENTORY_SHRINK_WIDTH_CSS)` — otherwise, exactly what it resolved to before this
 *      change. ⚠ THIS IS THE MOBILE BRANCH, and it is here so that it is. Three 150px tiles need
 *      258px at `--ui-scale: 0.5`, and a 393px-wide phone has 245px for the whole of Staging AND
 *      the Inventory, so the fixed width is not merely tight there — it is unreachable. Letting
 *      the Inventory take everything above Staging's floor instead would have moved ~39px from
 *      Staging's drop canvas to an Inventory that still shows exactly ONE tile per row either way
 *      (a phone's Inventory is ~96px; one 75px tile is all that fits at any of these widths), i.e.
 *      it would have paid a real cost for no visible gain. So on a phone nothing moves at all —
 *      pinned numerically, both branches, in `buildLayout.test.ts`.
 *   3. `min(INVENTORY_FIXED_WIDTH_CSS, …)` — and never wider than its own content, which is what
 *      makes step 1 a fixed size rather than a floor. Without it the old unbounded growth would
 *      come straight back through step 2 on a wide viewport.
 */
const INVENTORY_WIDTH_CSS = `min(${INVENTORY_FIXED_WIDTH_CSS}, max(${INVENTORY_SHRINK_WIDTH_CSS}, ${INVENTORY_FIXED_IF_FITS_CSS}))`

/**
 * Staging's resolved width: *"Stretch the staging area longer accordingly"* — everything the row
 * has left once the Inventory has taken its own. Floored at `0px` so an absurd viewport degenerates
 * rather than inverting, the same guard `STAGING_HARD_REMAINING_CSS` carries.
 *
 * This is a genuine inversion of the old rule, not a tweak to it: Staging's `38vw` was a preferred
 * width that the Inventory shrank to accommodate, and it is now a consequence. `38vw` survives only
 * inside `STAGING_SHRINK_WIDTH_CSS`, where it still decides the split on a viewport too narrow for
 * the Inventory's fixed width. What this costs at the desktop MINIMUM is worth stating plainly:
 * at 1280×720 Staging goes from 486.4px to 475px, an 11px reduction, because 38vw and the
 * Inventory's real content width no longer both fit — and the ask is explicit about which one
 * gives way. Everywhere wider, Staging gains: +384px at 1920×1080.
 */
const STAGING_WIDTH_CSS = `max(0px, calc(${STAGING_HARD_REMAINING_CSS} - ${INVENTORY_WIDTH_CSS}))`

/**
 * Staging's resolved height: `30vh`, but never below the un-scalable chrome floor and never past
 * the short-viewport cap — see `STAGING_MIN_HEIGHT_PX` for the whole argument and the numbers.
 *
 * Written as `min(max(…), …)` rather than `clamp()` on purpose. `clamp(MIN, VAL, MAX)` resolves to
 * `max(MIN, min(VAL, MAX))`, so the only spelling that puts `30vh` in the VALUE slot —
 * `clamp(168px, 30vh, 55vh)` — silently drops the cap whenever `168px > 55vh` (CSS says the min
 * wins), which is exactly the degenerate case the cap exists for. This form has no such corner,
 * and it is the same `min(max(…), …)` shape `STAGING_WIDTH_CSS` above already uses.
 *
 * At `--ui-scale: 1` — every viewport ≥1280×720 — `30vh` ≥ 216px > 168px and ≤ 55vh, so this
 * resolves to exactly `30vh`, byte-identical to what shipped (hazard **H8**).
 */
const STAGING_HEIGHT_CSS = `min(max(${STAGING_HEIGHT_VH}vh, ${STAGING_MIN_HEIGHT_PX}px), ${STAGING_MAX_HEIGHT_VH}vh)`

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
 *  [Iteration 6, Stream J2, doc 12 §2.1] `width` REPLACED the old flat `'27vw'` guess with the
 *  panel's real two-column content: two `DETAIL_CARD_WIDTH_PX` columns + the row's own gap + the
 *  modal's own padding and borders. Deliberately a fixed/calc width, not a vw one: the content it
 *  holds is itself fixed-px, so a vw width would either clip that content on a narrow window or
 *  waste space on a wide one — the exact "27vw is far more than that needs" problem restated.
 *
 *  [Iteration 13, M8] …and now the fixed-px half of that scales, because the content does too:
 *  `ResourceModal.tsx` renders its columns at `scaledPx(DETAIL_CARD_WIDTH_PX, uiScale)`. Resolves
 *  to `calc(232px + 2px + 3 * 8px)` = **258px at `--ui-scale: 1`, byte-identical to the shipped
 *  value**, and to 130px at `--ui-scale: 0.5` — which is exactly `2 × 58 + 2 + 3 × 4`, i.e. still
 *  precisely its own content. The borders are outside the scaled term on purpose (see
 *  `MODAL_BORDER_PX`). */
export const RESOURCE_BUILD_PLACEMENT: ModalPlacement = {
  top: '2.5vh',
  left: `${STAGING_LEFT_BASE_VW}vw`,
  right: 'auto',
  width: RESOURCES_WIDTH_CSS,
  bottom: 'var(--hud-safe-bottom)',
  height: 'auto',
}

/** [Iteration 6, Stream J2, doc 12 §2.2 — "renamed, shorter, moved left"]
 *
 *  - `left`: Resources' own `1vw` left edge, plus Resources' own resolved width, plus ONE more
 *    `--space-2` panel-to-panel gap so Staging sits flush against — not on top of — Resources.
 *    258px + 8px = 266px past Resources' own left edge at `--ui-scale: 1`.
 *  - `height`: `30vh`, down from `42vh` — a deliberate ~29% reduction, sized to keep visible room
 *    for the canvas plus the Requested/Available readout rows below it while meaningfully growing
 *    the map band beneath it (see `mapDropBandPx` below).
 *
 *    **[live device defect] …which it stopped doing on a short viewport.** `30vh` of a 393px-tall
 *    landscape phone is 117.9px against ≈86px of chrome that cannot scale (text at its floor), so
 *    the drop canvas the whole panel exists for was 21.7px tall — the maintainer's *"WAY too
 *    thin"*. `height` is now `STAGING_HEIGHT_CSS`: `30vh` whenever the viewport is tall enough for
 *    it (every viewport ≥720px tall, desktop included — the resolved height at ≥1280×720 is
 *    unchanged to the pixel, hazard H8), with an unscaled floor below that. See
 *    `STAGING_MIN_HEIGHT_PX` for why the floor does NOT scale and what it costs the map band.
 *
 *  **This is the geometry M6/D2's own negative test used to pin as UNCHANGED
 *  (`buildLayout.test.ts`, "STAGING_PLACEMENT is untouched") — that pin is Stream J's to break,
 *  on purpose, per the plan (doc 12 §2.2). `buildLayout.test.ts` now pins THIS geometry with the
 *  same rigour instead of the old one.**
 *
 *  [Iteration 13, M8, doc 03 §5.2] `width` is no longer a bare `38vw`. It is `38vw` *whenever the
 *  viewport can afford it* — which includes every reference viewport and every desktop size, so
 *  the resolved rect at ≥1280×720 is unchanged to the pixel (hazard H8) — and shrinks toward its
 *  own canvas floor below that, so the Inventory keeps a usable width instead of being pushed to
 *  a negative one. This is the `flex-shrink` half of doc 03 §5.2 step 3, expressed as CSS
 *  arithmetic on three `position: fixed` boxes rather than as an actual flex container; see this
 *  file's header for why that trade was taken. `top` is unchanged. */
export const STAGING_PLACEMENT: ModalPlacement = {
  top: '2.5vh',
  left: `calc(${STAGING_LEFT_BASE_VW}vw + ${RESOURCES_CONTENT_CSS} + ${STAGING_SPACE2_COUNT} * var(--space-2))`,
  right: 'auto',
  width: STAGING_WIDTH_CSS,
  height: STAGING_HEIGHT_CSS,
}

/** [Iteration 6, Stream J2, doc 12 §2.3 — "Inventory — bigger. Takes the remaining width and
 *  full bar-aware height."] Renamed from `BUILDING_PLACEMENT` (the constant only — see this
 *  file's header comment for why `BuildingModal.tsx`'s own component/class names are untouched
 *  here). `top`/`right`/`bottom` are UNCHANGED from Stream D's fix; `left` and `width` were
 *  Stream J's deliberate change:
 *
 *  - `left`: exactly one `--space-2` past Staging's own resolved right edge, at every viewport
 *    width, by construction (not just checked at one reference size — see
 *    `INVENTORY_SPACE2_COUNT`'s derivation above and this module's `describe('no overlap...')`
 *    test). **[Iteration 13, M8]** It is now chained off `STAGING_WIDTH_CSS` — Staging's REAL
 *    resolved width — instead of a hard-coded `39vw` that silently assumed Staging was always
 *    `38vw`. At `--ui-scale: 1` the two are the same number (`1vw + 38vw` = `39vw`), so the
 *    resolved left edge at ≥1280×720 is unchanged; below it, Inventory's left edge follows
 *    Staging's shrink, which is what stops its `auto` width going negative.
 *  - `width: 'auto'` — REQUIRED alongside both `left` AND `right` being set: `.hud-modal` hard-
 *    codes `width: var(--modal-w)` in CSS, so a placement that sets `left`/`right` but leaves
 *    `width` undefined would have the CSS width silently win, the same `height: 'auto'` trap
 *    Stream D's own doc comment above already documents for the vertical axis (doc 06 §2.3) —
 *    this is that trap's horizontal twin. With `width: 'auto'`, the browser computes the width as
 *    exactly the space between `left` and `right`, which is precisely "takes the remaining
 *    width" (doc 12 §2.3) — literally, not approximately, at any viewport size. **Kept in
 *    Iteration 13 deliberately**: `auto` is what guarantees the panel's right edge is `1.5vw`
 *    from the viewport edge and therefore can never overhang the screen, whatever its left edge
 *    does. The width FLOOR that a `min-width` would have provided is instead enforced one panel
 *    to the left, in `STAGING_AVAILABLE_CSS`, where it can be honoured by yielding space rather
 *    than by overflowing. */
/**
 * [maintainer, live device] *"On mobile devices, make the inventory ui (right modal) stretch over
 * the entire height of the screen."*
 *
 * The two vertical terms are routed through custom properties **whose fallbacks are the shipped
 * values verbatim**, so this object resolves byte-identically wherever nothing overrides them —
 * which is every viewport except the phone-sized ones `BuildOverlay.css`'s media query names, and
 * every test that reads these strings. That indirection is the mechanism, and it is here rather
 * than in CSS because a `ModalPlacement` becomes an INLINE STYLE: a stylesheet rule cannot override
 * one without `!important`, whereas a custom property redefined on `:root` is read by the inline
 * `var()` itself. Same result, no specificity war, and the override stays declarative.
 *
 * ⚠ Only the INVENTORY panel takes this. Staging and Resources keep their own `2.5vh`/
 * `--hud-safe-bottom` literals — deliberately, because `stagingRectPx`/`mapDropBandPx` compute the
 * free map drop band from `0.025 * viewportHeightPx` and Staging's own height as NUMBERS. Routing
 * those two through a var that a media query moves would leave the band math describing a layout
 * that is no longer on screen, and the band is what a staged unit's drag-to-map release is tested
 * against. The Inventory's vertical extent feeds none of that arithmetic — checked, not assumed.
 */
export const INVENTORY_PLACEMENT: ModalPlacement = {
  top: 'var(--build-inventory-top, 2.5vh)',
  left: `calc(${STAGING_LEFT_BASE_VW}vw + ${RESOURCES_CONTENT_CSS} + ${INVENTORY_SPACE2_COUNT} * var(--space-2) + ${STAGING_WIDTH_CSS})`,
  right: `${INVENTORY_RIGHT_VW}vw`,
  width: 'auto',
  bottom: 'var(--build-inventory-bottom, var(--hud-safe-bottom))',
  height: 'auto',
}

/** @deprecated Byte-identical alias of `INVENTORY_PLACEMENT`.
 *
 *  It was kept SOLELY so `buildComposition.test.ts` kept compiling against the old name. **That
 *  consumer is gone**: the Build-overlay live-device fix pass rewrote that file's rect construction
 *  to read the pure resolvers (`buildPanelEdgesPx`/`stagingRectPx`) instead of `parseFloat`-ing the
 *  placement strings, because the parse had been silently yielding `NaN` since M8 — see that file's
 *  own comment. The alias survives only as `buildLayout.test.ts`'s identity pin, and nothing in
 *  `src/**` outside a test imports it; a future cleanup may delete both together. Mirrors
 *  `buildStepFlow.ts`'s own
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
// [Iteration 13, M8 — done-when 1] …except that it WAS optimistic, in one specific way, and that
// was the actual defect: nothing clamped the returned rect to the viewport. At 393×852 it reported
// a 149.3px-wide band of which only 123.1px existed. (It was NOT negative and the drop surface did
// not cease to exist — 82% of it was on screen. Doc 04 §2's M8 box records that an earlier draft
// claimed otherwise and that the claim was unfalsifiable; do not restore that framing.) Every rect
// returned below is now clamped into `[0, viewport]` on both axes, and ordered
// (`left ≤ right`, `top ≤ bottom`), so "the band is non-empty" and "the band is reachable" are the
// same assertion again.
//
// [Iteration 13, M8 — hazard H1] `--bottom-h` used to be mirrored here as a bare
// `clamp(120, .165h, 200)`. M1 scaled it to `clamp(calc(120px * s), 16.5vh, calc(200px * s))`, so
// the bare mirror silently disagreed with the browser at every phone viewport — and, because
// `--bottom-h` is where the band's BOTTOM edge comes from, it disagreed about the size of the drop
// surface itself. `bottomBarHeightPx` now takes the scale.
//
// The LeftRail is deliberately NOT clamped against, and the reason is arithmetic rather than an
// omission: `--rail-w` is `clamp(calc(140px * s), 12.5vw, calc(220px * s))`, so it can never
// exceed `220 * s`, while the band's left edge is Staging's own left edge, which is never less
// than `232 * s + 4 * 8 * s` = `264 * s`. The rail therefore cannot reach the band at ANY viewport
// or scale, and mirroring a third CSS token here to prove it would only add a fourth thing for
// hazard H1 to break. `buildLayout.test.ts` asserts the `220 * scale` bound directly instead.
// ---------------------------------------------------------------------------------------------

function clampPx(min: number, value: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}

/**
 * PURE. `index.css`'s `--bottom-h` — `clamp(calc(120px * var(--ui-scale)), 16.5vh,
 * calc(200px * var(--ui-scale)))` — resolved to px at a given viewport height and scale.
 *
 * Exported because it is one of the two mirrors hazard **H1** names, and a mirror nobody can test
 * directly is a mirror that drifts. Note the non-obvious result doc 03 §2.4 calls out: on a tall
 * portrait phone (393×852, scale 0.5) this lands on the scaled MAX (100px), not the scaled min,
 * because `16.5vh` of 852px is 140.6px.
 *
 * [Iteration 14, M1 (docs/agents/tasks/iteration14/02-architecture.md §2.2)] The bottom bar this
 * function is named for no longer exists as chrome — it was deleted, and the former bar's
 * contents now float over the map as three independently bottom-anchored clusters. This function's
 * RETURN VALUE is unchanged (same clamp, same numbers), because the question it answers survives
 * the chrome's deletion intact: "how tall is the reserve band the floating HUD occupies at the
 * bottom of the screen" — still what `mapDropBandPx` below needs for the Staging→map drop
 * band's bottom edge, and still true precisely because the clusters cover exactly as much of the
 * bottom of the screen as the old bar's box did.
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

/** The three panels' resolved horizontal edges at a given viewport width — the whole row, in one
 *  value. Added by M8 so the milestone's central regression claim ("at 1280×720 the three panels'
 *  resolved rects are identical to today's measured values", hazard **H8**) can be asserted as one
 *  numeric fact rather than reconstructed from three helpers. */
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
  return INVENTORY_MIN_TILE_PX * scale + MODAL_BORDERS_PX + INVENTORY_MIN_SPACE2_COUNT * space2Px(scale)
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

/** PURE. `STAGING_SHRINK_WIDTH_CSS`'s TS mirror — the width Staging took while it was the row's
 *  PREFERRED panel: `38vw` while there is room for it, then a shrink that pays for the Inventory's
 *  minimum, then a floor of its own, then the row's hard ceiling. No longer the answer on its own
 *  (see `stagingWidthPx`), but still the term that decides the split on a viewport too narrow for
 *  the Inventory's fixed width. */
function stagingShrinkWidthPx(viewportWidthPx: number, scale: number): number {
  const hardRemaining = stagingHardRemainingPx(viewportWidthPx, scale)
  const available = hardRemaining - inventoryMinWidthPx(scale)
  return Math.min(
    Math.max(STAGING_MIN_PX * scale, Math.min((STAGING_WIDTH_VW / 100) * viewportWidthPx, available)),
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
 * PURE. The Inventory's resolved width (px) — `INVENTORY_WIDTH_CSS`'s TS mirror, and now the panel
 * the row is sized around. See that constant for the three steps and the mobile branch.
 *
 * ⚠ `fixedIfFits` spells the same `min(fixed, gate × N)` the CSS does rather than the `if` a
 * reader would write here. That is deliberate: `buildLayout.test.ts` evaluates the shipped CSS
 * string and asserts it agrees with this function, so a cleaner conditional would disagree with it
 * inside the sub-0.05px window the multiplier cannot resolve — a difference no viewport in the
 * table would show and every future property test would.
 */
export function inventoryWidthPx(viewportWidthPx: number, scale: number): number {
  const hardRemaining = stagingHardRemainingPx(viewportWidthPx, scale)
  const fixed = inventoryFixedWidthPx(scale)
  const affordable = hardRemaining - STAGING_MIN_PX * scale
  const shrink = Math.max(0, hardRemaining - stagingShrinkWidthPx(viewportWidthPx, scale))
  const fixedIfFits = Math.min(fixed, Math.max(0, affordable - fixed) * INVENTORY_FIT_GATE_MULTIPLIER)
  return Math.min(fixed, Math.max(shrink, fixedIfFits))
}

/** PURE. Staging's resolved width (px) — `STAGING_WIDTH_CSS`'s TS mirror. Everything the row has
 *  left once the Inventory has taken its own width. */
export function stagingWidthPx(viewportWidthPx: number, scale: number): number {
  return Math.max(0, stagingHardRemainingPx(viewportWidthPx, scale) - inventoryWidthPx(viewportWidthPx, scale))
}

/**
 * PURE. Staging's resolved HEIGHT (px) at a given viewport height — `STAGING_HEIGHT_CSS`'s TS
 * mirror, and a third instance of hazard **H1**: `stagingRectPx` used to spell this as a bare
 * `0.3 * viewportHeightPx` inline, which was correct only for as long as the placement said
 * `'30vh'` and nothing else. It is a named function now for the same reason `space2Px` and
 * `bottomBarHeightPx` are — `buildLayout.test.ts` evaluates the shipped CSS string and asserts it
 * agrees with this function at five viewports, so the two cannot drift silently.
 *
 * Deliberately takes only the viewport HEIGHT, not the scale: none of its three terms scales (see
 * `STAGING_MIN_HEIGHT_PX`). Adding a `scale` parameter "for symmetry" would invite a future edit to
 * use it.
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

/** Staging's own resolved rect (px) at a given viewport. Exported so a test can check Inventory's
 *  resolved left edge (`inventoryLeftEdgePx`) against Staging's own resolved right edge directly,
 *  at any viewport width — the actual "no overlap" claim, not just the band's own lower bound.
 *
 *  [Iteration 13, M8] `scale` is optional and defaults to `computeUiScale(w, h)` — the SAME pure
 *  function `hud/UiScale.tsx` writes `:root`'s `--ui-scale` from, so the default is not a guess
 *  about the live value, it IS the live value's definition. The parameter exists for callers that
 *  already hold the store's scale (`state/uiScale.ts`'s `useUiScale()`) and for tests that want to
 *  pin a specific scale. Defaulting it to `1` was rejected: that is precisely the "assume desktop
 *  and be silently wrong on a phone" shape hazard H1 is about. */
export function stagingRectPx(
  viewportWidthPx: number,
  viewportHeightPx: number,
  scale: number = computeUiScale(viewportWidthPx, viewportHeightPx),
): EdgeRect {
  const { staging } = buildPanelEdgesPx(viewportWidthPx, scale)
  const top = 0.025 * viewportHeightPx // 2.5vh
  // …and the bottom edge is `stagingHeightPx` — NOT a bare `0.3 * h`, which is what it said while
  // the placement said `'30vh'` and would have gone on saying after the height gained its floor.
  return { left: staging.left, top, right: staging.right, bottom: top + stagingHeightPx(viewportHeightPx) }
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
 *
 * [Iteration 13, M8 — done-when 1] **Clamped to the viewport.** The returned rect is always
 * `0 ≤ left ≤ right ≤ viewportWidth` and `0 ≤ top ≤ bottom ≤ viewportHeight`, so every pixel it
 * reports is a pixel that exists. Before this it reported Staging's raw column, which at a
 * portrait phone ran 26.3px off the right edge of the screen — a non-empty answer that a test
 * could assert and pass while a quarter of the band was unreachable.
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
