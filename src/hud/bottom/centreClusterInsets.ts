/**
 * centreClusterInsets.ts — Iteration 14, M1b (closes docs/agents/tasks/iteration14/
 * 08-open-questions.md Q2: "How the centre cluster learns its bounds").
 *
 * Pure geometry consumed by `BottomHud.tsx` only. Lives in its own module rather than being
 * exported straight from `BottomHud.tsx` because `.oxlintrc.json`'s `react/only-export-components`
 * (`allowConstantExport: true`) is this codebase's standing statement that a `.tsx` component file
 * exports components and constants, not functions — the same rule `combatBackdropPlane.ts`
 * (beside `CombatBackdrop.tsx`) and `CardPlaceholderFace.tsx`'s own header already follow.
 *
 * M1 originally shipped the centre cluster with a plain CSS interim
 * (`left: 50%; transform: translateX(-50%)`) because the pure size table needed to compute real
 * insets (`bottomCardSizes.ts`, `handLayout.ts`) was M4's deliverable and did not exist yet. M4
 * has since landed, so `centreClusterInsets` below replaces that interim per Q2's default:
 * "compute both insets in TypeScript from the same pure size table
 * (`bottomCardSizes.ts` + `handHoverOvershootPx` + the resource panel's own width), and write them
 * as inline `left`/`right` styles." The rejected alternative was a `ResizeObserver` on the two
 * outer clusters — this file adds no measurement and no `ResizeObserver`.
 *
 * [Iteration 14, M1c, 02-architecture.md §5] The phone case is decided HERE, not in
 * `BottomHud.css`. §5's own CSS block includes `.hud-bottom-hud__cluster--centre { left: 0;
 * right: 0; ... }`, but M1b (above) made this cluster's `left`/`right` inline styles — and inline
 * styles always beat a stylesheet rule, with no specificity war to even show it happening. Pasting
 * §5's block verbatim into `BottomHud.css` would compile clean, read correctly in review, and do
 * nothing: the inline `left`/`right` this file already computes would silently win every time.
 * Rather than ship dead CSS that LOOKS like the fix, the phone branch is folded into
 * `centreClusterInsets` itself, so there is exactly one code path deciding this cluster's
 * position, on every viewport. `isPhoneSizedViewport` (`phoneViewport.ts`) is the same threshold
 * `PHONE_MEDIA_QUERY` encodes for CSS — this is TypeScript's licensed use of it, not a second,
 * hand-typed width gate (hazard H6).
 */
import { handCardWidthPx, pileCardWidthPx } from '../common/bottomCardSizes'
import {
  DEFAULT_HAND_CONFIG,
  handContainerWidth,
  handHoverOvershootPx,
  handMaxFanWidthPx,
} from '../common/handLayout'
import type { HandLayoutConfig } from '../common/handLayout'
import { isPhoneSizedViewport } from '../common/phoneViewport'

/**
 * The left cluster's own content width (px): resource panel + faction panel + Inventory button +
 * the two gaps between them. Everything is scaled by `--ui-scale`; `--rail-w`/`--hud-gap`
 * themselves are NOT folded in here — `centreClusterInsets` below references those two CSS custom
 * properties directly via `calc()` instead of re-deriving `--rail-w`'s own `vw`-clamp formula in
 * TypeScript (that formula is mirrored nowhere else in this codebase either —
 * `state/tokenBudget.test.ts` mirrors it locally for its own assertions, the same pattern used
 * here for the terms below).
 *
 * Neither `FactionPanel.tsx` nor `InventoryButton.tsx` exports a pure width function, and this
 * milestone's file scope is `hud/bottom/BottomHud.tsx`/`.css` (+ this sibling module), so the
 * three literal terms below cannot be `import`ed the way `bottomCardSizes.ts`'s functions are.
 * They are PORTED (not hand-derived) from `docs/agents/tasks/iteration14/verify-geometry.mjs`'s
 * own left-cluster breakdown (04-cards-piles-hand.md §2.3): the resource panel term (100) mirrors
 * `ResourceSummaryPanel.tsx`'s unexported `RESOURCE_FIELD_WIDTH_PX`; the badge term (56) mirrors
 * `FactionPanel.tsx`'s `BADGE_SIZE_PX`; the name (70) and button (92) terms are that script's own
 * measured footprints — the Inventory button's true width is intrinsic to its fixed "Inventory"
 * label, not a formula, so there is no more precise number to port. If any of the three owning
 * files' real sizes drift, this drifts with them silently — a known limitation of this
 * milestone's file-scope restriction, not an oversight.
 *
 * [Iteration 14, M1c] `isPhone` selects `verify-geometry.mjs`'s OTHER left-cluster formula, the one
 * that models 02-architecture.md §5's compaction: `FactionPanel.css`/`InventoryButton.css` hide the
 * leader's name and the button's label under `PHONE_MEDIA_QUERY`, so the name term and the
 * badge-to-name gap drop out, and the button's own footprint shrinks from 92 (label width) to 36
 * (its padding-only, label-less footprint) — both PORTED from that script's `left` term, not
 * re-derived. At 393×852 (scale 0.5) this evaluates to 110.0px; at 852×393 (scale ≈0.546, hazard
 * H9) to ≈119.9px — 04 §2.3's own phone rows.
 */
export function leftClusterContentWidthPx(scale: number, isPhone: boolean): number {
  const resource = 100 * scale + 8 * scale + 2 // field (RESOURCE_FIELD_WIDTH_PX) + padding (--space-1 x2) + border (1px x2, unscaled)
  if (isPhone) {
    const badge = 56 * scale // BADGE_SIZE_PX, no gap/name — FactionPanel.css hides the name
    const button = 36 * scale // InventoryButton's label-less footprint — InventoryButton.css hides the label
    const gaps = 2 * (8 * scale) // still two gaps: resource<->faction, faction<->button
    return resource + badge + button + gaps
  }
  const faction = 56 * scale + 8 * scale + 70 * scale // badge (BADGE_SIZE_PX) + gap + name
  const button = 92 * scale
  const gaps = 2 * (8 * scale) // two --hud-gap-equivalent gaps between the three children
  return resource + faction + button + gaps
}

/**
 * The right cluster's own content width (px): the hand's resting footprint (never the hover one —
 * the D2 rule `handContainerWidth` itself documents), the widest hover overshoot it needs
 * clearance for, a gap, and the two piles. Fully derived from the pure size table
 * (`bottomCardSizes.ts`, `handLayout.ts`) — no literals, unlike the left cluster above.
 */
export function rightClusterContentWidthPx(
  viewportWidthPx: number,
  viewportHeightPx: number,
  scale: number,
  handCount: number,
): number {
  const cfg: HandLayoutConfig = {
    ...DEFAULT_HAND_CONFIG,
    cardWidth: handCardWidthPx(viewportWidthPx, viewportHeightPx, scale),
    maxFanWidthPx: handMaxFanWidthPx(viewportWidthPx),
  }
  const handWidth = handContainerWidth(handCount, cfg)
  const overshoot = handHoverOvershootPx(handCount, cfg)
  const gap = 8 * scale
  const pilesWidth = 2 * pileCardWidthPx(viewportWidthPx, viewportHeightPx, scale) + gap
  return handWidth + overshoot + gap + pilesWidth
}

/**
 * The centre cluster's `left`/`right`/`bottom` insets, computed from the pure size table rather
 * than measured (Q2's default). PURE — no DOM, no store — so it is exactly what
 * `BottomHud.centreInsets.test.ts` calls, and exactly what `BottomHud.tsx` spreads onto the
 * cluster's inline `style` — the one place this cluster's position is decided (see this module's
 * header re: M1c/hazard H6).
 *
 * On a phone-sized viewport (`isPhoneSizedViewport`, `phoneViewport.ts`) 02-architecture.md §5
 * applies: the cluster is raised onto its own full-width row above the other two, so `left`/
 * `right` are the literal `'0'`/`'0'` §5's CSS block specifies and `bottom` is raised by
 * `--bottom-h` above the shared `var(--safe-bottom)` anchor every cluster otherwise uses. `bottom`
 * is `undefined` off the phone branch so `BottomHud.tsx` omits it from the inline style entirely
 * and `BottomHud.css`'s shared `.hud-bottom-hud__cluster { bottom: var(--safe-bottom); }` rule
 * applies unopposed — there is no separate desktop `bottom` value for this function to compute.
 *
 * Off the phone branch, each of `left`/`right` is a `calc()` string: `var(--rail-w)`/
 * `var(--hud-gap)` are read live from the CSS custom properties the left/right clusters themselves
 * already anchor to (`BottomHud.css`'s `.hud-bottom-hud__cluster--left`/`--right` rules, unchanged
 * by this milestone) rather than re-derived numerically, plus the JS-computed cluster content width
 * above. This is that same "same pure size table" Q2 names, expressed so the browser — not this
 * function — resolves the one term (`--rail-w`'s `vw`-clamp) that has no pure TS mirror anywhere
 * in this codebase.
 */
export function centreClusterInsets(
  viewportWidthPx: number,
  viewportHeightPx: number,
  scale: number,
  handCount: number,
): { left: string; right: string; bottom?: string } {
  if (isPhoneSizedViewport(viewportWidthPx, viewportHeightPx)) {
    return { left: '0', right: '0', bottom: 'calc(var(--safe-bottom) + var(--bottom-h))' }
  }
  const left = Math.round(leftClusterContentWidthPx(scale, false))
  const right = Math.round(
    rightClusterContentWidthPx(viewportWidthPx, viewportHeightPx, scale, handCount),
  )
  return {
    left: `calc(var(--rail-w) + var(--hud-gap) + ${left}px + var(--hud-gap))`,
    right: `calc(var(--hud-gap) + ${right}px + var(--hud-gap))`,
  }
}
