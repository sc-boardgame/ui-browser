/**
 * Resource-card panel — top-of-play-area overlay (Iteration 2, docs
 * .../iteration2/04-resources-and-faction-ui.md §1-2). Replaces the old
 * [PLACEHOLDER] number-chip version (TokenChip) with real resource-card art, grouped
 * by planet + type and same-planet-same-type overlap-stacked via resourceLayout.ts.
 *
 * Mounted by HudOverlay.tsx as its own fixed, `pointer-events: auto` panel anchored at
 * the top-left of the play area (matching the mockup and the spot the old bottom-bar
 * placeholder used to occupy) — no longer part of BottomBar's flex row; see
 * BottomBar.tsx's header comment for the divider/left-cluster adjustment that went
 * with the move.
 *
 * Cards are intentionally small (exempt from Iteration 2's playfield card-width bump,
 * see src/hud/common/cardSizes.ts). Read-only display, no interaction this iteration.
 */
import { useGameStore } from '../../state/gameStore'
import { CARD_ASPECT } from '../common/cardGeometry'
import type { ResourceCardState, ResourceType } from '../../engine/types'
import {
  groupResources,
  RESOURCE_CARD_WIDTH_PX,
  stackOffset,
  STRIP_HEIGHT_PX,
} from './resourceLayout'
import './ResourceCards.css'

const CARD_HEIGHT_PX = Math.round(RESOURCE_CARD_WIDTH_PX * CARD_ASPECT)

export function ResourceCards() {
  const resources = useGameStore((s) => s.localPlayer.resourceCards)
  const headers = useGameStore((s) => s.catalog.resourceHeaders)
  const rows = groupResources(resources)

  return (
    <div className="hud-resource-cards" aria-label="Resource cards">
      <div className="hud-resource-cards__headers">
        <img
          src={headers.crystal}
          alt="Crystal resource field"
          className="hud-resource-cards__header"
          style={{ width: RESOURCE_CARD_WIDTH_PX, height: STRIP_HEIGHT_PX.crystal }}
        />
        <img
          src={headers.gas}
          alt="Gas resource field"
          className="hud-resource-cards__header"
          style={{ width: RESOURCE_CARD_WIDTH_PX, height: STRIP_HEIGHT_PX.gas }}
        />
      </div>

      <div className="hud-resource-cards__rows">
        {rows.map((row) => (
          <div className="hud-resource-cards__row" key={row.planetId}>
            {row.columns.map((column) => (
              <ResourceStack key={column.type} type={column.type} cards={column.cards} />
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}

function ResourceStack({ type, cards }: { type: ResourceType; cards: ResourceCardState[] }) {
  const stripHeight = STRIP_HEIGHT_PX[type]
  const stackHeight =
    cards.length === 0
      ? CARD_HEIGHT_PX
      : CARD_HEIGHT_PX + stackOffset(cards.length - 1, stripHeight)

  return (
    <div
      className="hud-resource-cards__column"
      style={{ width: RESOURCE_CARD_WIDTH_PX, height: stackHeight }}
    >
      {cards.map((card, i) => (
        <img
          key={card.id}
          src={card.art}
          alt={`${type === 'crystal' ? 'Crystal' : 'Gas'} resource card, value ${card.value}`}
          className="hud-resource-cards__card"
          style={{
            width: RESOURCE_CARD_WIDTH_PX,
            height: CARD_HEIGHT_PX,
            top: stackOffset(i, stripHeight),
            zIndex: i + 1,
          }}
        />
      ))}
    </div>
  )
}
