/**
 * uiScale — the `--ui-scale` token's pure definition + its TypeScript-side store (Iteration 13,
 * M1, docs/agents/tasks/iteration13/03-scaling-and-fit.md §2).
 *
 * Lives in `state/`, not `hud/`, for the same reason `placementStore.ts`/`confirmStore.ts` do
 * (see their own headers): both `scene/**` (M6's camera framing) and `hud/**` need it, and
 * `live/**` may read it without importing `hud/**`. `state/**` is importable from everywhere.
 *
 * `computeUiScale` is PURE — no DOM, no store — so it is testable with no jsdom, and so it can be
 * ported verbatim into two other places that must agree with it byte-for-byte:
 *   - `index.html`'s synchronous inline `<head>` script (a deliberate, pinned duplicate — see
 *     that file's comment and `uiScale.test.ts`, which reads the file's text and asserts
 *     agreement).
 *   - `docs/agents/tasks/iteration13/verify-geometry.mjs`, which this milestone's numbers were
 *     ported from rather than hand-derived.
 *
 * The render-nothing effect that keeps `:root` (and this store) in sync with the LIVE viewport is
 * `src/hud/UiScale.tsx` — kept out of this file so `state/**` stays DOM-free and importable from
 * `scene/**`/`live/**` without pulling React effects along.
 */
import { create } from 'zustand'

/** The viewport this app's geometry was authored against — the documented desktop minimum
 *  (ui-design/10-known-limitations.md: "target minimum ~1280×720"). Scale is 1 at or above it. */
export const UI_SCALE_REF_W = 1280
export const UI_SCALE_REF_H = 720

/** Below this the UI stops shrinking and starts scrolling instead (doc 03 §4). Chosen so the
 *  smallest panel chrome stays hit-testable rather than for any legibility reason — text has its
 *  own, gentler floor (`--ui-font-scale`, doc 03 §2.3). */
export const UI_SCALE_MIN = 0.5

/**
 * PURE. No DOM, no store. `--ui-scale`'s value for a given viewport: 1 at/above the reference
 * viewport (byte-identical to today — hazard H8), floored at `UI_SCALE_MIN` below it, and the
 * smaller of the width/height ratios in between so neither axis overflows.
 */
export function computeUiScale(viewportW: number, viewportH: number): number {
  const raw = Math.min(viewportW / UI_SCALE_REF_W, viewportH / UI_SCALE_REF_H)
  return Math.min(1, Math.max(UI_SCALE_MIN, raw))
}

/** PURE. Rounds a design-time px value (authored at `--ui-scale: 1`) to its scaled size. Used by
 *  TS consumers that pass plain px numbers rather than reading a CSS var (doc 03 §2.5 — `<Card
 *  width>` and friends). `Math.round` because a fractional pixel is a rendering artifact, not a
 *  meaningful size. */
export function scaledPx(px: number, scale: number): number {
  return Math.round(px * scale)
}

interface UiScaleStoreState {
  /** The live `--ui-scale` value, kept in sync with `:root` by `<UiScale/>`. `1` by default —
   *  same "desktop until proven otherwise" default as the CSS static declaration, so a TS
   *  consumer that reads this before `<UiScale/>`'s first effect run (or in a test that never
   *  mounts it) gets the desktop-identical value, not `0`/`undefined`. */
  scale: number
}

/** Not exported as the primary read API on purpose — `useUiScale()` below is. Exported for
 *  `<UiScale/>` (the one writer) and for tests. */
export const useUiScaleStore = create<UiScaleStoreState>(() => ({ scale: 1 }))

/** The live `--ui-scale`, for TS consumers that cannot read a CSS custom property (doc 03 §2.5). */
export function useUiScale(): number {
  return useUiScaleStore((s) => s.scale)
}
