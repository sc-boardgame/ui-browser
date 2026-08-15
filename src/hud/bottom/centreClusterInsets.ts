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
  handHoverRightReservePx,
  handMaxFanWidthPx,
} from '../common/handLayout'
import type { HandLayoutConfig } from '../common/handLayout'
import { isPhoneSizedViewport } from '../common/phoneViewport'

/**
 * The left cluster's own content width (px): the resource panel + the Inventory button + the ONE
 * gap between them. Everything is scaled by `--ui-scale`; `--rail-w`/`--hud-gap` themselves are
 * NOT folded in here — `centreClusterInsets` below references those two CSS custom properties
 * directly via `calc()` instead of re-deriving `--rail-w`'s own `vw`-clamp formula in TypeScript
 * (that formula is mirrored nowhere else in this codebase either — `state/tokenBudget.test.ts`
 * mirrors it locally for its own assertions, the same pattern used here for the term below).
 *
 * [Live feedback, iteration 14 follow-up — three related changes to this formula]
 *  1. `FactionPanel` no longer renders in the left cluster at all — it moved OUT of the map
 *     viewport entirely, to its own fixed position that shares no width budget with this cluster
 *     (`FactionPanel.css`'s own header; `BottomHud.tsx`'s own header, item 1). The badge/gap/name
 *     terms this function used to add (56 + 8 + 70 design-px) are GONE, not shrunk — there is no
 *     longer a faction contribution here at either the desktop or the phone-compacted figure.
 *  2. The Inventory button got bigger (`InventoryButton.css`'s own header: padding 6/10 -> 8/13,
 *     font 11 -> 12) — the ported footprint below moves with it: 92 -> 104 (labeled, desktop).
 *     Same caveat as before: `InventoryButton.tsx` exports no pure width function, and this
 *     milestone's file scope does not cover it, so the DESKTOP figure is a PORTED estimate (see
 *     `InventoryButton.css`'s own header for how it was derived), not a formula. If the button's
 *     real rendered size drifts from this estimate, this drifts with it silently — a known
 *     limitation, not an oversight (unchanged from the original caveat this replaces). [Live
 *     feedback follow-up #2 — mobile] The PHONE figure is no longer this same kind of estimate —
 *     see the `isPhone` branch's own comment below, where it changed from 42 (label-less,
 *     `* scale`) to a literal 44 (touch-target floor, unscaled).
 *  3. The left cluster now has only TWO children (was three), so there is only ONE gap between
 *     them (was two) — order does not matter for a width SUM, so the DOM-order swap
 *     (`BottomHud.tsx`'s own header, item 3: Inventory button now renders before the resource
 *     panel) changes nothing about this function's arithmetic.
 *
 * The resource panel term (100) still mirrors `ResourceSummaryPanel.tsx`'s unexported
 * `RESOURCE_FIELD_WIDTH_PX`, PORTED from `docs/agents/tasks/iteration14/verify-geometry.mjs`'s own
 * left-cluster breakdown, unchanged by this follow-up.
 *
 * [Iteration 14, M1c] `isPhone` still selects `verify-geometry.mjs`'s OTHER left-cluster formula,
 * the one that models 02-architecture.md §5's compaction — now narrowed to ONE thing, since
 * `FactionPanel`'s own phone rule was removed in this same follow-up (see that file's header for
 * why the name no longer needs hiding once it owns its own column): `InventoryButton.css` still
 * hides the button's label under `PHONE_MEDIA_QUERY`.
 *
 * [Live feedback, iteration 14 follow-up #2 — mobile, *"the inventory button is very small, does
 * not have text and is barely visible"*] The phone button's footprint below is no longer the old
 * `42 * scale` (a small, scale-proportional, label-less padding box). `InventoryButton.css`'s own
 * PHONE_MEDIA_QUERY block now gives the button a literal, UNSCALED ~44×44 CSS px touch target
 * (`min-width`/`min-height: 44px` — deliberately not `calc(Npx * var(--ui-scale))`, since the whole
 * point is a floor that does not shrink away at phone scale) plus a small dot-grid icon glyph
 * instead of the label. `44` here is PORTED from that stylesheet's own literal, the same "no width
 * formula exported, so this is an estimate one commit can silently drift from" caveat as before —
 * except now it is an exact literal, not an estimate, because `min-width` makes the rendered width
 * deterministic (the base rule's scaled padding plus the 16px icon never exceeds 44px at any phone-
 * range scale, so `min-width` always wins — see that stylesheet's own header for the arithmetic).
 * At 393×852 (scale 0.5) this evaluates to 104.0px; at 852×393 (scale ≈0.546, hazard H9) to
 * ≈109.32px — both comfortably inside the horizontal budget (04 §2.3's own phone rows, as amended
 * by this follow-up; the markdown table itself still shows the pre-follow-up figures).
 */
export function leftClusterContentWidthPx(scale: number, isPhone: boolean): number {
  const resource = 100 * scale + 8 * scale + 2 // field (RESOURCE_FIELD_WIDTH_PX) + padding (--space-1 x2) + border (1px x2, unscaled)
  const gap = 8 * scale // the ONE gap between the two remaining children
  if (isPhone) {
    // InventoryButton's phone touch-target floor (InventoryButton.css: `min-width: 44px`,
    // unscaled) — a literal, not a `* scale` term, on purpose (see header above).
    const button = 44
    return resource + button + gap
  }
  const button = 104 * scale // InventoryButton's labeled footprint — see InventoryButton.css's own header
  return resource + button + gap
}

/**
 * The right cluster's own content width (px): the hand's resting footprint (never the hover one —
 * the D2 rule `handContainerWidth` itself documents), the clearance it reserves on its right, a
 * gap, and the two piles. Fully derived from the pure size table (`bottomCardSizes.ts`,
 * `handLayout.ts`) — no literals, unlike the left cluster above.
 *
 * [Live feedback, *"the hand combat cards on the normal ui should be closer to the draw pile on the
 * right (when hovering the card hand should expand to the left)"*] The second term used to be
 * `handHoverOvershootPx` — the full per-side overshoot of a symmetric hover spread, reserved
 * permanently as the hand's `margin-right` (66px at 1280×720, 100px at 1920×1080). It is now
 * `handHoverRightReservePx`, which is 0–1px: the hovered fan shifts LEFT instead of spreading both
 * ways, so nothing but rounding slack is owed on the right. This is the SAME number `CardHand`
 * applies as its inline margin, imported rather than re-derived, so this model of the cluster's
 * width cannot drift from the cluster.
 *
 * The consequence, stated plainly: the right cluster is ~66/100px narrower at the two desktop
 * reference viewports, so the centre cluster gets that width back — and the hovered fan now reaches
 * `2 ×` the overshoot leftward, over the centre cluster's in-play strips. That overhang is
 * unmanaged BY DESIGN and always has been (04 §4.3, `CardHand.tsx`'s own header: "The LEFTWARD
 * overshoot stays unmanaged, deliberately: it reaches over the centre cluster, which is behind it
 * in DOM order and is a display-only strip") — this change doubles it rather than introducing it.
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
  const rightReserve = handHoverRightReservePx(handCount, cfg)
  const gap = 8 * scale
  const pilesWidth = 2 * pileCardWidthPx(viewportWidthPx, viewportHeightPx, scale) + gap
  return handWidth + rightReserve + gap + pilesWidth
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
