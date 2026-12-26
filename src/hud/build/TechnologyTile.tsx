/**
 * One draggable source tile on the overlay's Technology page. Same drag-source contract as
 * `ImageTile`/ `ModelTile` — a pointer-down anywhere on the tile starts a `target: 'toStaging'`
 * free-placement drag through `BuildDragContext`, no new drag controller — but the VISUAL is a
 * real `<Card>`.
 */
import type { PointerEvent as ReactPointerEvent } from 'react'
import type { CardId } from '../../engine/types'
import { factionFromHeroArt } from '../../state/factions'
import { useGameStore } from '../../state/gameStore'
import { useUiStore } from '../../state/uiStore'
import { scaledPx, useUiScale } from '../../state/uiScale'
import { Card } from '../common/Card'
import { useBuildDrag } from './buildDragApi'
import { LockHint } from './LockHint'
import { onEnter } from '../common/pressable'
import { ownTechnologyCardId } from './ownTechnologyCard'
import { useHoldToDragPress } from '../common/dnd/useHoldToDragPress'

/**
 * Preview width for a technology tile, in px, AT `--ui-scale: 1`. Sized to sit in the same
 * `build-modal__unit-grid` the buildings/modules tiles use without a second grid geometry.
 */
const TECHNOLOGY_CARD_WIDTH = 92

export function TechnologyTile({
  techName,
  color,
  locked = false,
  hint,
  cardId,
  technologyCardId,
}: {
  /** The `techName` the offering `legal` `PurchaseTechnology` carried — carried VERBATIM into the
   *  cart and back out to `matchPurchaseTechnology` at submit time. */
  techName: string
  color: string
  /**
   * Structurally non-interactive — greyed and not a drag source. Defaults to `false`, so every
   * pre-J6 call site is unchanged.
   */
  locked?: boolean
  /**
   * The printed reason a LOCKED tile is locked (e.g. "Already in your play area"). Ignored when
   * `locked` is false.
   */
  hint?: string
  /**
   * The EXACT `CardId` to render, when the caller already has one — the Inventory Technology
   * page always does, because it reads real `CardId`s straight off
   * `LocalPlayerState.technologyDeck`/`playAreaTechnologies`.
   */
  cardId?: CardId
  /**
   * Deliberately a separate prop from `cardId` above even though the Inventory passes the same
   * value to both: `cardId` decides which FACE to render and is a display concern, this one
   * decides which COST applies and is a cart concern.
   */
  technologyCardId?: CardId
}) {
  const { startDrag, addToStaging } = useBuildDrag()
  const uiScale = useUiScale()
  // An explicit `cardId` (the Inventory page always has one) wins; otherwise resolve the bare
  // `techName` within the VIEWER'S OWN faction pool, falling back to the global
  // `technologyCardIds` bridge only when that can't answer. See `ownTechnologyCard.ts`'s header.
  const faction = useGameStore((s) => {
    const me = s.players.find((p) => p.id === s.localPlayerId)
    return me ? factionFromHeroArt(me.heroArt) : undefined
  })
  const catalog = useGameStore((s) => s.catalog)
  const cardIdForTech: CardId | undefined =
    cardId ?? ownTechnologyCardId(techName, faction, catalog)

  const payload = {
    kind: 'technology',
    technologyId: techName,
    technologyCardId,
    label: techName,
    color,
    target: 'toStaging',
  } as const
  // On a finger, the drag now waits for a hold AND THEN a move; a plain swipe scrolls the
  // Inventory instead. A mouse press calls straight through, unchanged.
  //
  // `.build-model-tile--card` carries the matching `touch-action` relaxation for the same reason
  // and with the same scope; the two must stay wired together or scoped back together.
  const beginDrag = useHoldToDragPress((at) => {
    // `<Card>`'s hover-enlarge portal is `pointer-events: auto` — useful while browsing, in the way
    // while dragging. Collapse it as the drag starts (the shared `enlargedCardId` slot, the same
    // field `<Card>` itself drives) rather than suppressing the enlarge entirely, so the
    // read-before-you-buy affordance survives.
    useUiStore.getState().setEnlargedCardId(null)
    startDrag(payload, at.clientX, at.clientY)
  })

  const onPointerDown = (e: ReactPointerEvent) => {
    e.preventDefault()
    beginDrag(e)
  }

  return (
    <div
      className={`build-model-tile build-model-tile--card${locked ? ' build-model-tile--locked' : ''}`}
      role="button"
      tabIndex={locked ? -1 : 0}
      aria-disabled={locked || undefined}
      aria-label={
        locked
          ? `${techName} — ${hint ?? 'not draggable'}`.trim()
          : `Add ${techName} to the staging`
      }
      title={locked ? (hint ? `${techName} — ${hint}` : techName) : techName}
      onPointerDown={locked ? undefined : onPointerDown}
      onKeyDown={locked ? undefined : onEnter(() => addToStaging?.(payload))}
    >
      <div className="build-model-tile__canvas build-model-tile__canvas--card">
        {cardIdForTech !== undefined ? (
          // It now lands in the free band left of and below Staging, and is sized to it — see
          // `hud/common/cardEnlargeAnchor.ts`.
          <Card
            id={cardIdForTech}
            width={scaledPx(TECHNOLOGY_CARD_WIDTH, uiScale)}
            enlargeAnchor="stagingBelow"
          />
        ) : (
          // No `CardId` for this design (mock mode, or a catalog that doesn't carry it). A named
          // box, never a guessed `<img>` — the same honest-absence shape `<Card>`'s own placeholder
          // face has, just without a `CardDef` to build it from.
          <span className="build-technology-tile__no-card">{techName}</span>
        )}
      </div>
      <span className="build-model-tile__label">{techName}</span>
      {/*
       * Same treatment as `ModelTile`/`ImageTile` — see either of their own comments on this
       * block for the full rationale.
       */}
      {locked && hint && <LockHint hint={hint} />}
    </div>
  )
}
