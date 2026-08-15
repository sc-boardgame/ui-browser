/**
 * combatLayout — the viewport shell's DOM/CSS layout, in one pure module (Iteration 8 part one,
 * doc 02 §2 / §6.1).
 *
 * Milestone **A.4** (doc 07 §3). Filled in from the Wave-0 skeleton, which seeded every constant
 * verbatim from doc 02 (a constant has no body to throw from, and B.1/B.2/B.4 needed importable
 * values from day one) while every function threw `not implemented: A.4`. A.4 owns this file and
 * `combatLayout.test.ts` beside it; no other milestone edits either.
 *
 * ## Why the whole vertical rhythm is one file
 *
 * The same discipline `hud/build/buildLayout.ts` established: the five bands live here as CSS-length
 * constants that `<CombatViewport>` writes onto its root element as custom properties, so changing
 * the rhythm is one edit and no component can drift out of agreement with another.
 *
 * ## This file holds ONLY DOM/CSS layout
 *
 * The 3D slot geometry is a separate pure module (`combatSceneLayout.ts`, doc 03 §3). They are
 * different coordinate systems, and a single file holding both is how `stagingLayout.ts`'s
 * predecessor constants drifted out of agreement with their own camera in the first place.
 *
 * ## The five bands (doc 02 §2), measured off `combat-design-figma-ROUGH.png` (1426 × 1026)
 *
 * | # | Band        | Figma px | Share | Contents                                        |
 * |---|-------------|----------|-------|-------------------------------------------------|
 * | 1 | Header      | 0–101    | 10%   | back button, title, two player names            |
 * | 2 | Staging     | 101–320  | 21%   | two dark panels, one per side                   |
 * | 3 | Battlefield | 320–770  | 44%   | **canvas only** — no DOM (`flex: 1`, the remainder) |
 * | 4 | Modules     | 770–870  | 10%   | "Active Modules" 2D strip, one per side         |
 * | 5 | Hands       | 870–1026 | 15%   | opponent backs (left), viewer hand (right)      |
 *
 * Band 3 is the **remainder**, not a fixed share: it absorbs an unusual viewport aspect, and it is
 * the one band whose content already handles being reframed, because the camera's framing maths
 * takes the live canvas aspect as a parameter (doc 03 §2.4).
 *
 * The canvas itself is **full-bleed**, spanning all five bands — (a) the Figma shows the background
 * continuing up behind the staging panels, and (b) a canvas that resized when a band's height
 * changed would re-derive its projection mid-drag, and the drag's hit test is the exact inverse of
 * that projection (doc 02 §2).
 */
import type { ModalPlacement } from '../common/Modal'

// ---------------------------------------------------------------------------------------------
// 1. Band heights — the CSS custom-property values (doc 02 §2, §6.1)
// ---------------------------------------------------------------------------------------------

/**
 * `--combat-header-h`. Clamped so the header never vanishes on a very short viewport (doc 02 §7).
 *
 * ⚠ **Iteration 13, M9 — investigated scaling this via `--ui-scale`, deliberately left unscaled.**
 * Doc 03 §2.4's general pattern multiplies a `clamp()`'s fixed-px terms by `var(--ui-scale)` (see
 * `--rail-w`/`--bottom-h`/`--topbar-h` in `index.css`). Two independent reasons this constant does
 * NOT follow that pattern:
 *  1. **Unnecessary.** `combatLayout.test.ts`'s M9 additions prove the shipped, UNSCALED four bands
 *     plus `COMBAT_BATTLEFIELD_MIN_H_PX` already sum to well under 100dvh at both 393×852 and
 *     852×393 (margins of ~280px and ~48px respectively) — there is no fit problem here for scaling
 *     to solve.
 *  2. **Blocked.** `CombatViewport.test.tsx` — not an M9-owned file (it is `CombatViewport.tsx`'s
 *     test, and M9 owns only `CombatViewport.css`) — pins this exact literal string byte-for-byte
 *     (`'the four band-height constants have not moved from the values H7 was solved against'`),
 *     because `combatSceneLayout.ts`'s camera fit (frozen, hazard H7 from iteration 8, distinct from
 *     this iteration's H6) is numerically solved against band 4's top edge, which is a direct
 *     function of this value. Changing it would require editing a file outside this milestone's
 *     ownership; not done. See the M9 task report.
 *
 * The three `vh`-only bands below (`COMBAT_STAGING_H`/`COMBAT_MODULES_H`/`COMBAT_HANDS_H`) have no
 * fixed-px term to scale in the first place, so this note is specific to this one constant.
 *
 * ⚠ **Iteration 14, floating-HUD task — this is now a reserve band, not a bar height.** Doc
 * 02-architecture.md §1–§2's precedent for the bottom bar applies here unchanged: the maintainer
 * asked for "the top bar" removed, and what was removed was its CHROME
 * (`.hud-combat__band--header`'s `background`, `CombatHeader.tsx`'s own root background) —
 * `CombatViewport.css`'s own CORRECTION for item 7/this task has the mechanism. This value's
 * `clamp()` is byte-identical to what it always was and still governs exactly the same thing it
 * always did: how tall band 1's flex-basis is, which is what `combatSceneLayout.ts`'s frozen camera
 * fit (H7) is solved against. What changed is only what nothing draws inside that height any more —
 * it is the height of the strip the back button, both name chips and the title float within, not
 * the height of an opaque bar. Reason 2 above (H7 pins this literal byte-for-byte) is the reason
 * this comment is corrected in place rather than this constant being renamed. */
export const COMBAT_HEADER_H = 'clamp(44px, 7vh, 64px)'

/** `--combat-staging-h`. Fixed height with internal `overflow-x: auto`, so a side holding many
 *  leftover units never grows band 2 and pushes the battlefield off-screen (doc 02 §2.2).
 *
 * ⚠ **Live device defect follow-up (maintainer report: "the staging areas are too big").**
 * Investigated whether THIS constant's share of viewport height is the culprit, and it is not — a
 * bare `vh` token's share of viewport height cannot vary with viewport height at all (21% at
 * 1280×720, 393×852 AND 852×393 alike, `combatLayout.test.ts`'s M9 pins plus
 * `combatStagingScaling.test.ts`'s own arithmetic), so band 2 is exactly as proportioned on a phone
 * as on desktop. Retuning this value on a phone specifically was also considered and rejected as
 * BLOCKED, for the identical two reasons `COMBAT_HEADER_H`'s comment above already gives — most
 * importantly reason 2: `CombatViewport.test.tsx`'s H7 block pins all four band-height constants
 * (this one included) byte-for-byte, because `combatSceneLayout.ts`'s frozen camera fit is solved
 * against band 4's top edge, a fixed fraction of canvas height that is a direct function of all four
 * together — changing any one, on any viewport, silently invalidates that fit. The actual defect was
 * `CombatStagingArea.css`'s tile chrome (flat 60px literals, no `var(--ui-scale)`), not this token —
 * see that file's own follow-up comment. */
export const COMBAT_STAGING_H = '21vh'

/** `--combat-modules-h`. Kept even when a side has no modules — band 4 keeps its height either way
 *  so bands 3 and 5 don't shift (doc 05 §5's honest-absence rule). */
export const COMBAT_MODULES_H = '10vh'

/** `--combat-hands-h`. The viewer's hand is the player's primary instrument here and gets a full
 *  band to itself, which is why it needs its own `COMBAT_HAND_CONFIG` rather than the bottom bar's
 *  ~8vw `DEFAULT_HAND_CONFIG` (doc 05 §4.1). */
export const COMBAT_HANDS_H = '15vh'

// ---------------------------------------------------------------------------------------------
// 2. Tints (doc 02 §6.1, doc 03 §6.1; README D5)
// ---------------------------------------------------------------------------------------------
//
// The background is a PLACEHOLDER and says so: a solid-colour ground and a solid-colour backdrop
// wall, both tinted from here, plus a `[PLACEHOLDER]` badge in the header. **No stock image is
// sourced, generated, or committed.** The seam a later per-planet image drops into is one prop on
// one component (`<CombatBackdrop textureUrl={null} />`).
//
// ⚠ Seeded by W0 by eye from `combat-design-figma-ROUGH.png`; doc 02 names the tokens but not their
// values. A.4 (DOM) and B.4 (the meshes) own the final tints.

/** `--combat-panel-bg` — the two staging panels and the modules/hands chrome. The Figma's near-black
 *  rectangles.
 *
 *  [Iteration 14, floating-HUD task] Also the colour behind `CombatHeader.tsx`'s title/name-chip
 *  backdrops, read there as `color-mix(in srgb, var(--combat-panel-bg) 82%, transparent)` — a
 *  translucent pill rather than this hex value used solid, so the readability fix reuses this token
 *  instead of inventing a new colour. That component owns its own CSS as inline styles (doc 08 §3),
 *  so the `color-mix` call lives there, not here. */
export const COMBAT_PANEL_BG = '#0b0d12'

/** `--combat-ground` — the ground plane's flat colour, and the DOM's matching fallback. */
export const COMBAT_GROUND = '#a2786a'

/** `--combat-backdrop` — the backdrop wall's flat colour (the ask's *"stone wall / hill /
 *  mountain"*). Visible in the gap between the two staging panels, which is only possible because
 *  the canvas is full-bleed (doc 02 §2.2). */
export const COMBAT_BACKDROP = '#c6bab0'

/** The `<Canvas>` clear colour, behind everything (`<color attach="background">`, doc 03 §6). The
 *  backdrop wall is tall enough to reach the top of frame at maximum camera distance, so this is
 *  seen only at extreme aspects. NOT a `.hud-combat` CSS custom property (it is consumed directly
 *  as a Three.js prop, never through CSS) — B.4's number to own, untouched by A.4. */
export const COMBAT_SKY = '#6e6157'

// ---------------------------------------------------------------------------------------------
// 2.1 Band 3's floor (doc 02 §7 — "band 3 clamps to a minimum before the layout begins to
// overflow"). The doc names the behaviour but not the number; A.4 owns it.
// ---------------------------------------------------------------------------------------------

/**
 * The battlefield band's `min-height`, in px. Below this, the shell is allowed to overflow past
 * 100vh rather than let band 3 collapse toward zero — doc 02 §7's explicitly-permitted degradation
 * for "very short viewports (< ~600px tall)".
 *
 * At the shipped tokens this floor is comfortably satisfied everywhere doc 02 §7 promises a graceful
 * (non-overflowing) layout: at a 600px-tall viewport (the doc's own "very short" threshold) the four
 * fixed bands total 320px, leaving 280px for band 3 — well above this 120px floor. It only binds
 * below ~316px of viewport height, a regime shorter than doc 02 §7 undertakes to keep non-overflowing
 * at all (see `combatLayout.test.ts`'s degenerate-viewport case).
 *
 * NOT a `.hud-combat` CSS custom property — deliberately a plain mirrored literal, the same
 * `SPACE_2_PX`/`MODAL_BORDER_PX` discipline `hud/build/buildLayout.ts` already uses for a value that
 * must agree with a CSS file this module doesn't own. **B.1's `CombatViewport.css` must set
 * `min-height: 120px` on band 3 and keep it in sync with this constant by hand.**
 */
export const COMBAT_BATTLEFIELD_MIN_H_PX = 120

// ---------------------------------------------------------------------------------------------
// 3. The modal placement (doc 02 §3)
// ---------------------------------------------------------------------------------------------

/**
 * Full-screen. Passed to `hud/common/Modal.tsx` alongside `dismissOnClickAway={false}` (a click on
 * the battlefield must never close the viewport — and with a full-screen placement there is no
 * "away" anyway) and `dismissOnEscape={true}` (Escape IS a legitimate exit here, unlike
 * `SetupStaging`, because the viewport has an explicit reopen affordance and a full-screen modal
 * with no keyboard exit is an accessibility problem).
 */
export const COMBAT_PLACEMENT: ModalPlacement = {
  top: '0',
  left: '0',
  right: '0',
  bottom: '0',
  width: '100vw',
  // Iteration 13, M1: `dvh`, not `vh` — this is a FILL to the true bottom edge under a sliding
  // mobile address bar, not a proportion (doc 02 §1.2, hazard H6). The band heights just above
  // (COMBAT_HEADER_H/COMBAT_STAGING_H/COMBAT_MODULES_H/COMBAT_HANDS_H) stay `vh` deliberately —
  // see this file's own header and hazard H6: resizing them on every address-bar slide would
  // re-derive the battlefield camera's projection mid-drag, and the drag's hit test is that
  // projection's exact inverse.
  height: '100dvh',
}

// ---------------------------------------------------------------------------------------------
// 4. Helpers
// ---------------------------------------------------------------------------------------------

/**
 * The band custom properties, as an inline-style object for the viewport root.
 *
 * Declared on `.hud-combat` (the viewport root), **not** on `:root` — scoping them here keeps the
 * global token surface (`src/index.css`) untouched by a prototype: nothing outside the viewport can
 * accidentally depend on them, and deleting the feature deletes the tokens (doc 02 §6.1 — see the
 * CORRECTION on that section's count, folded back into doc 02 by this milestone).
 *
 * `--combat-battlefield-min-h` is deliberately NOT one of these keys — it has no CSS custom
 * property; see `COMBAT_BATTLEFIELD_MIN_H_PX`'s own doc comment for why.
 */
export function combatBandVars(): Record<string, string> {
  return {
    '--combat-header-h': COMBAT_HEADER_H,
    '--combat-staging-h': COMBAT_STAGING_H,
    '--combat-modules-h': COMBAT_MODULES_H,
    '--combat-hands-h': COMBAT_HANDS_H,
    '--combat-panel-bg': COMBAT_PANEL_BG,
    '--combat-ground': COMBAT_GROUND,
    '--combat-backdrop': COMBAT_BACKDROP,
  }
}

/**
 * The printed board's area label (doc 02 §4's area-numbering rule, written down at the one place it
 * is used — `CombatState.areaIndex`'s own doc comment in `combatTypes.ts` points back here).
 *
 * **Area numbering.** The engine's `areaIndex` is 0-based (`BattleFrame.areaIndex`) and the printed
 * board numbers areas from 1; the Figma title reads "Area 2" for `areaIndex === 1`. Display
 * `areaIndex + 1` — the exact same off-by-one convention `scene/map/areas.ts`'s
 * clockwise-from-top-left `CENTROIDS` table applies, whose own transposition bug (Iteration 5, B1)
 * is a standing reminder that these conventions must be written down where they are used, not
 * remembered.
 */
export function areaLabel(areaIndex: number): string {
  return `Area ${areaIndex + 1}`
}

/**
 * The header's centre title (doc 02 §4): `"Combat — {planetName} Area {areaIndex + 1}"`.
 *
 * Absent-data behaviour — the honesty rule: an unresolvable planet name (`null`, empty, or
 * whitespace-only — a caller resolving `catalog.planetsMeta[id]?.name` may hand any of the three)
 * yields `"Combat"` alone — **never** `"Combat — undefined"`, `"Combat — "`, or `"Combat —  Area 1"`.
 */
export function combatTitle(planetName: string | null, areaIndex: number): string {
  const name = planetName?.trim()
  if (!name) return 'Combat'
  return `Combat — ${name} ${areaLabel(areaIndex)}`
}
