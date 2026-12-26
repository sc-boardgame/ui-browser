/**
 * CommonPlayArea — the ownerless common play area, as a collapsible menu in the top-left of the
 * map.
 *
 * Now it is only a drawer handle hanging from the top edge of the screen (with a card count);
 * pressing it drops the cards down beneath it, pressing it again folds them away.
 *
 * **DISPLAY ONLY**, as before: it reads `LocalPlayerState.eventCardsInCommonPlay` (what art to
 * draw, never a legality claim) and nothing here is a click target for a card.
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
