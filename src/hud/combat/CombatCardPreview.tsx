/**
 * CombatCardPreview — the prominent card display's DOM surface (doc 09 / doc 10 §2.4, item 4).
 * Mounted once by `CombatChrome` (**W2.0**, a composition point — see that file's header). Milestone
 * **G.5** — filled in from the Wave-0 skeleton. Owns this file and the colocated test.
 *
 * A tiny DOM component: renders **two** `<CardEnlargedOverlay>`s, one per side, each `null` when
 * that side has nothing selected (`selectPreview(combatCardPreviewStore, side)`), positioned via
 * `combatCardPreviewLayout.ts`'s `combatCardPreviewRect`. No props — everything comes from
 * `combatCardPreviewStore` (G.5). Clicking one closes that side (`dismiss`), which is the only
 * behaviour this component owns; everything else about the display is the store's.
 *
 * H4: reuse `hud/common/CardEnlargedOverlay.tsx` — do not reimplement. See that component's own
 * header and `combatCardPreviewStore.ts`'s header for the full argument. This file's only job is to
 * pick a `cardId`/`rect` per side and hand both to the shared overlay; it renders no `<img>`, no
 * card face logic, and no store of its own beyond the one G.5 already owns.
 *
 * Each side subscribes independently (`useCombatCardPreviewStore((s) => selectPreview(s, side))`),
 * so a change on one side's slot only re-renders that side's overlay — never both, and never a
 * third, unrelated subtree (mirrors `combatDragStore`'s per-field selector discipline, H3).
 */
import { useCombatCardPreviewStore, selectPreview } from './combatCardPreviewStore'
import { combatCardPreviewRect } from './combatCardPreviewLayout'
import { CardEnlargedOverlay } from '../common/CardEnlargedOverlay'
import type { CombatSide } from './combatTypes'

/** Left (opponent) then right (viewer) — the same order `CombatChrome`'s `CHROME_SIDES` uses. */
const PREVIEW_SIDES: readonly CombatSide[] = ['opponent', 'viewer']

function CombatCardPreviewSide({ side }: { side: CombatSide }) {
  const cardId = useCombatCardPreviewStore((s) => selectPreview(s, side))
  const dismiss = useCombatCardPreviewStore((s) => s.dismiss)
  if (!cardId) return null
  const rect = combatCardPreviewRect(side, window.innerWidth, window.innerHeight)
  // [Issue #66] *"clicking the prominent view of a card should close the prominent view again."*
  // The display opens on a tap on the small card and covers a large part of a phone screen; before
  // this the only way to close it was finding that small card again underneath. `dismiss` rather
  // than `toggleLocked(side, cardId)`: the latter falls back to `hovered`, which on touch still
  // holds this very card, so the display would not have gone anywhere. See the store's header.
  return <CardEnlargedOverlay id={cardId} rect={rect} onClick={() => dismiss(side)} />
}

export function CombatCardPreview() {
  return (
    <>
      {PREVIEW_SIDES.map((side) => (
        <CombatCardPreviewSide key={side} side={side} />
      ))}
    </>
  )
}
