/**
 * CombatCardPreview — the prominent card display's DOM surface. Mounted once by `CombatChrome`.
 *
 * Clicking one closes that side (`dismiss`), which is the only behaviour this component owns;
 * everything else about the display is the store's.
 *
 * Each side subscribes independently (`useCombatCardPreviewStore((s) => selectPreview(s,
 * side))`), so a change on one side's slot only re-renders that side's overlay — never both, and
 * never a third, unrelated subtree.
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
  // `dismiss` rather than `toggleLocked(side, cardId)`: the latter falls back to `hovered`,
  // which on touch still holds this very card, so the display would not have gone anywhere.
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
