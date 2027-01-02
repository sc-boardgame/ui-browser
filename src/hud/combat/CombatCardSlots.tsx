/**
 * CombatCardSlots — the placed standard/reinforcement cards, as flat quads on the ground.
 *
 * Two slots per side per skirmish: `standardCard` (inner, `CBT-BG-120`) and `reinforcementCard`
 * (outer, `CBT-BG-130`), read straight off `table.slots` — every position below is
 * `slot.position`/`slot.half` from the real `combatSlots` table, never a literal.
 */
import { useEffect, useMemo } from 'react'
import type { ThreeEvent } from '@react-three/fiber'
import * as THREE from 'three'
import { useLongPressHover } from '../common/useLongPressHover'
import type { CardId, PlayerSummary } from '../../engine/types'
import { cardBackArtFromHeroArt } from '../../state/cardBackArt'
import { useCombatStore } from '../../state/combatStore'
import { playerIdForSide, viewerBattleSide } from '../../state/combatModel'
import { useGameStore } from '../../state/gameStore'
import { playerColor } from '../../state/palette'
import { CombatCardMotion } from './CombatMotion'
import { combatCardFace } from './combatCardFace'
import { useCombatCardPreviewStore } from './combatCardPreviewStore'
import { CARD_LOCAL_HALF, CARD_PLANE_LIFT, cardSpin } from './combatCardGeometry'
import { useIsLiveMode } from '../../live/liveReact'
// The revealed-card display path — READ ONLY, renderer-only.
import { useCurrentBattleSkirmishReveals } from '../../live/skirmishRevealLog'
import type { SkirmishReveal } from '../../live/skirmishRevealLog'
// The placed-slot display path — READ ONLY, renderer-only, same shape as the reveal path above.
import { isCardPlaced, useCurrentBattleCardPlacements } from '../../live/combatCardPlacementLog'
import type { EngineCardSlot } from '../../live/combatCardPlacementLog'
// The drag SOURCE for a placed card — `useCombatDrag` is no-op-safe outside a provider, the same
// seam `CombatHands.tsx`'s hand-card drag source already uses.
import { useCombatDrag } from './combatDragApi'
// Live mode's draggability half — `useLiveStore((s) => s.legal)` read here (the render site),
// never inside `combatDrop.ts`.
import { useLiveStore } from '../../live/liveStore'
// Already this file's neighbour import (`CombatHands.tsx` reads it the same way, through the
// same `useCombatStore((s) => combatCardPlacementSide(s) === 'viewer')` shape).
import {
  combatCardPlacementSide,
  combatCardUnplaceLegal,
  combatCardUnplaceOpen,
} from './combatDrop'
import type {
  CombatBattleSide,
  CombatCardDragPayload,
  CombatCardPlacement,
  CombatSide,
  CombatSkirmish,
  CombatSlot,
  CombatSlotTable,
} from './combatTypes'

export interface CombatCardSlotsProps {
  table: CombatSlotTable
}

/**
 * Transient-only tint: `<CardMarker fallbackColor>` is what a card slot shows for the instant
 * before its real texture (art or back) resolves, or — degenerately — if that texture never
 * does. A neutral, faction-agnostic grey rather than a guessed hex, kept separate from the
 * per-owner `playerColor` tint used for a face-up card's OWN degrade.
 */
const COMBAT_CARD_NEUTRAL_FALLBACK = '#3a3f4d'

/** The dashed empty-slot outline's colour and dash rhythm. */
const EMPTY_CARD_OUTLINE_COLOR = '#f4f1ea'
const EMPTY_CARD_OUTLINE_OPACITY = 0.55
const EMPTY_CARD_OUTLINE_DASH = 0.08
const EMPTY_CARD_OUTLINE_GAP = 0.06

/**
 * A dashed rectangle lying flat on the ground at `position`, sized from `CARD_LOCAL_HALF`
 * (`combatCardGeometry.ts`) — never a hand-picked size, so a retune of `CARD_W`/`CARD_ASPECT` in
 * `combatSceneLayout.ts` resizes this outline automatically.
 */
function EmptyCardOutline({
  position,
  side,
}: {
  position: [number, number, number]
  side: CombatSide
}) {
  const [hx, hz] = CARD_LOCAL_HALF

  const geometry = useMemo(() => {
    const corners: [number, number][] = [
      [-hx, -hz],
      [hx, -hz],
      [hx, hz],
      [-hx, hz],
    ]
    const points: number[] = []
    for (let i = 0; i < corners.length; i++) {
      const [x0, z0] = corners[i]
      const [x1, z1] = corners[(i + 1) % corners.length]
      points.push(x0, 0, z0, x1, 0, z1)
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))

    const vertexCount = points.length / 3
    const distances: number[] = [0]
    for (let i = 1; i < vertexCount; i++) {
      const dx = points[i * 3] - points[(i - 1) * 3]
      const dy = points[i * 3 + 1] - points[(i - 1) * 3 + 1]
      const dz = points[i * 3 + 2] - points[(i - 1) * 3 + 2]
      distances.push(distances[i - 1] + Math.hypot(dx, dy, dz))
    }
    geo.setAttribute('lineDistance', new THREE.Float32BufferAttribute(distances, 1))
    return geo
  }, [hx, hz])

  const material = useMemo(
    () =>
      new THREE.LineDashedMaterial({
        color: EMPTY_CARD_OUTLINE_COLOR,
        dashSize: EMPTY_CARD_OUTLINE_DASH,
        gapSize: EMPTY_CARD_OUTLINE_GAP,
        transparent: true,
        opacity: EMPTY_CARD_OUTLINE_OPACITY,
      }),
    [],
  )

  useEffect(
    () => () => {
      geometry.dispose()
      material.dispose()
    },
    [geometry, material],
  )

  return (
    <group
      position={[position[0], position[1] + CARD_PLANE_LIFT, position[2]]}
      rotation={[0, cardSpin(side), 0]}
    >
      <lineSegments geometry={geometry} material={material} />
    </group>
  )
}

/**
 * Which `CombatCardPlacement` belongs to which SCREEN side, for one skirmish — the same
 * engine-axis-to-screen-axis bridge `combatModel.ts`'s `sideOfUnit`/`supportersBySide` apply to
 * units, applied here to a skirmish's two card placements instead.
 */
function cardsBySide(
  rightBattleSide: CombatBattleSide,
  skirmish: CombatSkirmish,
): Record<CombatSide, CombatCardPlacement> {
  return rightBattleSide === 'ATTACKER'
    ? { viewer: skirmish.attackerCards, opponent: skirmish.defenderCards }
    : { viewer: skirmish.defenderCards, opponent: skirmish.attackerCards }
}

/**
 * Which REVEALED card id belongs in one slot — the same engine-axis-to-screen-axis bridge
 * `cardsBySide` above applies to a `CombatSkirmish`, applied to a `SkirmishReveal` from the
 * event log instead (its `attacker`/`defender` are on the ENGINE axis, exactly as the wire's
 * are).
 */
function revealedCardId(
  reveal: SkirmishReveal,
  rightBattleSide: CombatBattleSide,
  side: CombatSide,
  kind: 'standardCard' | 'reinforcementCard',
): CardId | null {
  const bySide =
    rightBattleSide === 'ATTACKER'
      ? { viewer: reveal.attacker, opponent: reveal.defender }
      : { viewer: reveal.defender, opponent: reveal.attacker }
  const result = bySide[side]
  return kind === 'standardCard' ? result.standard : result.reinforcement
}

/**
 * The same engine-axis-to-screen-axis bridge `cardsBySide`/`revealedCardId` above apply, ported
 * to `combatCardPlacementLog.ts`'s keying — its map is keyed on the ENGINE `CombatBattleSide`
 * ('ATTACKER'/'DEFENDER'), exactly as the event log itself is, never on the screen's
 * `CombatSide`.
 */
function engineSideFor(rightBattleSide: CombatBattleSide, side: CombatSide): CombatBattleSide {
  if (side === 'viewer') return rightBattleSide
  return rightBattleSide === 'ATTACKER' ? 'DEFENDER' : 'ATTACKER'
}

/** `CombatSlotKind`'s two card variants ('standardCard'/'reinforcementCard') to the event log's own
 *  vocabulary ('STANDARD'/'REINFORCEMENT', `../ui-console/src/core/model/enums.ts:9`'s
 *  `CombatCardSlot`) — a pure vocabulary translation, not a redaction/visibility decision. */
function engineSlotFor(kind: 'standardCard' | 'reinforcementCard'): EngineCardSlot {
  return kind === 'standardCard' ? 'STANDARD' : 'REINFORCEMENT'
}

/**
 * The H8 fix, in one place: an OUTER `<group>` carries `slot.position` (lifted by
 * `CARD_PLANE_LIFT`, item 6) and the in-plane `cardSpin(side)` rotation; `<CardMarker>` itself
 * receives NEITHER `position` NOR `rotationY` — both are this wrapper's job now.
 */
/** No-op fallback for `useLongPressHover`'s required callbacks when this marker isn't
 *  `previewable` — the hook itself must still be called unconditionally (rules of hooks), but its
 *  handlers are then never wired onto the group below, so these are never invoked either. */
function noopThreeEvent(): void {}

function CardSlotMarker({
  slotId,
  row,
  position,
  side,
  textureUrl,
  fallbackColor,
  width,
  onPointerOver,
  onPointerOut,
  onClick,
  onPointerDown,
}: {
  slotId: string
  row: number
  position: [number, number, number]
  side: CombatSide
  textureUrl: string | null
  fallbackColor: string
  width: number
  onPointerOver?: (e: ThreeEvent<PointerEvent>) => void
  onPointerOut?: (e: ThreeEvent<PointerEvent>) => void
  onClick?: (e: ThreeEvent<MouseEvent>) => void
  onPointerDown?: (e: ThreeEvent<PointerEvent>) => void
}) {
  const [x, y, z] = position
  // `previewable` mirrors `faceUpCard`'s own flag: a marker with no
  // `onPointerOver`/`onPointerOut` (an empty outline or a card back) has nothing for a long
  // press to gate, so it gets none of this hook's handlers either — "no handler at all, not a
  // disabled one", the same contract this file already applies to `onPointerDown`.
  const previewable = onPointerOver !== undefined || onPointerOut !== undefined
  const longPress = useLongPressHover<ThreeEvent<PointerEvent>>({
    onHoverStart: onPointerOver ?? noopThreeEvent,
    onHoverEnd: onPointerOut ?? noopThreeEvent,
  })
  // Composed, not replaced: `onPointerDown` above is the pre-existing drag source (when
  // `draggable`), and it stays the ONLY thing that runs for a mouse or for a draggable-but-not-
  // previewable marker — `longPress.onPointerDown` is itself a no-op for `pointerType ===
  // 'mouse'` and does nothing when not `previewable`, so composing it here never changes the
  // pre-existing drag-start behaviour.
  const handlePointerDown =
    onPointerDown || previewable
      ? (e: ThreeEvent<PointerEvent>) => {
          onPointerDown?.(e)
          if (previewable) longPress.onPointerDown(e)
        }
      : undefined
  return (
    <group
      position={[x, y + CARD_PLANE_LIFT, z]}
      rotation={[0, cardSpin(side), 0]}
      onPointerOver={onPointerOver}
      onPointerOut={onPointerOut}
      onClick={onClick}
      onPointerDown={handlePointerDown}
      onPointerMove={previewable ? longPress.onPointerMove : undefined}
      onPointerUp={previewable ? longPress.onPointerUp : undefined}
      onPointerCancel={previewable ? longPress.onPointerCancel : undefined}
      onPointerLeave={previewable ? longPress.onPointerLeave : undefined}
    >
      <CombatCardMotion
        slotId={slotId}
        row={row}
        textureUrl={textureUrl}
        fallbackColor={fallbackColor}
        width={width}
      />
    </group>
  )
}

export function CombatCardSlots({ table }: CombatCardSlotsProps) {
  const skirmishes = useCombatStore((s) => s.skirmishes)
  // Read once, checked per slot below (`CombatSkirmishClickTargets.tsx`'s own
  // `resolvedRows.includes(row)` gate is the precedent for this shape).
  const resolvedRows = useCombatStore((s) => s.resolvedRows)
  // A reactive subscription (not a plain function call): a mode change must re-render this
  // component.
  const live = useIsLiveMode()
  // The revealed-card display path. READ ONLY: this map's ids reach `<CardMarker textureUrl>`
  // and nothing else — never `combatStore`, never `placement`, never `combatCardFace`, never
  // `combatCardPreviewStore`.
  const reveals = useCurrentBattleSkirmishReveals()
  // The placed-slot display path. READ ONLY: this map's booleans reach exactly one place —
  // `combatCardFace`'s `placed` parameter — and nothing else.
  const cardPlacements = useCurrentBattleCardPlacements()
  // Identical value to before for every participant.
  const viewerId = useCombatStore((s) => playerIdForSide(s, 'viewer'))
  const rightBattleSide = useCombatStore((s) => viewerBattleSide(s) ?? 'ATTACKER')
  const isParticipant = useCombatStore((s) => viewerBattleSide(s) !== null)
  const opponentId = useCombatStore((s) => playerIdForSide(s, 'opponent'))
  const units = useCombatStore((s) => s.units)
  const catalogCards = useGameStore((s) => s.catalog.cards)
  const players = useGameStore((s) => s.players)
  const setHovered = useCombatCardPreviewStore((s) => s.setHovered)
  const toggleLocked = useCombatCardPreviewStore((s) => s.toggleLocked)
  // The drag source. `startDrag` is no-op-safe outside a `<CombatDragProvider>` — see
  // `combatDragApi.ts`'s own header.
  const { startDrag } = useCombatDrag()
  // Live mode's draggability half — see `combatDrop.ts`'s `combatCardUnplaceLegal` doc comment
  // for why this store read lives here and not there. `null` before the first legal fetch, which
  // `combatCardUnplaceLegal` already treats as "nothing draggable."
  const legal = useLiveStore((s) => s.legal)
  // Mock mode's draggability half — see `combatDrop.ts`'s `combatCardUnplaceOpen` doc comment
  // for why this is narrower than `combatCardPlacementSide`. A reactive subscription so a
  // step/awaiting change re-renders this component, exactly like every other `useCombatStore`
  // read above.
  const mockUnplaceOpen = useCombatStore((s) => combatCardUnplaceOpen(s))
  // ⭐⭐ "After confirming card placement, the own cards should flip on the backside … until the
  // skirmish is resolved."
  const concealOwn = useCombatStore((s) => combatCardPlacementSide(s) !== 'viewer')

  const playerById = useMemo(
    () => new Map<string, PlayerSummary>(players.map((p) => [p.id as string, p])),
    [players],
  )

  // The predicate is a TYPE predicate now (it was a plain boolean) so `slot.kind` is narrowed to
  // the two card kinds for the rest of this component — `revealedCardId` below picks a
  // `SideResult` component from it and must not be handed a `'frontline'`. Purely a typing
  // change: the runtime filter is character-for-character the same test it always was.
  const cardSlots = useMemo(
    () =>
      table.slots.filter(
        (slot): slot is CombatSlot & { kind: 'standardCard' | 'reinforcementCard' } =>
          slot.kind === 'standardCard' || slot.kind === 'reinforcementCard',
      ),
    [table],
  )

  /** Starts dragging a placed card out of `slot`. `id` is null for an unseen card from the deck. */
  function dragOutOf(
    slot: (typeof cardSlots)[number],
    id: CardId | null,
    art: string | null,
    color: string,
  ) {
    return (e: ThreeEvent<PointerEvent>) => {
      // Stops this press from also reaching a camera pan / ancestor handler — the same guard
      // `PlacedUnitGroup`/`BaseMarker` use for their own drag-source `onPointerDown`s. It does
      // NOT stop the browser's native `click` from firing on THIS element later if the pointer
      // never actually moves — see `CardSlotMarker`'s own header for why the two coexist.
      e.stopPropagation()
      const payload: CombatCardDragPayload = {
        kind: 'combatCard',
        cardId: id,
        from: {
          kind: 'slot',
          row: slot.row,
          slot: slot.kind === 'standardCard' ? 'standard' : 'reinforcement',
        },
        art,
        color,
      }
      startDrag(payload, e.nativeEvent.clientX, e.nativeEvent.clientY)
    }
  }

  /** A face-up card at `slot`, with the owning player's colour as `<CardMarker>`'s degrade tint. */
  function faceUpCard(
    slot: (typeof cardSlots)[number],
    id: CardId,
    opts: { previewable: boolean; draggable: boolean },
  ) {
    const ownerId = slot.side === 'viewer' ? viewerId : opponentId
    const ownerPlayer = playerById.get(ownerId)
    const art = catalogCards[id]?.art ?? null
    const fallbackColor = ownerPlayer
      ? playerColor(ownerPlayer.colorIndex)
      : COMBAT_CARD_NEUTRAL_FALLBACK
    // The drag source, built only when `opts.draggable` — a card that may not be dragged gets no
    // `onPointerDown` at all, not a disabled one.
    const handlePointerDown = opts.draggable ? dragOutOf(slot, id, art, fallbackColor) : undefined
    return (
      <CardSlotMarker
        key={slot.id}
        slotId={slot.id}
        row={slot.row}
        position={slot.position}
        side={slot.side}
        textureUrl={art}
        fallbackColor={fallbackColor}
        // Sized from the SAME `CARD_LOCAL_HALF` `EmptyCardOutline` builds its own local
        // rectangle from. `slot.half[0] * 2` is NOT the right quantity here any more: after
        // `combatSceneLayout.ts`'s footprint fix, `slot.half` is the card's POST-rotation WORLD
        // extent, not the LOCAL width `CardMarker` needs before the outer `cardSpin` wrapper
        // rotates it into place.
        width={CARD_LOCAL_HALF[0] * 2}
        onPointerOver={opts.previewable ? () => setHovered(slot.side, id) : undefined}
        onPointerOut={opts.previewable ? () => setHovered(slot.side, null) : undefined}
        onClick={opts.previewable ? () => toggleLocked(slot.side, id) : undefined}
        onPointerDown={handlePointerDown}
      />
    )
  }

  return (
    <>
      {cardSlots.map((slot) => {
        const skirmish = skirmishes[slot.row]
        if (!skirmish) return null

        // The trigger is the PRESENCE of a `SkirmishCardsRevealed` event for this row in the
        // current battle's window — the server telling every viewer what these cards were —
        // never an inference from a `null` id, a `faceUp` flag or a `resolvedRows` entry. A row
        // with no reveal falls straight through to the pre-existing `combatCardFace` path,
        // byte-identically.
        const reveal = reveals.get(slot.row)
        if (reveal) {
          const revealedId = revealedCardId(reveal, rightBattleSide, slot.side, slot.kind)
          // A side that placed no reinforcement: the event says so itself. Nothing to draw — an
          // outline here would invite a placement into a skirmish that is over.
          if (revealedId === null) return null
          // Previewable, never draggable — a resolved row's cards are spent; the server offers
          // no command for one.
          return faceUpCard(slot, revealedId, { previewable: true, draggable: false })
        }

        // Checked BEFORE `combatCardFace` so a resolved row's slots never render an empty
        // outline or a stale-looking back.
        if (resolvedRows.includes(slot.row)) return null

        const placement = cardsBySide(rightBattleSide, skirmish)[slot.side]
        const slotCardId =
          slot.kind === 'standardCard' ? placement.standard : placement.reinforcement
        const redactable = live
        // `own`: is THIS side the local player's own placement? Only ever true on the screen's
        // 'viewer' slot, and only for a participant — `false` on BOTH slots for a spectator.
        const own = slot.side === 'viewer' && isParticipant
        // Whether the event log confirms a card sits in THIS exact slot, independent of
        // `slotCardId` — the fact `combatCardFace`'s `placed` parameter needs to tell "not
        // placed" from "placed but redacted" honestly.
        const placed = isCardPlaced(
          cardPlacements,
          slot.row,
          engineSideFor(rightBattleSide, slot.side),
          engineSlotFor(slot.kind),
        )
        // A card played from the deck is hidden from its own player too, so its id never arrives:
        // `standardFromDeck` alone says that it lies here.
        const unseenDeckCard =
          slot.kind === 'standardCard' && placement.standardFromDeck && slotCardId === null
        const face = unseenDeckCard
          ? 'back'
          : combatCardFace(own, slotCardId, placement.faceUp, redactable, placed, concealOwn)

        if (face === 'empty') {
          return <EmptyCardOutline key={slot.id} position={slot.position} side={slot.side} />
        }

        if (face === 'back') {
          const front =
            engineSideFor(rightBattleSide, slot.side) === 'ATTACKER'
              ? skirmish.attackerUnit
              : skirmish.defenderUnit
          // A mind-controlled unit's card comes from the deck it was taken from.
          const deckOwnerId =
            placement.standardFromDeck && front ? units[front]?.stolenFrom : undefined
          const ownerId =
            slot.kind === 'standardCard' && deckOwnerId
              ? deckOwnerId
              : slot.side === 'viewer'
                ? viewerId
                : opponentId
          const ownerPlayer = playerById.get(ownerId)
          const art = cardBackArtFromHeroArt(ownerPlayer?.heroArt)
          const canTakeBack =
            own && unseenDeckCard && live && combatCardUnplaceLegal(legal, slot.row, 'standard')
          // A card back has no identity to show — no onPointerOver/onPointerOut/onClick at all.
          return (
            <CardSlotMarker
              key={slot.id}
              slotId={slot.id}
              row={slot.row}
              position={slot.position}
              side={slot.side}
              textureUrl={art}
              fallbackColor={COMBAT_CARD_NEUTRAL_FALLBACK}
              // See `faceUpCard`'s own `width` comment — the same `CARD_LOCAL_HALF`-derived
              // quantity, so a back, a face and an outline are provably the same size.
              width={CARD_LOCAL_HALF[0] * 2}
              onPointerDown={
                canTakeBack ? dragOutOf(slot, null, art, COMBAT_CARD_NEUTRAL_FALLBACK) : undefined
              }
            />
          )
        }

        // face === 'faceUp' — combatCardFace only ever returns this when `slotCardId` resolves.
        if (slotCardId === null) return null // unreachable per combatCardFace's own contract
        // Draggable only for the viewer's OWN placement, and only while it may be taken back:
        // `combatCardUnplaceLegal` (live, selects from `legal`) or `mockUnplaceOpen` (mock, which
        // knows no way back to the deck).
        const cardSlotName: 'standard' | 'reinforcement' =
          slot.kind === 'standardCard' ? 'standard' : 'reinforcement'
        const deckDrawnStandard = slot.kind === 'standardCard' && placement.standardFromDeck
        const draggable =
          own &&
          (live
            ? combatCardUnplaceLegal(legal, slot.row, cardSlotName)
            : mockUnplaceOpen && !deckDrawnStandard)
        return faceUpCard(slot, slotCardId, { previewable: true, draggable })
      })}
    </>
  )
}
