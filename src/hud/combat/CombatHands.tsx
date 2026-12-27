/** CombatHands — band 5: both players' hands. */
import { useMemo, useRef, useState } from 'react'
import type { CSSProperties, PointerEvent as ReactPointerEvent } from 'react'
import { Card } from '../common/Card'
import { CardBack } from '../common/CardBack'
import {
  computeHandLayout,
  handCardIndexAtOffsetX,
  handContainerWidth,
  handCardHeight,
  handRestStep,
} from '../common/handLayout'
import type { HandLayoutConfig } from '../common/handLayout'
import {
  cardLiftPx,
  overflowTranslateYPx,
  raisedAboveNeighboursPx,
  visiblePx,
} from '../common/bottomOverflow'
import type { OverflowSpec, OverflowState } from '../common/bottomOverflow'
import { useCardSelection } from '../common/useCardSelection'
import { useClusterLift } from '../common/useClusterLift'
import { useHandHover } from '../common/useHandHover'
import { useHoverCapable } from '../common/useHoverCapable'
import { SELECT_PRESS_MS, useLongPressHover } from '../common/useLongPressHover'
import { useCombatStore, selectHand } from '../../state/combatStore'
import { useGameStore } from '../../state/gameStore'
import { cardBackArtFromHeroArt } from '../../state/cardBackArt'
import { playerIdForSide, viewerBattleSide } from '../../state/combatModel'
import { makeFactionColorOf } from '../../state/factions'
import { useCombatDrag } from './combatDragApi'
import { useCombatDragStore } from './combatDragStore'
import { combatCardPlacementSide } from './combatDrop'
import {
  COMBAT_HAND_CONFIG,
  COMBAT_HANDS_EDGE_PADDING_PX,
  combatHandDragEscapePx,
  combatHandHoverShiftPx,
  combatHandHoverStep,
  combatHandMaxFanWidthPx,
  combatHandOverflow,
} from './combatHandConfig'
import { isPhoneSizedViewport } from '../common/phoneViewport'
import { onEnter } from '../common/pressable'
import { useWindowSize } from '../common/useWindowSize'
import { combatHandStrip, HAND_STRIP_EDGE_PX, hiddenCards } from './combatHandStrip'
import { useHandScroll } from './useHandScroll'
import type { CardId } from '../../engine/types'
import type { CombatCardDragPayload } from './combatTypes'
import './CombatHands.css'

/** Transient-only tint for a hand card's drag ghost when its owner's `PlayerSummary` doesn't
 *  resolve — mirrors `CombatCardSlots.tsx`'s own `COMBAT_CARD_NEUTRAL_FALLBACK` (a separate constant,
 *  not a shared import, since that file doesn't export one and this is presentational-only, per
 *  `CombatCardDragPayload.color`'s own doc comment). */
const COMBAT_HAND_DRAG_FALLBACK_COLOR = '#3a3f4d'

/** Lifts the individually-hovered card above the whole fan — the same constant, for the same
 *  reason, as `hud/bottom/CardHand.tsx`'s: `computeHandLayout`'s z-index is the fan's natural
 *  left-to-right stacking order, so without this bump hovering the leftmost card would raise it to
 *  full visibility UNDERNEATH every card in front of it. Larger than any hand this game deals. */
const CARD_HOVER_Z_BUMP = 1000
/** How far a picked card stands out of the hand while its skirmish is chosen. */
const PICKED_RAISE_PX = 22

/** `COMBAT_HAND_CONFIG` with the live viewport's real fan budget substituted in — the `1280` baked
 *  into the exported constant is only a self-consistent default (its own doc comment says so). */
function useCombatHandConfig(viewportWidth: number): HandLayoutConfig {
  return useMemo(
    () => ({ ...COMBAT_HAND_CONFIG, maxFanWidthPx: combatHandMaxFanWidthPx(viewportWidth) }),
    [viewportWidth],
  )
}

/**
 * ONE card's inline style, for both fans and every tier — the single place this component turns
 * `computeHandLayout` (horizontal) and `bottomOverflow` (vertical) into a transform.
 *
 * ⚠ PINNED TERM ORDER — translate, then rotate, exactly as `hud/bottom/CardHand.tsx` pins it.
 */
function fanCardStyle(
  count: number,
  index: number,
  cfg: HandLayoutConfig,
  step: number,
  cardHeightPx: number,
  state: OverflowState,
  mirrored: boolean,
  shiftXPx: number,
  overflow: OverflowSpec,
  picked = false,
): { transform: string; zIndex: number } {
  const layout = computeHandLayout(count, index, cfg, step)
  const fanX = layout.translateX + shiftXPx
  const translateX = mirrored ? -fanX : fanX
  const rotateDeg = mirrored ? -layout.rotateDeg : layout.rotateDeg
  const translateYPx =
    overflowTranslateYPx(cardHeightPx, overflow, state) - (picked ? PICKED_RAISE_PX : 0)
  return {
    transform: `translate(calc(-50% + ${translateX}px), ${translateYPx}px) rotate(${rotateDeg}deg)`,
    zIndex: layout.zIndex + (state === 'cardHover' ? CARD_HOVER_Z_BUMP : 0),
  }
}

/**
 * A DISPLAY-ONLY fan of card backs — the opponent's cluster always, and the viewer's cluster for
 * a spectator (Part 2).
 */
function CombatHandBacks({
  count,
  artOverride,
  cfg,
  cardHeightPx,
  mirrored,
  modifier,
  ariaLabel,
  overflow,
}: {
  count: number
  artOverride: string
  cfg: HandLayoutConfig
  cardHeightPx: number
  mirrored: boolean
  modifier: 'opponent' | 'viewer'
  overflow: OverflowSpec
  ariaLabel: string
}) {
  const step = handRestStep(count, cfg)
  return (
    <div
      className={`hud-combat-hands__cluster hud-combat-hands__cluster--${modifier}`}
      role="group"
      aria-label={ariaLabel}
      style={{
        width: handContainerWidth(count, cfg),
        height: visiblePx(cardHeightPx, overflow, 'rest'),
      }}
    >
      {Array.from({ length: count }, (_, i) => (
        <div
          key={i}
          className="hud-combat-hands__card"
          // A display-only fan never leaves the `'rest'` tier, so it never spreads and never shifts
          // — 0, not `combatHandHoverShiftPx`, and that is a statement rather than an omission.
          style={fanCardStyle(count, i, cfg, step, cardHeightPx, 'rest', mirrored, 0, overflow)}
        >
          <CardBack width={cfg.cardWidth} artOverride={artOverride} />
        </div>
      ))}
    </div>
  )
}

/**
 * The viewer's own hand, for a participant — the interactive one, and the whole of the
 * unification. Structurally the same component `hud/bottom/CardHand.tsx` is, reading a different
 * store and a different config; every hook here is that file's, imported, never re-implemented.
 */
function CombatViewerHand({
  hand,
  cfg,
  cardHeightPx,
  startCardDrag,
  viewportWidth,
  viewportHeight,
  overflow,
  pickedId,
  onPick,
}: {
  hand: readonly CardId[]
  cfg: HandLayoutConfig
  cardHeightPx: number
  startCardDrag:
    ((id: CardId, e: ReactPointerEvent<HTMLDivElement>, onClick?: () => void) => void) | null
  viewportWidth: number
  viewportHeight: number
  overflow: OverflowSpec
  pickedId: CardId | null
  /** Picks a card with a tap; null while no card can be placed. */
  onPick: ((id: CardId) => void) | null
}) {
  const perCardHoverEnabled = useHoverCapable()
  const strip = combatHandStrip(hand.length, viewportWidth, viewportHeight)
  const { scroll, scrollBy, swipe } = useHandScroll(strip?.scrollMax ?? 0)
  // ONE piece of state, three meanings, exactly as `CardHand` encodes it: `null` = rest,
  // `'cluster'` = the pointer is somewhere in this fan's hit area, a `CardId` = it is on THAT card.
  // The two tiers can never both be active because the type cannot express it.
  const [hovered, setHovered] = useState<CardId | 'cluster' | null>(null)
  const containerRef = useRef<HTMLDivElement | null>(null)

  const {
    selectedCardId,
    toggle: clickCard,
    select: selectCard,
    // The mid-press dismissal — no `pointerdown` lands outside anything (the finger never
    // lifted), so the shared document listener cannot be what closes the peek. Still the same
    // module and still ONE listener: `clear` is a third WRITER, not a second listener —
    // `useCardSelection.ts`'s own header carries the argument.
    clear: clearCard,
  } = useCardSelection(containerRef)

  const clusterLift = useClusterLift<ReactPointerEvent<HTMLDivElement>>({
    containerRef,
    onTap: () => {
      const id = lastPressedIdRef.current
      // The first tap spreads the hand so one card can be hit; the next one picks it. A phone's
      // hand, and any long one, is spread to begin with.
      if ((hovered !== null || strip) && onPick && id !== null) {
        onPick(id)
        setHovered(null)
        return
      }
      setHovered((prev) => (prev === null ? 'cluster' : null))
    },
    onDismiss: () => setHovered(null),
  })

  /**
   * The press currently in flight on a CARD — one pointer at a time, and everything about it
   * that outlives a single event.
   * - `id` is the card the finger LANDED on; `carriedId` is the card the gesture is currently
   *   ABOUT — the scrub moves it, and it is what the drag picks up when the finger finally lifts
   *   away.
   * - `dragStarted` is the LATCH.
   */
  const lastPressedIdRef = useRef<CardId | null>(null)
  const pressedCardRef = useRef<{
    pointerId: number
    id: CardId
    carriedId: CardId
    originX: number
    originY: number
    dragStarted: boolean
  } | null>(null)
  const scrubRef = useRef<{ pointerId: number; fanCentreX: number; lastIndex: number } | null>(null)
  // The pointer type of the gesture that produced a click, so a touch TAP (which lifts the
  // cluster) cannot also select. Defaults to `'mouse'` so a synthetic/keyboard click still
  // selects.
  const lastPointerTypeRef = useRef<string>('mouse')

  /**
   * Whether a press on a card belongs to THIS fan ALONE rather than being shared with the drag
   * controller. What it still gates is the MOUSE's click-to-select: a mouse press during
   * placement is the drag's, start to finish, exactly as it always was.
   */
  const pressSelects = startCardDrag === null

  /**
   * ⭐⭐ [Live report, this round] How far up the finger must travel before this press stops being
   * an inspect gesture and becomes a drag — see {@link combatHandDragEscapePx} for the
   * derivation and for why it is a signed vertical distance rather than an angle or a bounding
   * box.
   */
  const dragEscapePx = combatHandDragEscapePx(cardHeightPx, overflow)

  /**
   * ⭐⭐ Whether this press is one a DEFERRED drag is waiting behind.
   * - `startCardDrag !== null` — this card is a drag source right now (`combatCardPlacementSide`
   *   said so).
   * - `pointerType` is `'touch'` or `'pen'` — an explicit ALLOW-list, not `!== 'mouse'`.
   */
  const deferredDragPointer = (e: ReactPointerEvent<HTMLDivElement>): boolean =>
    startCardDrag !== null && (e.pointerType === 'touch' || e.pointerType === 'pen')

  /** Starts a mouse press on a card that can be placed, and returns what to do if it was a click:
   *  show the card large and pick it. A large card closes at once, as it would cover a drag. */
  const pressPlaceable = (id: CardId) => {
    const opens = selectedCardId !== id
    clearCard()
    return () => {
      if (opens) selectCard(id)
      if (opens !== (pickedId === id)) onPick?.(id)
    }
  }

  const longPressSelect = useLongPressHover<ReactPointerEvent<HTMLDivElement>>({
    pressMs: SELECT_PRESS_MS,
    onHoverStart: (e) => {
      const pressed = pressedCardRef.current
      if (pressed === null || pressed.pointerId !== e.pointerId) return
      clickCard(pressed.id)
      // This press opened a card; the `pointerup` that ends it must not ALSO toggle the cluster.
      clusterLift.cancelTap()
      // It arms HERE, at the moment the hold fires, rather than at `pointerdown`, in both modes
      // for the same reason: the scrub's whole job is to change what the prominent display
      // shows, so it cannot exist before there is one.
      const rect = containerRef.current?.getBoundingClientRect()
      scrubRef.current = {
        pointerId: e.pointerId,
        fanCentreX: rect === undefined ? 0 : rect.left + rect.width / 2,
        lastIndex: -1,
      }
    },
    // ⚠ Deliberate no-op — this hook retracts unconditionally on pointerup, which is right for a
    // hover and wrong for a selection that must persist until it is dismissed. Do NOT "fix" the
    // hook: five other call sites depend on that unconditional retraction.
    onHoverEnd: () => {},
  })

  // The fan's horizontal geometry now RE-SPREADS whenever the pointer (or a mobile tap-lift,
  // which sets the same `hovered` state) is anywhere in the cluster — the exact shape
  // `hud/bottom/CardHand.tsx`'s own `step = hovered !== null ? hoverStep: restStep` already
  // uses: only the VERTICAL `COMBAT_HAND_OVERFLOW` term further distinguishes `clusterHover`
  // from `cardHover` below, so both hover tiers spread the SAME horizontal amount, uniformly,
  // and never jitter as the pointer moves from the cluster's hit area onto one particular card.
  const restStep = handRestStep(hand.length, cfg)
  const hoverStep = combatHandHoverStep(hand.length, viewportWidth, viewportHeight, cfg)
  const step = strip ? strip.step : hovered !== null ? hoverStep : restStep
  // ⭐⭐ …and any hover tier ALSO slides the whole fan inward by exactly half its own growth,
  // which pins its OUTER (screen-edge) edge to the resting footprint's outer edge and sends
  // every extra pixel toward the middle of the screen.
  const spreadShiftXPx = strip
    ? strip.scrollMax / 2 - scroll
    : combatHandHoverShiftPx(hand.length, viewportWidth, viewportHeight, cfg)
  const hoverShiftXPx = strip || hovered !== null ? spreadShiftXPx : 0
  const hover = useHandHover({
    containerRef,
    hand,
    cfg,
    overflow,
    step: strip?.step ?? hoverStep,
    shiftXPx: spreadShiftXPx,
    enabled: perCardHoverEnabled,
    onHover: setHovered,
  })
  const containerWidth = strip?.width ?? handContainerWidth(hand.length, cfg)
  const restVisibleHeightPx = visiblePx(cardHeightPx, overflow, 'rest')

  /**
   * ⭐⭐ Has this press left the hand upward — i.e. is it a DRAG now? [Live report, this round]
   *
   * The horizontal component is deliberately absent — a drag onto a slot up and to the left is
   * still a drag, and a slide along the band is still a scrub however far it goes.
   */
  const liftedAwayFromHand = (
    pressed: { originY: number },
    e: ReactPointerEvent<HTMLDivElement>,
  ): boolean => pressed.originY - e.clientY >= dragEscapePx

  /**
   * Every move on a card, in both modes — now ONE pipeline rather than two, which is the point.
   *
   * **The handover** runs first, and only for a deferred (touch/pen) press on a live drag
   * source.
   */
  const handleCardPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    // Unconditional in BOTH modes, and it must be: this is what cancels the hold timer when a
    // press becomes a drag. Its own per-pointer filter makes it a no-op for anything it is not
    // tracking (a mouse, a second finger).
    longPressSelect.onPointerMove(e)

    const pressed = pressedCardRef.current
    if (scrubRef.current === null && !pressed?.dragStarted && swipe.onPointerMove(e)) return
    if (pressed !== null && pressed.pointerId === e.pointerId && deferredDragPointer(e)) {
      // Latched: the drag controller owns this finger through its own `window` listeners from here
      // to release. Nothing below may run for it again.
      if (pressed.dragStarted) return
      if (liftedAwayFromHand(pressed, e)) {
        pressed.dragStarted = true
        // The inspect gestures end together, at the same instant, for the same reason: the finger
        // has left the hand. `scrubRef` first so a re-entrant render cannot see a live scrub on a
        // dragging pointer.
        scrubRef.current = null
        clearCard()
        // ⭐ The payoff: `carriedId`, not `pressed.id`. The ghost and the prominent display finally
        // name the same card, because the payload is chosen HERE — after the scrub — instead of at
        // `pointerdown`, before it.
        startCardDrag?.(pressed.carriedId, e)
        return
      }
    }

    const scrub = scrubRef.current
    if (scrub === null || scrub.pointerId !== e.pointerId) return
    // Read from the render, like `step`, for the same reason — a tap-lift moves BOTH terms at
    // once, and correcting only one would be off by a card near the ends.
    // `hud/bottom/CardHand.tsx`'s own scrub carries the identical correction.
    const index = handCardIndexAtOffsetX(
      hand.length,
      e.clientX - scrub.fanCentreX - hoverShiftXPx,
      cfg,
      step,
    )
    if (index < 0 || index === scrub.lastIndex) return
    const id = hand[index]
    if (id === undefined) return
    scrub.lastIndex = index
    // In the non-placement mode `carriedId` is simply never read — the same one line, no branch.
    if (pressed !== null && pressed.pointerId === e.pointerId) pressed.carriedId = id
    // `select`, not `toggle`: scrubbing back over the card the hold opened must keep showing it.
    selectCard(id)
  }

  const endScrub = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (scrubRef.current?.pointerId === e.pointerId) scrubRef.current = null
  }

  /**
   * Forget the tracked card press. It now has to be cleared explicitly: the press is tracked in
   * BOTH modes, so a stale entry would otherwise let a later pointer with the same id measure
   * its travel from a dead origin.
   */
  const endCardPress = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (pressedCardRef.current?.pointerId === e.pointerId) pressedCardRef.current = null
  }

  const cluster = (
    <div
      ref={containerRef}
      className={`hud-combat-hands__cluster hud-combat-hands__cluster--viewer${strip && strip.scrollMax > 0 ? ' hud-combat-hands__cluster--long' : ''}`}
      role="group"
      aria-label={`Your hand, ${hand.length} cards`}
      style={{ width: containerWidth, height: restVisibleHeightPx }}
      onPointerEnter={(e) => {
        // Mouse-gated: a touch `pointerenter` fires at the instant of CONTACT, so ungated this
        // would lift on finger-down and drop on finger-up, cancelling the tap toggle.
        if (e.pointerType === 'mouse') setHovered((prev) => prev ?? 'cluster')
      }}
      onPointerLeave={(e) => {
        if (e.pointerType === 'mouse') {
          hover.onMouseGone()
          setHovered(null)
        }
        clusterLift.onPointerLeave(e)
      }}
      onPointerDown={clusterLift.onPointerDown}
      onPointerMove={(e) => {
        hover.onMouse(e)
        clusterLift.onPointerMove(e)
      }}
      onPointerUp={clusterLift.onPointerUp}
      onPointerCancel={clusterLift.onPointerCancel}
    >
      {hand.map((id, i) => {
        // While the hand is still spreading, another card than the raised one can lie on top.
        const pressedId = (pointerType: string) =>
          pointerType === 'mouse' && hovered !== null && hovered !== 'cluster' ? hovered : id
        const isSelected = selectedCardId === id
        // `perCardHoverEnabled` is the ONLY thing between a touch device and the `'cardHover'` tier.
        const state: OverflowState =
          hovered === id && perCardHoverEnabled
            ? 'cardHover'
            : hovered !== null
              ? 'clusterHover'
              : 'rest'
        // ⭐ [Live feedback — *"the 'move card 1/4 up when hovering over it on desktop' only
        // applies in normal ui, not in combat ui"*] How far this card floats above where it
        // would sit at `'cardHover'` WITHOUT the lift, i.e. exactly the height of the gap the
        // lift opens underneath it.
        const hoverLiftPx = cardLiftPx(cardHeightPx, overflow, state)
        const liftPx =
          hoverLiftPx > 0 && pickedId === id ? hoverLiftPx + PICKED_RAISE_PX : hoverLiftPx
        const besideLifted = state === 'clusterHover' && hovered !== 'cluster'
        const cardStyle = {
          ...fanCardStyle(
            hand.length,
            i,
            cfg,
            step,
            cardHeightPx,
            state,
            false,
            hoverShiftXPx,
            overflow,
            pickedId === id,
          ),
          cursor: startCardDrag === null ? undefined : 'grab',
          // The stylesheet only decides the SHAPE of the box (`::after`, `top: 100%`, full
          // width). Set only while lifted, so a resting card carries no extended hit area at all
          // and can never sponge up a click aimed past it.
          ...(liftPx > 0 ? { '--combat-hand-card-lift': `${liftPx}px` } : {}),
          ...(besideLifted
            ? {
                '--combat-hand-card-headroom': `${raisedAboveNeighboursPx(cardHeightPx, overflow)}px`,
              }
            : {}),
        } as CSSProperties
        return (
          <div
            key={id}
            className={`hud-combat-hands__card${pickedId === id ? ' hud-combat-hands__card--picked' : ''}${isSelected ? ' hud-combat-hands__card--selected' : ''}${liftPx > 0 ? ' hud-combat-hands__card--lifted' : ''}${besideLifted ? ' hud-combat-hands__card--beside-lifted' : ''}`}
            style={cardStyle}
            onPointerLeave={(e) => {
              longPressSelect.onPointerLeave(e)
              endScrub(e)
              endCardPress(e)
            }}
            onPointerDown={(e) => {
              const id = pressedId(e.pointerType)
              lastPointerTypeRef.current = e.pointerType
              lastPressedIdRef.current = id
              // One pointer owns the press — the identical discipline `useLongPressHover` and
              // `useClusterLift` already apply, and it matters more now than it did: a second
              // finger landing mid-gesture must not reset `dragStarted` and start a SECOND drag
              // with a different card.
              const inFlight = pressedCardRef.current
              if (inFlight !== null && inFlight.pointerId !== e.pointerId) return
              // ⭐⭐ [Live report, this round] The drag is DEFERRED for a thumb and only for a
              // thumb. A mouse (and any pointer that does not name its type) still starts its
              // drag right here, on `pointerdown`, with this card's payload, byte-identically.
              if (startCardDrag !== null && !deferredDragPointer(e)) {
                startCardDrag(id, e, e.pointerType === 'mouse' ? pressPlaceable(id) : undefined)
              }
              pressedCardRef.current = {
                pointerId: e.pointerId,
                id,
                carriedId: id,
                originX: e.clientX,
                originY: e.clientY,
                dragStarted: false,
              }
              longPressSelect.onPointerDown(e)
              swipe.onPointerDown(e)
            }}
            onPointerMove={handleCardPointerMove}
            onPointerUp={(e) => {
              longPressSelect.onPointerUp(e)
              endScrub(e)
              endCardPress(e)
            }}
            onPointerCancel={(e) => {
              longPressSelect.onPointerCancel(e)
              endScrub(e)
              endCardPress(e)
            }}
            onClick={() => {
              // `onClick` fires for touch too, and on touch a tap must lift the cluster, not select.
              if (pressSelects && lastPointerTypeRef.current === 'mouse')
                clickCard(pressedId('mouse'))
            }}
            onKeyDown={onEnter(() => clickCard(id))}
          >
            {/*
             * `enlargeOnHover={false}` + `forceEnlarged` + `enlargeAnchor="prompt"`: ONE
             * enlarge path, driven by the shared selection slot, landing in the SAME fixed rect
             * every hand and in-play card in the app opens in (`promptEnlargedRect`).
             */}
            <Card
              id={id}
              width={cfg.cardWidth}
              enlargeOnHover={false}
              forceEnlarged={isSelected}
              enlargeAnchor="prompt"
            />
          </div>
        )
      })}
    </div>
  )

  if (!strip || strip.scrollMax === 0) return cluster
  const [before, after] = hiddenCards(strip, scroll)
  const page = Math.max(strip.step, strip.width - cfg.cardWidth)
  return (
    <div className="hud-combat-hands__strip" onWheel={(e) => scrollBy(e.deltaX + e.deltaY)}>
      <button
        type="button"
        className="hud-combat-hands__more"
        aria-label={`${before} more cards to the left`}
        disabled={before === 0}
        onClick={() => scrollBy(-page)}
      >
        <span aria-hidden="true">‹</span>
        {before > 0 && before}
      </button>
      {cluster}
      <button
        type="button"
        className="hud-combat-hands__more"
        aria-label={`${after} more cards to the right`}
        disabled={after === 0}
        onClick={() => scrollBy(page)}
      >
        <span aria-hidden="true">›</span>
        {after > 0 && after}
      </button>
    </div>
  )
}

export function CombatHands() {
  const hand = useCombatStore((s) => selectHand(s))
  const opponentCount = useCombatStore((s) => s.hands.opponentCount)
  const opponentId = useCombatStore((s) => playerIdForSide(s, 'opponent'))
  // Resolved through `playerIdForSide`, not a raw `s.viewer` read — for a spectator, `s.viewer`
  // is the SPECTATOR's own id, not the right side's actual owner. Identical value to `s.viewer`
  // for every participant.
  const rightOwnerId = useCombatStore((s) => playerIdForSide(s, 'viewer'))
  // Drives both "no dragging" and "render backs" below.
  const isSpectator = useCombatStore((s) => viewerBattleSide(s) === null)
  // A spectator is excluded by that same predicate. Part 1 removes the opponent cluster's gate
  // entirely: it never drags, in any mode or phase.
  const viewerCanPlaceCards = useCombatStore((s) => combatCardPlacementSide(s) === 'viewer')
  const opponentHeroArt = useGameStore((s) => s.players.find((p) => p.id === opponentId)?.heroArt)
  const opponentBackArt = cardBackArtFromHeroArt(opponentHeroArt)
  // A spectator's viewer-cluster backs use the RIGHT side's actual owner (the attacker) — never the
  // spectator's own leader art, which would be a different kind of misleading than showing nothing.
  const rightHeroArt = useGameStore((s) => s.players.find((p) => p.id === rightOwnerId)?.heroArt)
  const rightBackArt = cardBackArtFromHeroArt(rightHeroArt)
  const players = useGameStore((s) => s.players)
  const catalogCards = useGameStore((s) => s.catalog.cards)
  const { startDrag } = useCombatDrag()

  const colorOf = useMemo(() => makeFactionColorOf(players), [players])

  const { width: viewportWidth, height: viewportHeight } = useWindowSize()
  const cfg = useCombatHandConfig(viewportWidth)
  // On a phone the header says how many cards the other player holds, so the hand gets the room.
  const phone = isPhoneSizedViewport(viewportWidth, viewportHeight)
  const edge = phone ? HAND_STRIP_EDGE_PX : COMBAT_HANDS_EDGE_PADDING_PX
  // `Math.round` to match `<Card>`/`<CardBack>`'s own `Math.round(width * CARD_ASPECT)` exactly —
  // the overflow maths and the element being offset must agree to the pixel, or the card's bottom
  // edge misses the anchor line.
  const cardHeightPx = Math.round(handCardHeight(cfg))
  const overflow = combatHandOverflow(viewportWidth, viewportHeight)
  const picked = useCombatDragStore((s) => s.picked)
  const pick = useCombatDragStore((s) => s.pick)

  /** The viewer's own drag-payload builder — the opponent cluster never drags any more (Part 1). */
  function buildDragPayload(id: CardId, ownerId: string): CombatCardDragPayload {
    const art = catalogCards[id]?.art ?? null
    // The owner's race is not carried on a hand card, so the unknown-owner degrade stays this
    // surface's own fallback rather than `makeFactionColorOf`'s race one — `''` is never a real
    // player id, so an owner absent from `players` takes the fallback exactly as before.
    const color = players.some((p) => (p.id as string) === ownerId)
      ? colorOf(ownerId, 'terran')
      : COMBAT_HAND_DRAG_FALLBACK_COLOR
    return { kind: 'combatCard', cardId: id, from: { kind: 'hand' }, art, color }
  }

  // "No handler, not a disabled one": `null` whenever card placement is not currently on offer, and
  // that same `null` is what re-arms this fan's own press gestures (see the header).
  const startCardDrag =
    !isSpectator && viewerCanPlaceCards
      ? (id: CardId, e: ReactPointerEvent<HTMLDivElement>, onClick?: () => void) => {
          e.preventDefault()
          startDrag(buildDragPayload(id, rightOwnerId), e.clientX, e.clientY, onClick)
        }
      : null

  return (
    <div
      className="hud-combat-hands"
      // Symmetric again: `.hud-combat__commands` is centred (`CombatCommands.css`), not pinned
      // to the right corner any more, so both fans get the same edge inset and clearing the
      // panel is `combatHandMaxFanWidthPx`'s job (a centred reserve), not a wider right-side
      // padding's.
      style={{
        paddingLeft: edge,
        paddingRight: edge,
      }}
    >
      {phone ? (
        <span />
      ) : (
        <CombatHandBacks
          count={opponentCount}
          artOverride={opponentBackArt}
          cfg={cfg}
          cardHeightPx={cardHeightPx}
          overflow={overflow}
          mirrored
          modifier="opponent"
          ariaLabel={`Opponent hand, ${opponentCount} cards`}
        />
      )}
      {isSpectator ? (
        // Part 2: `hand` (== `hands.viewer`) is NOT the spectator's own battle hand. Backs,
        // using this array's length only as a "how many" placeholder; no id is ever surfaced,
        // and nothing here is interactive.
        <CombatHandBacks
          count={hand.length}
          artOverride={rightBackArt}
          cfg={cfg}
          cardHeightPx={cardHeightPx}
          overflow={overflow}
          mirrored={false}
          modifier="viewer"
          ariaLabel={`Your hand, ${hand.length} cards`}
        />
      ) : (
        <CombatViewerHand
          hand={hand}
          cfg={cfg}
          cardHeightPx={cardHeightPx}
          overflow={overflow}
          startCardDrag={startCardDrag}
          pickedId={picked?.kind === 'combatCard' ? picked.cardId : null}
          onPick={startCardDrag ? (id) => pick(buildDragPayload(id, rightOwnerId)) : null}
          viewportWidth={viewportWidth}
          viewportHeight={viewportHeight}
        />
      )}
    </div>
  )
}
