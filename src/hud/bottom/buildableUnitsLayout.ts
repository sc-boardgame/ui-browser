/**
 * Pure grid-column geometry for `<BuildableUnits>`'s tile grid (live device defect follow-up,
 * item 3 of the milestone report).
 *
 * The grid's resolved height is dominated by ROW-HEIGHT accumulation, not any single unscaled
 * literal: each row is `.hud-buildable-units__swatch`'s height (`22px * var(--ui-scale)`) plus
 * `.hud-buildable-units__tile`'s own gap (`2px * var(--ui-scale)`) plus
 * `.hud-buildable-units__label`'s line-box height — and that label is 8px font-size / 1.1
 * line-height, ALREADY at the ~16px text floor (doc 03 §2.3) and deliberately left unscaled (see
 * `BuildableUnits.css`'s own comment). Below the reference viewport that per-row label height
 * does not shrink, so enough rows can still outgrow `--bottom-h`'s content box even after the
 * CSS-half fix scaled everything else in the row (`bottomBarScaling.test.ts`'s own header tells
 * this same story for `ResourceSummaryPanel`) — measured ≈69.0px against a ≈64.5px content box
 * at 852×393 for the 11-unit Terran roster `engine/fixtures/playerView.ts` ships (3 rows of 4).
 *
 * Neither the label's font-size nor its already-scaled siblings can shrink further without
 * either breaking the text floor or moving DESKTOP geometry (hazard H8 — any further multiplier
 * on an already-`Npx * var(--ui-scale))` term changes its value AT SCALE 1 too). The lever that's
 * actually free: the grid is currently a fixed 4 columns regardless of viewport, so the roster
 * always wraps into `ceil(count / 4)` ROWS. Fewer rows means less vertical accumulation — trading
 * it for more WIDTH, which `.hud-bottom-bar`'s horizontal scroll already exists to absorb (M7,
 * doc 03 §3: "the fix is more scrolling, not a lower floor").
 *
 * `buildableColumns` returns exactly `BASE_COLUMNS` (4) at `scale === 1` — `Math.ceil(4 / 1) ===
 * 4` — so desktop's column count, and therefore its row count and resolved height, is BYTE
 * IDENTICAL to before this fix (hazard H8, asserted numerically in `bottomBarScaling.test.ts`).
 * Below the reference viewport it grows, so the same roster wraps into fewer, wider rows. The
 * component applies this INLINE (`style={{ gridTemplateColumns: ... }}`) at the point of use,
 * exactly like `CardHand.tsx`'s `scaledPx(DEFAULT_HAND_CONFIG.cardWidth, uiScale)` — the CSS
 * file's own `grid-template-columns: repeat(4, 1fr)` stays the authored "what it is at 1×" value
 * (doc 03 §2.5's pattern) and is only ever the desktop default.
 */

/** The grid's authored column count at `--ui-scale: 1` — mirrors `BuildableUnits.css`'s
 *  `.hud-buildable-units__grid { grid-template-columns: repeat(4, 1fr); }` verbatim. */
export const BUILDABLE_BASE_COLUMNS = 4

/**
 * PURE. Column count for the buildable-unit tile grid at a given `--ui-scale`. Exactly
 * `BUILDABLE_BASE_COLUMNS` at scale 1 (hazard H8); grows below it so a fixed roster wraps into
 * fewer, wider rows as the viewport shrinks. `scale` is always in `(0, 1]` in practice
 * (`computeUiScale`'s own range), so `4 / scale` never divides by zero, but the function does not
 * assume that — a `scale` of 0 or below returns `BUILDABLE_BASE_COLUMNS` rather than `Infinity`
 * or a negative column count.
 */
export function buildableColumns(scale: number): number {
  if (scale <= 0) return BUILDABLE_BASE_COLUMNS
  return Math.max(BUILDABLE_BASE_COLUMNS, Math.ceil(BUILDABLE_BASE_COLUMNS / scale))
}

/** PURE. Row count for `count` tiles laid out in `columns` equal-width columns, left-to-right,
 *  top-to-bottom (the grid's own `grid-auto-flow: row` default) — `0` for an empty roster. */
export function buildableRows(count: number, columns: number): number {
  if (count <= 0) return 0
  return Math.ceil(count / columns)
}
