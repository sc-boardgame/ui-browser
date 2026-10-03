/**
 * CommonPlayArea — the ownerless common play area (R-B, doc
 * `.../iteration12/03-new-surfaces.md` §2), as a collapsible menu in the top-left of the map.
 *
 * It used to lay every common card out permanently in that corner, which on a phone took a large
 * bite out of the board (maintainer: *"especially on mobile, they take too much space. Convert this
 * to an expandable menu / area. Between the Phase-Header and the enemy player cards add an
 * arrow-like expand button"*). Now it is only a drawer handle hanging from the top edge of the
 * screen (with a card count); pressing it drops the cards down beneath it, pressing it again folds
 * them away. Each card reads through
 * the app's prominent display — hover on a desktop, touch and hold on a phone (`InPlayCard`).
 *
 * **DISPLAY ONLY**, as before: it reads `LocalPlayerState.eventCardsInCommonPlay` (what art to
 * draw, never a legality claim) and nothing here is a click target for a card. The End Draws Near
 * targets a common card through the opponents'-play-area picker, which shows targets — two
 * clickable surfaces for one choice would be the H8 defect again.
 *
 * **Empty gate**: renders `null` when the common play area is empty — an always-present tab over
 * nothing would say "there is a common play area and it is empty" every round of every game.
 *
 * **Mount**: `HudOverlay.tsx`, unconditionally, self-gating to `null`.
 */
import type { CardId } from '../../engine/types'
import { useGameStore } from '../../state/gameStore'
import { useViewportSize } from '../common/useViewportSize'
import { InPlayCard } from '../inplay/InPlayCard'
import { InPlayToggle } from '../inplay/InPlayToggle'
import { inPlayPanelCardWidthPx } from '../inplay/inPlaySizes'
import { useInPlayPanelStore } from '../inplay/inPlayPanelStore'
import '../inplay/InPlay.css'
import './CommonPlayArea.css'

// A single stable reference for the "absent" case: an inline `?? []` mints a new array on every
// `getSnapshot` and zustand's selector would treat that as a change forever (an infinite render
// loop the instant this mounts unconditionally, as `HudOverlay.tsx` does).
const EMPTY_COMMON_PLAY_CARDS: readonly CardId[] = []

export function CommonPlayArea() {
  const cards = useGameStore((s) => s.localPlayer.eventCardsInCommonPlay ?? EMPTY_COMMON_PLAY_CARDS)
  const open = useInPlayPanelStore((s) => s.globalOpen)
  const toggleGlobal = useInPlayPanelStore((s) => s.toggleGlobal)
  const { width: vw, height: vh } = useViewportSize()

  if (cards.length === 0) return null

  const cardWidth = inPlayPanelCardWidthPx(vw, vh)
  return (
    <div className="common-play-area" aria-label="Common play area">
      <InPlayToggle
        direction="down"
        open={open}
        count={cards.length}
        label="Common play area"
        onToggle={toggleGlobal}
      />
      {open && (
        <div className="inplay-panel inplay-panel--global">
          {cards.map((id) => (
            <InPlayCard key={id} id={id} width={cardWidth} />
          ))}
        </div>
      )}
    </div>
  )
}
