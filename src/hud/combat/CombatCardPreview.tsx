/**
 * CombatCardPreview — the prominent card display's DOM surface (doc 09 / doc 10 §2.4, item 4).
 * Mounted once by `CombatChrome` (**W2.0**, a composition point — see that file's header).
 *
 * ⚠ **W2.0 SKELETON — renders `null`.** Milestone **G.5** owns this file and the colocated test.
 *
 * A tiny DOM component: renders **two** `<CardEnlargedOverlay>`s, one per side, each `null` when
 * that side has nothing selected (`selectPreview(combatCardPreviewStore, side)`), positioned via
 * `combatCardPreviewLayout.ts`'s `combatCardPreviewRect`. No props — everything comes from
 * `combatCardPreviewStore` (G.5) and `state/combatStore.ts`.
 *
 * H4: reuse `hud/common/CardEnlargedOverlay.tsx` — do not reimplement. See that component's own
 * header and `combatCardPreviewStore.ts`'s header for the full argument.
 */
export function CombatCardPreview() {
  return null
}
