/**
 * The centre cluster's technology-in-play strip, sitting beside `<EventCardsInPlay>` (Iteration 6,
 * Stream H3 — docs `.../iteration6/10-technology-purchase.md` §9). Read-only — display, driven
 * through the same shared bottom-HUD overflow mechanism `<EventCardsInPlay>` uses
 * (`../common/bottomOverflow.ts` — docs .../iteration14/02-architecture.md §3, `06-milestones.md`
 * M7's "the piles, the hand, and the two in-play strips are the same mechanism at three settings").
 *
 * A NEW sibling component rather than a widened `EventCardsInPlay` (doc 10 §9.2 item 4): that
 * component's name, `aria-label` and doc comment are all event-specific, and two lists with
 * different semantics reading through one component is how a display grows a `kind` prop it
 * shouldn't need. The shared model both reuse is `bottomOverflow.ts` + `<Card>` +
 * `useCardSelection` — not the component itself.
 *
 * **No placement gesture here, and no client-side rulebook.** `localPlayer.playAreaTechnologies`
 * is the server's own authoritative list (wire `Player.playAreaTechnologies`, doc 10 §9.1) — this
 * component renders exactly what it says and never inspects a technology's `outcome`/
 * `TechnologyOutcome` to decide whether a card belongs here. A technology appears here purely as
 * a CONSEQUENCE of a purchase, observed on the next re-seed like every other state change (no
 * client-side event-folding, hookup guide §2.4) — buying it (the Technology page, doc 10 §3-§7)
 * is the whole interaction.
 *
 * [Iteration 14, M4] Width source: `inPlayCardWidthPx` (`bottomCardSizes.ts`), same call-site
 * shape as `EventCardsInPlay`'s own swap.
 *
 * [Iteration 14, M7 — docs .../iteration14/04-cards-piles-hand.md §5, 06-milestones.md M7] Same
 * rework as `EventCardsInPlay`: overflow at rest (`IN_PLAY_OVERFLOW.rest`), lift on cluster hover
 * (`IN_PLAY_OVERFLOW.clusterHover` — "slightly moved up", no third per-card tier), click opens the
 * same fixed prompt-anchored prominent display via the shared `useCardSelection` slot,
 * `enlargeOnHover={false}` (a deliberate, scoped exception to `<Card>`'s own `true` default — doc
 * §5.2). **No scroll wrapper here** — unlike `EventCardsInPlay`, this strip stays `flex: 0 0 auto`
 * and `overflow: visible`: a player's play-area technologies are bounded by their faction's pool
 * (doc §5.3's own closing line), so hazard H3's scroll-container fix does not apply to this file.
 */
import { useRef, useState } from 'react'
import { useGameStore } from '../../state/gameStore'
import { useUiScale } from '../../state/uiScale'
import { Card } from '../common/Card'
import { inPlayCardWidthPx } from '../common/bottomCardSizes'
import { CARD_ASPECT } from '../common/cardGeometry'
import { IN_PLAY_OVERFLOW, hiddenPx, visiblePx } from '../common/bottomOverflow'
import type { OverflowState } from '../common/bottomOverflow'
import { useCardSelection } from '../common/useCardSelection'
import './TechnologiesInPlay.css'

export function TechnologiesInPlay() {
  const playAreaTechnologies = useGameStore((s) => s.localPlayer.playAreaTechnologies)
  const uiScale = useUiScale()
  const cardWidth = inPlayCardWidthPx(
    typeof window === 'undefined' ? 1280 : window.innerWidth,
    typeof window === 'undefined' ? 720 : window.innerHeight,
    uiScale,
  )
  const cardHeight = Math.round(cardWidth * CARD_ASPECT)

  const containerRef = useRef<HTMLDivElement | null>(null)
  const [hovered, setHovered] = useState(false)
  const { toggle, isSelected } = useCardSelection(containerRef)

  const state: OverflowState = hovered ? 'clusterHover' : 'rest'
  // Fixed at the RESTING visible height regardless of hover state — the same footprint contract
  // every bottom-HUD cluster follows (02-architecture.md §3.3).
  const frameHeight = visiblePx(cardHeight, IN_PLAY_OVERFLOW, 'rest')

  return (
    <div
      ref={containerRef}
      className="hud-technologies-in-play"
      aria-label="Technologies in play"
      style={{ height: frameHeight }}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
    >
      {playAreaTechnologies.map((id) => {
        const selected = isSelected(id)
        return (
          <div
            key={id}
            className="hud-technologies-in-play__card"
            style={{ transform: `translateY(${hiddenPx(cardHeight, IN_PLAY_OVERFLOW, state)}px)` }}
            onClick={() => toggle(id)}
          >
            <Card
              id={id}
              width={cardWidth}
              enlargeOnHover={false}
              forceEnlarged={selected}
              enlargeAnchor="prompt"
            />
          </div>
        )
      })}
    </div>
  )
}
