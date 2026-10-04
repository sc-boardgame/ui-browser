/**
 * The per-player in-play panel: everything one player has face up in their play area, opened
 * sideways from the small arrow tab beside their player card (`PlayerInPlayToggle`).
 *
 * ## Sections
 *
 * Event cards (`PlayerSummary.eventCardsInPlay`), Technology (`playAreaTechnologies`) and, in a
 * Brood War game, Leadership (`leadershipCardsInPlay`). An empty section is left out rather than
 * drawn as an empty box — the panel is meant to stay compact — and a player with nothing in play
 * gets one honest line instead.
 *
 * ## Units on Leadership cards
 *
 * A Leadership card that holds units (Covert Operations, Conclave Fleet) draws them on its face
 * (`HeldUnitsTile`), and the viewer's own cards are drop zones for a unit dragged out of the build
 * staging (`cardDropZones.ts`). While such a drag is in flight the cards that would take the unit
 * are outlined, and the one under the pointer lights up — the snap target the release will use.
 *
 * ## Placement
 *
 * The panel is not a child of the card: the opponent rail is a scroll container and would clip
 * anything opening sideways out of it. `PlayerInPlayPanelHost` (mounted once, in `HudOverlay`)
 * renders the one open panel `position: fixed`, measured against the seat its toggle registered
 * (`registerInPlayAnchor`), and re-measures on scroll and resize while open. It opens beside the
 * card, top-aligned for a card in the upper half of the screen and bottom-aligned otherwise (the
 * viewer's own card sits in the bottom-left corner), and scrolls sideways if it runs out of room.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, PointerEvent as ReactPointerEvent } from 'react'
import type { CardHeldUnits, CardId, PlayerSummary } from '../../engine/types'
import { leadershipCardKey } from '../../engine/types'
import { useGameStore } from '../../state/gameStore'
import { usePlacementStore } from '../../state/placementStore'
import { useIsLiveMode, useLiveLegalSeq } from '../../live/liveReact'
import { liveHeldUnitsMovable, liveModeActive } from '../../live/liveGestures'
import { StagingTile } from '../common/staging/StagingTile'
import { ModelView } from '../build/buildModels'
import { factionColorFromHeroArt, leaderSlugFromHeroArt, RACE_BY_SLUG } from '../../state/factions'
import { useViewportSize } from '../common/useViewportSize'
import { beginPointerSession } from '../common/dnd/pointerSession'
import { cancelPlacementDrag, releasePlacementDrag, trackPlacementGround } from '../build/placementDrag'
import { InPlayCard } from './InPlayCard'
import { InPlayToggle } from './InPlayToggle'
import { inPlayPanelCardWidthPx } from './inPlaySizes'
import { registerCardDropZone, useCardDropHoverStore } from './cardDropZones'
import { useInPlayPanelStore } from './inPlayPanelStore'
import { getInPlayAnchor, inPlayCount, registerInPlayAnchor } from './inPlayAnchors'
import './InPlay.css'

const NO_CARDS: readonly CardId[] = []
const NO_HELD: readonly CardHeldUnits[] = []

// ── the toggle ──────────────────────────────────────────────────────────────────────────────────

/** The pull-tab beside one player's card. `className` places it (rail seat or the local corner).
 *  Not rendered at all while the player has nothing in play — a tab over nothing is clutter. */
export function PlayerInPlayToggle({
  player,
  className,
  style,
}: {
  player: PlayerSummary
  className?: string
  style?: CSSProperties
}) {
  const open = useInPlayPanelStore((s) => s.openPlayerId === player.id)
  const togglePlayer = useInPlayPanelStore((s) => s.togglePlayer)
  const count = inPlayCount(player)
  if (count === 0) return null
  return (
    <InPlayToggle
      direction="right"
      open={open}
      count={count}
      label={`${player.name}'s cards in play`}
      onToggle={() => togglePlayer(player.id)}
      className={className}
      style={style}
    />
  )
}

/**
 * The box of a player card's BODY (the framed panel, below the hero icon that overhangs its top) —
 * what a tab lines up with: same top, same height, flush against its right edge. Measured, because
 * the body's offset depends on the card's container-query sizing (`PlayerCard.css`), and kept in
 * step with every resize of the card. `null` until the card is mounted.
 */
function useCardBodyBox(getBody: () => HTMLElement | null): DOMRect | null {
  const [box, setBox] = useState<DOMRect | null>(null)
  useLayoutEffect(() => {
    const body = getBody()
    if (!body) return
    const measure = () => {
      const r = body.getBoundingClientRect()
      setBox((prev) =>
        prev && prev.top === r.top && prev.left === r.left && prev.width === r.width && prev.height === r.height
          ? prev
          : r,
      )
    }
    measure()
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    ro?.observe(body)
    window.addEventListener('resize', measure)
    window.addEventListener('scroll', measure, true)
    return () => {
      ro?.disconnect()
      window.removeEventListener('resize', measure)
      window.removeEventListener('scroll', measure, true)
    }
  })
  return box
}

/**
 * Where the viewer's own tab sits RELATIVE TO THE LOCAL CARD: how far right of the card's left edge
 * the body ends (`dx`), how far above the card's bottom edge the body ends (`dy`), and the body's
 * height. All three are differences between two boxes of the same fixed card, so they survive the
 * card moving on screen; they change only when the card or its body changes size, which a
 * `ResizeObserver` reports. `null` until the card is laid out (or while it has no size).
 */
interface LocalTabOffsets {
  dx: number
  dy: number
  height: number
}

function useLocalCardOffsets(): LocalTabOffsets | null {
  const [offsets, setOffsets] = useState<LocalTabOffsets | null>(null)
  useLayoutEffect(() => {
    const card = document.querySelector<HTMLElement>('.player-card--local')
    const body = card?.querySelector<HTMLElement>('.player-card__body') ?? null
    if (!card || !body) return
    const measure = () => {
      const c = card.getBoundingClientRect()
      const b = body.getBoundingClientRect()
      // A card with no box (detached, or not laid out yet) says nothing; the CSS fallback places
      // the tab until it does.
      const next =
        b.width === 0 || b.height === 0
          ? null
          : { dx: b.right - c.left, dy: c.bottom - b.bottom, height: b.height }
      setOffsets((prev) =>
        prev === next ||
        (prev && next && prev.dx === next.dx && prev.dy === next.dy && prev.height === next.height)
          ? prev
          : next,
      )
    }
    measure()
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    ro?.observe(card)
    ro?.observe(body)
    window.addEventListener('resize', measure)
    return () => {
      ro?.disconnect()
      window.removeEventListener('resize', measure)
    }
  })
  return offsets
}

/**
 * The viewer's own tab, flush against the bottom-left card's body; it is its own panel anchor.
 *
 * sc-boardgame/ui-browser#106: the tab used to be placed at the body's measured SCREEN position
 * (`top`/`left` in px), re-measured on resize, scroll and body resizes. Anything that moved the
 * fixed card without resizing its body left the tab at a stale spot — on an iPhone, rotating into
 * landscape measures while Safari is still mid-rotation, which put the tab below the bottom of the
 * screen until something (opening the console, whose log scrolls) happened to re-measure. Now the
 * tab is anchored in CSS to the same corner the card is (`.player-seat__toggle--local`), and only
 * its offsets from that corner are measured — those cannot go stale when the card moves.
 */
export function LocalInPlayToggle({ player }: { player: PlayerSummary }) {
  const ref = useRef<HTMLDivElement | null>(null)
  const empty = inPlayCount(player) === 0
  const offsets = useLocalCardOffsets()
  useEffect(() => {
    const el = ref.current
    if (!el) return
    return registerInPlayAnchor(player.id, el)
  }, [player.id, empty])
  if (empty) return null
  return (
    <div
      ref={ref}
      className="player-seat__toggle--local"
      style={
        offsets
          ? ({
              '--inplay-local-dx': `${offsets.dx}px`,
              '--inplay-local-dy': `${offsets.dy}px`,
            } as CSSProperties)
          : undefined
      }
    >
      <PlayerInPlayToggle
        player={player}
        style={offsets ? { height: offsets.height, minHeight: 0 } : undefined}
      />
    </div>
  )
}

/** One opponent's rail seat: their card with the in-play tab beside it, lined up with the card's body. */
export function PlayerSeat({ player, children }: { player: PlayerSummary; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    return registerInPlayAnchor(player.id, el)
  }, [player.id])
  const body = useCardBodyBox(() => ref.current?.querySelector<HTMLElement>('.player-card__body') ?? null)
  const seatTop = ref.current?.getBoundingClientRect().top
  const tabStyle: CSSProperties | undefined =
    body && seatTop !== undefined ? { marginTop: body.top - seatTop, height: body.height, minHeight: 0 } : undefined
  return (
    <div ref={ref} className="player-seat">
      {children}
      <PlayerInPlayToggle player={player} className="player-seat__toggle" style={tabStyle} />
    </div>
  )
}

// ── held units ──────────────────────────────────────────────────────────────────────────────────

function heldLabel(held: CardHeldUnits, unitName: (id: string) => string): string {
  return held.units.map((u) => `${u.count}× ${unitName(u.unitDefId)}`).join(', ')
}

/** The units on one Leadership card, drawn over the card's lower half. Draggable onto the map when
 *  they belong to the viewer and the server offers a move for them right now. */
function HeldUnitsTile({ held, owner, isOwn }: { held: CardHeldUnits; owner: PlayerSummary; isOwn: boolean }) {
  const units = useGameStore((s) => s.catalog.units)
  const slug = leaderSlugFromHeroArt(owner.heroArt)
  const visuals = { race: RACE_BY_SLUG[slug], color: factionColorFromHeroArt(owner.heroArt), leaderSlug: slug }
  useLiveLegalSeq()
  const live = useIsLiveMode()
  const label = heldLabel(held, (id) => units[id as keyof typeof units]?.name ?? id)
  const movable = live && isOwn && liveHeldUnitsMovable(held.cardKey)
  const total = held.units.reduce((n, u) => n + u.count, 0)
  const modelId = held.units[0]?.unitDefId

  const onPress = (_payload: unknown, e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !movable || !liveModeActive()) return
    e.stopPropagation()
    usePlacementStore.getState().startDrag({
      kind: 'heldUnits',
      cardKey: held.cardKey,
      label,
      unitDefIds: held.units.map((u) => u.unitDefId),
      origin: { x: e.clientX, y: e.clientY },
    })
    trackPlacementGround(e.clientX, e.clientY)
    beginPointerSession(e.currentTarget, e.pointerId, {
      onMove: (ev: PointerEvent) => trackPlacementGround(ev.clientX, ev.clientY),
      onUp: (ev: PointerEvent) => {
        void releasePlacementDrag(ev.clientX, ev.clientY)
      },
      onCancel: () => cancelPlacementDrag(),
    })
  }

  return (
    <StagingTile
      className={`inplay-held${movable ? ' inplay-held--movable' : ''}`}
      canvasClassName="inplay-held__canvas"
      labelClassName="inplay-held__label"
      label={`${total}`}
      ariaLabel={movable ? `${label} on this card — drag onto an area on the map` : `${label} on this card`}
      payload={held}
      onPress={onPress}
      model={
        modelId === undefined ? undefined : (
          <ModelView
            kind="unit"
            unitDefId={modelId}
            race={visuals.race}
            color={visuals.color}
            leaderSlug={visuals.leaderSlug}
          />
        )
      }
    />
  )
}

/** A Leadership card in the panel. On the viewer's own panel it is also a build drop zone. */
function LeadershipInPlayCard({
  id,
  cardKey,
  held,
  width,
  owner,
  isOwn,
}: {
  id: CardId
  cardKey: string | undefined
  held: CardHeldUnits | undefined
  width: number
  owner: PlayerSummary
  isOwn: boolean
}) {
  const ref = useRef<HTMLDivElement | null>(null)
  const accepting = useCardDropHoverStore((s) => cardKey !== undefined && s.acceptingCardKeys.has(cardKey))
  const hovered = useCardDropHoverStore((s) => cardKey !== undefined && s.hoveredCardKey === cardKey)
  useEffect(() => {
    if (!isOwn || cardKey === undefined) return
    return registerCardDropZone(cardKey, () => ref.current?.getBoundingClientRect() ?? null)
  }, [isOwn, cardKey])
  const classes = ['inplay-leadership', accepting && 'inplay-leadership--drop-ok', hovered && 'inplay-leadership--drop-hover']
    .filter(Boolean)
    .join(' ')
  return (
    <div ref={ref} className={classes} data-card-key={cardKey}>
      <InPlayCard id={id} width={width}>
        {held && <HeldUnitsTile held={held} owner={owner} isOwn={isOwn} />}
      </InPlayCard>
    </div>
  )
}

/** `CardId` → wire `leadershipCardKey`, from the projected catalog's Leadership roster. */
function useLeadershipKeyByCardId(): ReadonlyMap<number, string> {
  const leadershipCards = useGameStore((s) => s.catalog.leadershipCards)
  return useMemo(() => {
    const out = new Map<number, string>()
    for (const list of Object.values(leadershipCards ?? {})) {
      for (const c of list ?? []) out.set(c.cardId, leadershipCardKey(c))
    }
    return out
  }, [leadershipCards])
}

// ── the panel ───────────────────────────────────────────────────────────────────────────────────

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="inplay-section" aria-label={title}>
      <h3 className="inplay-section__title">{title}</h3>
      <div className="inplay-section__cards">{children}</div>
    </section>
  )
}

/** One player's sections. Exported for tests; the host is what mounts it. */
export function PlayerInPlayContents({ player }: { player: PlayerSummary }) {
  const localPlayerId = useGameStore((s) => s.localPlayerId)
  const { width: vw, height: vh } = useViewportSize()
  const cardWidth = inPlayPanelCardWidthPx(vw, vh)
  const keyByCardId = useLeadershipKeyByCardId()
  const isOwn = player.id === localPlayerId

  const events = player.eventCardsInPlay ?? NO_CARDS
  const techs = player.playAreaTechnologies ?? NO_CARDS
  const leadership = player.leadershipCardsInPlay ?? NO_CARDS
  const held = player.cardHeldUnits ?? NO_HELD
  // Brood War only by construction: the projection never fills this under the base ruleset.
  const showLeadership = leadership.length > 0

  if (events.length === 0 && techs.length === 0 && !showLeadership) {
    return <p className="inplay-panel__empty">Nothing in play</p>
  }

  return (
    <>
      {events.length > 0 && (
        <Section title="Event cards">
          {events.map((id) => (
            <InPlayCard key={id} id={id} width={cardWidth} />
          ))}
        </Section>
      )}
      {techs.length > 0 && (
        <Section title="Technology">
          {techs.map((id, i) => (
            // Two copies of one technology are two real cards with the same id — index the key.
            <InPlayCard key={`${id}-${i}`} id={id} width={cardWidth} />
          ))}
        </Section>
      )}
      {showLeadership && (
        <Section title="Leadership">
          {leadership.map((id) => (
            <LeadershipInPlayCard
              key={id}
              id={id}
              cardKey={keyByCardId.get(id)}
              held={held.find((h) => h.card === id)}
              width={cardWidth}
              owner={player}
              isOwn={isOwn}
            />
          ))}
        </Section>
      )}
    </>
  )
}

interface PanelPlacement {
  left: number
  top?: number
  bottom?: number
  maxWidth: number
  maxHeight: number
}

const PANEL_GAP = 4
const EDGE = 8

function placementFor(anchor: DOMRect, vw: number, vh: number): PanelPlacement {
  const left = Math.round(anchor.right + PANEL_GAP)
  const maxWidth = Math.max(0, vw - left - EDGE)
  const lowerHalf = anchor.top + anchor.height / 2 > vh / 2
  return lowerHalf
    ? { left, bottom: Math.round(vh - anchor.bottom), maxWidth, maxHeight: Math.max(0, anchor.bottom - EDGE) }
    : { left, top: Math.round(anchor.top), maxWidth, maxHeight: Math.max(0, vh - anchor.top - EDGE) }
}

/** Mounted once (`HudOverlay`): renders the open player's panel beside that player's seat. */
export function PlayerInPlayPanelHost() {
  const openPlayerId = useInPlayPanelStore((s) => s.openPlayerId)
  const closePlayer = useInPlayPanelStore((s) => s.closePlayer)
  const players = useGameStore((s) => s.players)
  const player = openPlayerId === null ? undefined : players.find((p) => p.id === openPlayerId)
  const [placement, setPlacement] = useState<PanelPlacement | null>(null)

  // A player who left the view (a fresh seed without them), or whose last card left play, closes
  // their panel — its tab is gone, so nothing would be left to close it with.
  const empty = player !== undefined && inPlayCount(player) === 0
  useEffect(() => {
    if (openPlayerId !== null && (!player || empty)) closePlayer()
  }, [openPlayerId, player, empty, closePlayer])

  useLayoutEffect(() => {
    if (openPlayerId === null) {
      setPlacement(null)
      return
    }
    const measure = () => {
      const el = getInPlayAnchor(openPlayerId)
      if (!el) {
        setPlacement(null)
        return
      }
      const next = placementFor(el.getBoundingClientRect(), window.innerWidth, window.innerHeight)
      setPlacement((prev) =>
        prev &&
        prev.left === next.left &&
        prev.top === next.top &&
        prev.bottom === next.bottom &&
        prev.maxWidth === next.maxWidth &&
        prev.maxHeight === next.maxHeight
          ? prev
          : next,
      )
    }
    measure()
    // `capture` so a scroll of the opponent rail (an element, not the window) is heard too.
    window.addEventListener('scroll', measure, true)
    window.addEventListener('resize', measure)
    const el = getInPlayAnchor(openPlayerId)
    const observer = typeof ResizeObserver === 'undefined' || !el ? null : new ResizeObserver(measure)
    if (el) observer?.observe(el)
    return () => {
      window.removeEventListener('scroll', measure, true)
      window.removeEventListener('resize', measure)
      observer?.disconnect()
    }
  }, [openPlayerId])

  if (!player || !placement) return null

  const style: CSSProperties = {
    left: placement.left,
    top: placement.top,
    bottom: placement.bottom,
    maxWidth: placement.maxWidth,
    maxHeight: placement.maxHeight,
  }
  return (
    <div className="inplay-panel inplay-panel--player" style={style} aria-label={`${player.name}'s cards in play`}>
      <PlayerInPlayContents player={player} />
    </div>
  )
}
