/**
 * combatLayout — the viewport shell's DOM/CSS layout, in one pure module (Iteration 8 part one,
 * doc 02 §2 / §6.1).
 *
 * ⚠ **Wave-0 SKELETON.** The constants below are seeded verbatim from doc 02 (a constant has no
 * body to throw from, and B.1/B.2/B.4 need importable values); every **function** body is
 * `throw new Error('not implemented: A.4')`. Milestone **A.4** owns this file and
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

/** `--combat-header-h`. Clamped so the header never vanishes on a very short viewport (doc 02 §7). */
export const COMBAT_HEADER_H = 'clamp(44px, 7vh, 64px)'

/** `--combat-staging-h`. Fixed height with internal `overflow-x: auto`, so a side holding many
 *  leftover units never grows band 2 and pushes the battlefield off-screen (doc 02 §2.2). */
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
 *  rectangles. */
export const COMBAT_PANEL_BG = '#0b0d12'

/** `--combat-ground` — the ground plane's flat colour, and the DOM's matching fallback. */
export const COMBAT_GROUND = '#a2786a'

/** `--combat-backdrop` — the backdrop wall's flat colour (the ask's *"stone wall / hill /
 *  mountain"*). Visible in the gap between the two staging panels, which is only possible because
 *  the canvas is full-bleed (doc 02 §2.2). */
export const COMBAT_BACKDROP = '#c6bab0'

/** The `<Canvas>` clear colour, behind everything (`<color attach="background">`, doc 03 §6). The
 *  backdrop wall is tall enough to reach the top of frame at maximum camera distance, so this is
 *  seen only at extreme aspects. */
export const COMBAT_SKY = '#6e6157'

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
  height: '100vh',
}

// ---------------------------------------------------------------------------------------------
// 4. Helpers
// ---------------------------------------------------------------------------------------------

/**
 * The band custom properties, as an inline-style object for the viewport root.
 *
 * Declared on `.hud-combat` (the viewport root), **not** on `:root` — scoping them here keeps the
 * global token surface (`src/index.css`) untouched by a prototype: nothing outside the viewport can
 * accidentally depend on them, and deleting the feature deletes the tokens (doc 02 §6.1).
 */
export function combatBandVars(): Record<string, string> {
  throw new Error('not implemented: A.4')
}

/**
 * The header's centre title (doc 02 §4): `"Combat — {planetName} Area {areaIndex + 1}"`.
 *
 * **Area numbering.** The engine's `areaIndex` is 0-based (`BattleFrame.areaIndex`) and the printed
 * board numbers areas from 1; the Figma title reads "Area 2". Display `areaIndex + 1` — the exact
 * same off-by-one convention `scene/map/areas.ts`'s clockwise-from-top-left `CENTROIDS` table
 * applies, whose own transposition bug (Iteration 5, B1) is a standing reminder that these
 * conventions must be written down where they are used, not remembered.
 *
 * Absent-data behaviour: an unresolvable planet name yields `"Combat"` alone — **never**
 * `"Combat — undefined"`.
 */
export function combatTitle(_planetName: string | null, _areaIndex: number): string {
  throw new Error('not implemented: A.4')
}
