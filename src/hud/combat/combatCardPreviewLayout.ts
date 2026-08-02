/**
 * combatCardPreviewLayout — where the prominent card display's rect goes (doc 09 / doc 10 §2.4,
 * item 4). Pure, DOM-free: `(side, viewportWidth, viewportHeight) => EnlargedRect`.
 *
 * ⚠ **W2.0 SKELETON.** The body is `throw new Error('not implemented: G.5')`. Milestone **G.5**
 * owns this file and `combatCardPreviewLayout.test.ts` beside it.
 *
 * Pinned **below the staging band and hard to that side's outer edge** — the ask's *"either left or
 * right below the staging areas"*. Derives the band's top from `combatLayout.ts`'s `COMBAT_HEADER_H`
 * + `COMBAT_STAGING_H` **by reading those exports**, never by re-declaring a number, exactly as
 * `cardEnlargeAnchor.ts` derives its own band from `buildLayout.mapDropBandPx`. It reads no band
 * height it would need to change (H7 — `combatLayout.ts`'s existing exports are read-only here).
 *
 * `EnlargedRect` is reused from `hud/common/cardEnlargeAnchor.ts` — the same shape
 * `CardEnlargedOverlay`'s additive `rect?` prop (G.5) will consume, so there is exactly one rect
 * shape in the codebase, not a second one invented for combat.
 */
import type { EnlargedRect } from '../common/cardEnlargeAnchor'
import type { CombatSide } from './combatTypes'

export function combatCardPreviewRect(
  _side: CombatSide,
  _viewportWidth: number,
  _viewportHeight: number,
): EnlargedRect {
  throw new Error('not implemented: G.5')
}
