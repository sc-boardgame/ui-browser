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
 * [Iteration 16 follow-up] `leftClusterContentWidthPx` is DELETED, and the centre cluster's `left`
 * inset lost its term along with it.
 *
 * The bottom HUD has no left cluster any more. Both of its members were removed by the same round
 * of maintainer asks — the resource overview ("the new player cards replace it") and the Inventory
 * button ("pressing the own player card should open the inventory") — so there is no content there
 * whose width the centre cluster has to clear.
 *
 * What the centre cluster must still clear on its left is `--rail-w`: the viewer's own
 * `.player-card--local` occupies that column at the bottom-left, exactly as `FactionPanel` did
 * before it. That term was always in the expression and stays; only the cluster-content term goes.
 * The centre cluster therefore gains the full former left-cluster width (222px at `--ui-scale: 1`)
 * — a real widening, and the correct one: that space is now empty.
 */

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
  const right = Math.round(
    rightClusterContentWidthPx(viewportWidthPx, viewportHeightPx, scale, handCount),
  )
  return {
    // Clears the local player card's column and nothing else — see the note above.
    left: `calc(var(--rail-w) + var(--hud-gap))`,
    right: `calc(var(--hud-gap) + ${right}px + var(--hud-gap))`,
  }
}
