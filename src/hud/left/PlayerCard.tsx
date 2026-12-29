/**
 * - `hud/left/PlayerOverviewCard.tsx` (deleted): the left rail's opponent card, which could only
 *   ever show a hero badge, a name and a conquest number, because those were the only per-player
 *   facts `PlayerSummary` carried.
 * - `hud/bottom/FactionPanel.tsx` (deleted): the bottom-left badge + leader name for the LOCAL
 *   player.
 *
 * One component serves both because the card's contents are identical for every seat: every
 * number on it is a PUBLIC wire fact, so an opponent's card is not a reduced version of your own
 * — it is the same card.
 */
import { useLayoutEffect, useRef } from 'react'
import { useGameStore } from '../../state/gameStore'
import { factionColorFromHeroArt } from '../../state/factions'
import { leaderInitials } from '../common/initials'
import { cardBackArtFromHeroArt } from '../../state/cardBackArt'
import { RESOURCE_LABEL } from '../common/resourceLabels'
import type { PlayerSummary, ResourceType } from '../../engine/types'
import {
  CONQUEST_POINT_ART,
  EVENT_CARD_BACK_ART,
  FIRST_PLAYER_ART,
  RESOURCE_ICON_ART,
  orderTokenBackArtFromHeroArt,
  workerIconArtFromHeroArt,
} from './playerCardArt'
import { ordersLeft } from '../../live/turnLine'
import { useBuildStore } from '../build/buildStore'
import { playerCards, useFxStore } from '../../live/fx/fxStore'
import { usePlayerCardStore } from '../../state/playerCardStore'
import { ValueDelta, ValuePop } from '../common/ValueChange'
import { statText } from '../common/statText'
import { buildingRows, moduleFields, moduleSpaceLimitFor } from './playerCardModel'
import { PlayerExtensions } from '../clock/PlayerExtensions'
import { PlayerPiles } from '../piles/PlayerPiles'
import './PlayerCard.css'

/**
 * The reference design's own width in px. Not a rendered size — the card renders at whatever
 * width its container gives it.
 */
export const DESIGN_WIDTH_PX = 490

/** The local card's `title`/hover sentence, since the card IS the Inventory trigger now. */
/** An opponent card's own `title`/hover sentence. Same "press again to close" shape as the local
 *  card's, because it is the same gesture with the same toggle semantics — only the surface it opens
 *  differs. */
export const LARGE_VIEW_TOGGLE_LABEL = "Show this player's card in detail. Press again to close."

export const INVENTORY_TOGGLE_LABEL =
  'Open the Inventory — browse Units, Buildings & Modules, and Technology. Press again to close.'

export interface PlayerCardProps {
  player: PlayerSummary
  /** Where this card is being rendered. */
  variant?: 'rail' | 'local' | 'large'
}

/** One number under its icon. `sub` is the quieter second number beside it: the total for workers,
 *  the extra from force mining for a resource. */
function StatChip({
  className,
  imageUrl,
  value,
  sub,
  label,
}: {
  className: string
  imageUrl: string
  value: number | undefined
  sub?: string
  label: string
}) {
  return (
    <div
      className={`player-card__chip ${className}`}
      title={label}
      aria-label={`${label}: ${statText(value)}`}
    >
      <img className="player-card__chip-art" src={imageUrl} alt="" draggable={false} />
      <ValueDelta value={value} />
      <span className="player-card__chip-number">
        <ValuePop className="player-card__chip-value" value={value} />
        {sub !== undefined && (
          <span className="player-card__chip-sub" aria-hidden="true">
            {sub}
          </span>
        )}
      </span>
    </div>
  )
}

function ResourceChip({ type, player }: { type: ResourceType; player: PlayerSummary }) {
  const stat = player.resources?.[type]
  const label = RESOURCE_LABEL[type]
  const extra = stat?.depletionExtra ?? 0
  return (
    <StatChip
      className={`player-card__chip--${type}`}
      imageUrl={RESOURCE_ICON_ART[type]}
      value={stat?.available}
      sub={extra > 0 ? `+${extra}` : undefined}
      label={
        extra > 0
          ? `${label} available (up to ${extra} more by force mining)`
          : `${label} available`
      }
    />
  )
}

/** One square per building level, filled from the bottom up. */
function LevelSquares({ level, max }: { level: number; max: number }) {
  return (
    <span className="player-card__levels" aria-hidden="true">
      {Array.from({ length: max }, (_unused, i) => max - i).map((n) => (
        <span
          key={n}
          className={
            n <= level ? 'player-card__level player-card__level--on' : 'player-card__level'
          }
        />
      ))}
    </span>
  )
}

/** The line under the name: that they are out, whose turn it is and the orders still to place, else
 *  their team, else who they lead. */
function statusLine(player: PlayerSummary, isLocal: boolean, showOrders: boolean): string {
  const orders =
    showOrders && player.ordersRemaining !== undefined ? ordersLeft(player.ordersRemaining) : null
  if (player.out) return player.out === 'forfeited' ? 'Gave up' : 'Eliminated'
  if (player.isActive) {
    const turn = isLocal ? 'Your turn' : 'Their turn'
    // Without "left" the line still fits the narrowest desktop card.
    return orders ? `${turn}, ${orders.replace(/ left$/, '')}` : turn
  }
  if (orders) return orders
  if (player.team) {
    const { mate, points, goal } = player.team
    return player.playsForPoints ? `With ${mate}, ${points} of ${goal}` : `With ${mate}`
  }
  return player.leader === player.name ? '' : player.leader
}

/** All the workers a player owns: free, placed on resources, and in the unavailable area. */
function workerTotals(player: PlayerSummary) {
  const { workersAvailable, workersAtWork, workersUnavailable } = player
  if (
    workersAvailable === undefined ||
    workersAtWork === undefined ||
    workersUnavailable === undefined
  )
    return undefined
  const inUse = workersAtWork + workersUnavailable
  const parts = [
    workersAtWork > 0 && `${workersAtWork} on resources`,
    workersUnavailable > 0 && `${workersUnavailable} unavailable`,
  ].filter(Boolean)
  return {
    total: workersAvailable + inUse,
    inUse,
    label: parts.length > 0 ? `Workers available (${parts.join(', ')})` : 'Workers available',
  }
}

/** Tells the map where this player's card is, so that what they build can fly out from it. */
function usePlayerCardPlace(playerId: string, shown: boolean) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!shown || !el) return
    playerCards.set(playerId, el)
    return () => {
      if (playerCards.get(playerId) === el) playerCards.delete(playerId)
    }
  }, [playerId, shown])
  return ref
}

export function PlayerCard({ player, variant = 'rail' }: PlayerCardProps) {
  const catalog = useGameStore((s) => s.catalog)
  const phase = useGameStore((s) => s.phase)

  const color = factionColorFromHeroArt(player.heroArt)
  const initials = leaderInitials(player.leader)
  const isLocal = variant === 'local'
  const fields = moduleFields(player, catalog)
  const buildings = buildingRows(player, catalog)
  const moduleLimit = moduleSpaceLimitFor(player, catalog)
  // Orders left is a Planning-Phase-only fact (`PLAN-BG-010`'s four placements per round). Outside
  // Planning the projection reports 0, which would render as a truthful but meaningless "0 orders
  // left" badge on every card all game — so the badge is gated on the phase instead.
  const showOrders = phase === 'PLANNING'

  // So this is a TOGGLE, not an open, and it exists only on the local variant: an opponent's
  // card opens nothing (there is no "their inventory" surface, and `BuildOverlay` is unavoidably
  // the viewer's own).
  const overlayOpen = useBuildStore((s) => s.open)
  const openOverlay = useBuildStore((s) => s.openOverlay)
  const closeOverlay = useBuildStore((s) => s.closeOverlay)

  // The viewer's OWN card keeps opening the Inventory — an earlier, explicit instruction — and
  // one gesture cannot do both. The two asks partition cleanly by whose card it is: an opponent
  // has no inventory to open, and the viewer's own numbers are the ones already on screen at the
  // largest size the rail gives anything.
  const isLarge = variant === 'large'
  const enlargedId = usePlayerCardStore((s) => s.enlargedPlayerId)
  const toggleLargeCard = usePlayerCardStore((s) => s.toggleLargeCard)

  const place = usePlayerCardPlace(player.id, !isLarge)
  const acting = useFxStore((s) => s.acting?.ownerId === player.id)

  const press = isLarge
    ? undefined
    : isLocal
      ? () => (overlayOpen ? closeOverlay() : openOverlay())
      : () => toggleLargeCard(player.id)
  const pressed = isLocal ? overlayOpen : enlargedId === player.id
  const pressLabel = isLocal ? INVENTORY_TOGGLE_LABEL : LARGE_VIEW_TOGGLE_LABEL
  const onKeyDown = press
    ? (e: React.KeyboardEvent) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          press()
        }
      }
    : undefined

  // WHERE the conquest and order markers render, not whether. On a desktop card they sit in the
  // top strip beside the hero, as designed.

  const workers = workerTotals(player)

  return (
    <div
      ref={place}
      className={`player-card player-card--${variant}${player.isActive ? ' player-card--active' : ''}${
        acting ? ' player-card--acting' : ''
      }${player.out ? ' player-card--out' : ''}${press ? ' player-card--pressable' : ''}`}
      style={{ ['--player-card-accent' as string]: color }}
      aria-label={`${player.name}, ${player.leader}`}
      role={press ? 'button' : undefined}
      tabIndex={press ? 0 : undefined}
      aria-pressed={press ? pressed : undefined}
      title={press ? pressLabel : undefined}
      onClick={press}
      onKeyDown={onKeyDown}
    >
      <div className="player-card__body">
        <div className="player-card__head">
          <div className="player-card__hero" role="img" aria-label={`Faction badge: ${initials}`}>
            <img
              className="player-card__hero-art"
              src={player.heroArt}
              alt={initials}
              draggable={false}
            />
          </div>
          <div className="player-card__ident">
            <div className="player-card__title">
              {player.team?.withViewer && !isLocal && (
                <span className="player-card__ally" title="Your teammate">
                  Ally
                </span>
              )}
              <div className="player-card__name">{player.name}</div>
            </div>
            <div className="player-card__status">{statusLine(player, isLocal, showOrders)}</div>
          </div>
          {player.isFirstPlayer && (
            <img
              className="player-card__first"
              src={FIRST_PLAYER_ART}
              alt="First player"
              title="First player"
              draggable={false}
            />
          )}
          {showOrders && (
            <div
              className="player-card__marker player-card__orders"
              title="Orders left to place this round"
              aria-label={`Orders left to place: ${statText(player.ordersRemaining)}`}
            >
              <img src={orderTokenBackArtFromHeroArt(player.heroArt)} alt="" draggable={false} />
              <span className="player-card__orders-value">{statText(player.ordersRemaining)}</span>
            </div>
          )}
          {player.playsForPoints !== false && (
            <div
              className="player-card__marker player-card__conquest"
              title={
                player.team
                  ? `Conquest points (team: ${player.team.points} of ${player.team.goal})`
                  : 'Conquest points'
              }
              aria-label={`Conquest points: ${player.conquestPoints}`}
            >
              <img src={CONQUEST_POINT_ART} alt="" draggable={false} />
              <ValueDelta value={player.conquestPoints} />
              <ValuePop className="player-card__conquest-value" value={player.conquestPoints} />
            </div>
          )}
          {!isLarge && !player.out && <PlayerExtensions playerId={player.id} />}
        </div>
        <div className="player-card__main">
          <div className="player-card__stats">
            <div className="player-card__chips">
              <StatChip
                className={`player-card__chip--workers${workers?.inUse === 0 ? ' player-card__chip--all-free' : ''}`}
                imageUrl={workerIconArtFromHeroArt(player.heroArt)}
                value={player.workersAvailable}
                sub={workers && `/${workers.total}`}
                label={workers?.label ?? 'Workers available'}
              />
              <ResourceChip type="crystal" player={player} />
              <ResourceChip type="gas" player={player} />
              <StatChip
                className="player-card__chip--combat"
                imageUrl={cardBackArtFromHeroArt(player.heroArt)}
                value={player.combatCardsInHand}
                label="Combat cards in hand"
              />
              <StatChip
                className="player-card__chip--event"
                imageUrl={EVENT_CARD_BACK_ART}
                value={player.eventCardsDrawn}
                label="Event cards drawn this round"
              />
            </div>
            <div
              className="player-card__modules"
              aria-label={
                moduleLimit === undefined
                  ? 'Modules'
                  : `Modules: ${fields.filter((f) => f.type !== null).length} of ${moduleLimit} spaces used`
              }
            >
              {fields.map((field) => (
                <div
                  key={field.key}
                  className={`player-card__module${field.type ? ' player-card__module--filled' : ''}`}
                  title={field.label}
                  aria-label={field.label}
                >
                  {field.art !== '' && (
                    <img
                      className="player-card__module-art"
                      src={field.art}
                      alt=""
                      draggable={false}
                    />
                  )}
                </div>
              ))}
            </div>
          </div>
          <div className="player-card__buildings" aria-label="Buildings">
            {buildings.map((building) => (
              <div
                key={building.track}
                className={`player-card__building${building.built ? ' player-card__building--built' : ''}`}
                title={building.label}
                aria-label={building.label}
              >
                {building.art !== '' && (
                  <img
                    className="player-card__building-art"
                    src={building.art}
                    alt=""
                    draggable={false}
                  />
                )}
                <LevelSquares level={building.level} max={building.maxLevel} />
              </div>
            ))}
          </div>
        </div>
        {isLarge && !player.out && <PlayerExtensions playerId={player.id} large />}
        {isLarge && <PlayerPiles player={player} />}
      </div>
    </div>
  )
}
