/**
 * One player's discarded Combat cards, with everyone's piles a tap apart. They lie face up
 * (`BTL-BG-230`), so every player may read all of them.
 */
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { CardId, PlayerSummary } from '../../engine/types'
import { useDiscardPileStore } from '../../state/discardPileStore'
import { useUiScale } from '../../state/uiScale'
import { factionColorFromHeroArt } from '../../state/factions'
import { useGameStore } from '../../state/gameStore'
import { Card } from '../common/Card'
import { CardEnlargedOverlay } from '../common/CardEnlargedOverlay'
import { Modal } from '../common/Modal'
import { usePopLayer } from '../common/popLayerContext'
import { pressable } from '../common/pressable'
import { statText } from '../common/statText'
import { useHoverCapable } from '../common/useHoverCapable'
import { useViewportSize } from '../common/useViewportSize'
import { discardCardWidthPx, discardViewerPlacement } from './discardViewerLayout'
import './piles.css'

export function DiscardPileViewer() {
  const openPlayerId = useDiscardPileStore((s) => s.openPlayerId)
  const closePile = useDiscardPileStore((s) => s.closePile)
  const players = useGameStore((s) => s.players)
  const popLayer = usePopLayer()
  const { width, height } = useViewportSize()
  const scale = useUiScale()
  const player = players.find((p) => p.id === openPlayerId)

  if (!player || !popLayer) return null
  return (
    <>
      {createPortal(
        <button
          type="button"
          className="discard-viewer__backdrop"
          aria-label="Close"
          tabIndex={-1}
          onClick={closePile}
        />,
        popLayer,
      )}
      {/* The enlarged card lies outside the window, and pressing it must not close the pile, so the
          backdrop does the closing. */}
      <Modal
        open
        onClose={closePile}
        ariaLabel={`${player.name}: discard pile`}
        placement={discardViewerPlacement(width, height, scale)}
        className="discard-viewer"
        dismissOnClickAway={false}
      >
        <PlayerTabs players={players} open={player} />
        <PileCards key={player.id} player={player} />
      </Modal>
    </>
  )
}

function PlayerTabs({ players, open }: { players: readonly PlayerSummary[]; open: PlayerSummary }) {
  const openPile = useDiscardPileStore((s) => s.openPile)
  const current = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    current.current?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  }, [open.id])
  return (
    <div className="discard-viewer__players" role="group" aria-label="Players">
      {players.map((p) => (
        <button
          key={p.id}
          ref={p.id === open.id ? current : undefined}
          type="button"
          className="discard-viewer__player"
          style={{ ['--side-color' as string]: factionColorFromHeroArt(p.heroArt) }}
          aria-pressed={p.id === open.id}
          onClick={() => openPile(p.id)}
        >
          {p.heroArt && <img src={p.heroArt} alt="" draggable={false} />}
          <span>{p.name}</span>
        </button>
      ))}
    </div>
  )
}

function PileCards({ player }: { player: PlayerSummary }) {
  const { width, height } = useViewportSize()
  const cardWidth = discardCardWidthPx(width, height)
  const hoverCapable = useHoverCapable()
  const [tapped, setTapped] = useState<CardId | null>(null)
  const pile = player.discardPile ?? []
  // The engine keeps no order for the pile, so the cards go by their number.
  const sorted = [...pile].sort((a, b) => a - b)

  return (
    <>
      <div className="discard-viewer__counts">
        <span>
          Discard pile <b>{pile.length}</b>
        </span>
        <span>
          Draw pile <b>{statText(player.drawPileSize)}</b>
        </span>
      </div>
      {pile.length === 0 ? (
        <p className="discard-viewer__empty">No cards discarded</p>
      ) : (
        <div className="discard-viewer__cards">
          {sorted.map((id) =>
            hoverCapable ? (
              <Card key={id} id={id} width={cardWidth} enlargeAnchor="inPlay" />
            ) : (
              <div key={id} {...pressable(() => setTapped(tapped === id ? null : id))}>
                <Card id={id} width={cardWidth} enlargeOnHover={false} />
              </div>
            ),
          )}
        </div>
      )}
      {tapped !== null && pile.includes(tapped) && (
        <CardEnlargedOverlay id={tapped} anchor="inPlay" onClick={() => setTapped(null)} />
      )}
    </>
  )
}
