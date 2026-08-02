/**
 * CombatHands — band 5: both players' hands (doc 05 §4).
 *
 * Two clusters in one row: the opponent's backs on the left, the viewer's real faces on the right —
 * matching the Figma, which anchors each fan to its own bottom corner rather than centering it.
 *
 * ## Right — the viewer's hand
 *
 * Real faces through **`hud/common/Card.tsx`** — reused, not reimplemented (H4: Iteration 7's own
 * live report, *"it looks like the agents completely recreated a staging area instead of reusing
 * it"*, is why this rule is a review gate now). `<Card>` already owns art resolution, the
 * data-driven `[PLACEHOLDER]` face for an art-less card, and hover/focus enlarge — nothing here
 * re-implements any of that; each viewer card is exactly one `<Card id .../>` wrapped in a
 * positioning `<div>`.
 *
 * `enlargeAnchor="preview"` is passed explicitly (it is also `<Card>`'s own default) because it is
 * the specific answer to *"enlarging must grow upward into band 3, not off the bottom edge"*:
 * `Card.tsx`'s `ENLARGED_TOP_ANCHOR_FRACTION` already biases every `'preview'`-anchored overlay by a
 * full viewport height before clamping, which — per that file's own header comment — is "right for
 * previews that sit LOW (hand, discard, event cards)", exactly this case. The OTHER anchor,
 * `'stagingBelow'`, pins into `hud/build/buildLayout.ts`'s `mapDropBandPx` — the BUILD screen's free
 * band, a different layout entirely from combat's five bands — so it is the wrong tool here, not an
 * oversight in not using it.
 *
 * ## Left — the opponent's hand
 *
 * `<CardBack>` × `hands.opponentCount`, the opponent's own leader back
 * (`state/cardBackArt.ts#cardBackArtFromHeroArt`, resolved from the opponent's `PlayerSummary` in
 * `gameStore.players`) — never card identities, which the viewport cannot see (doc 05 §4.2). Same
 * fan geometry as the viewer's hand, MIRRORED: both `translateX` and `rotateDeg` negated, so the fan
 * opens away from the viewer's side, toward the centre of the screen, matching the Figma.
 *
 * ## The fan
 *
 * `hud/common/handLayout.ts`'s `computeHandLayout`/`handRestStep`/`handContainerWidth`, reused AS
 * FUNCTIONS, driven by this file's own `COMBAT_HAND_CONFIG` (`combatHandConfig.ts`) — no new layout
 * maths, `handLayout.ts` itself untouched. Only the REST step is used: unlike the bottom bar's
 * `CardHand.tsx`, this hand does not widen further on hover — it is sized to already be legible at
 * rest (`combatHandConfig.ts`'s own reasoning), so there is no second, wider hover geometry to
 * compute or to keep the container's fixed width in sync with (`handContainerWidth` is REST-only by
 * contract regardless).
 *
 * ## Not in band 5, deliberately (doc 05 §4.3)
 *
 * No draw pile, no discard pile, no deck count.
 *
 * ## Wave 2, K.2 — hand cards become drag sources (doc 09 §1.3's turns 4/5)
 *
 * Part one's "no drag" note above is superseded: doc 04 §1 named `payload.kind: 'combatCard'` as
 * *the* extension point on `CombatDragContext`'s controller, and turns 4/5 (`PLACE_COMBAT_CARDS`)
 * are exactly that — the acting side drags a hand card onto its own card slots. `useCombatDrag()`
 * (`combatDragApi.ts`, D.1) is **no-op-safe** until K.1 lands the controller a wave later — the same
 * "inert until the provider exists" arrangement `CombatStagingArea` shipped part one under. This
 * file builds no drag store, no pointer listeners, no ghost; it only ever calls `startDrag`.
 *
 * **Gating.** `canAct(state, side)` (F.1) is consumed, never re-derived, and is additionally
 * narrowed to `step === 'PLACE_COMBAT_CARDS'` — `canAct` alone can also be true during
 * `ESTABLISH_SKIRMISHES`/`ASSIGN_SUPPORT` (those steps have their own unit-drag gates, owned by
 * `CombatUnitSlots`/`CombatStagingArea`), and card drag is only ever offered in the two card-placing
 * turns (doc 09 §3.3's gate table). A card that is not a drag source right now gets no `onPointerDown`
 * at all, not a disabled one — the same "no handler, not a disabled one" contract every other combat
 * drag source already follows.
 *
 * ## Wave 2, K.2 — resolving the "opponent hand has no identities" gap (F.2's own flagged gap)
 *
 * `EXAMPLE_BATTLE` makes the viewer the DEFENDER, so the ATTACKER — who opens turn 4 — is the
 * OPPONENT screen side. Under `COMBAT_HOTSEAT` (doc 09 §2.4) the single local user plays the
 * opponent's turn too, and needs something to pick up. `CombatState.hands.opponent` (DEVIATION 5,
 * `combatTypes.ts`) is the prototype-only, hot-seat-only answer: real `CardId`s the opponent's drag
 * source can build a payload from, resolved through `selectOpponentHand` (`combatStore.ts`, the same
 * H3-safe plain-field-read `selectHand` already is).
 *
 * ⚠ **This does not touch the honesty rule (doc 05 §3).** The opponent cluster below is UNCHANGED:
 * still exactly `hands.opponentCount` real `<CardBack>`s, still never a `<Card>`, regardless of
 * whose turn it is or whether `hands.opponent` is populated. `selectOpponentHand`'s ids are consumed
 * ONLY inside the `onPointerDown` closure below, to build a `CombatCardDragPayload` — never to
 * decide what element gets rendered. `CombatHands.test.tsx`'s "still renders backs, never faces"
 * test is the regression guard for exactly this line.
 *
 * The drag ghost's `art`/`color` (K.3, not this file) ARE populated from the real catalog for both
 * sides' payloads, deliberately: under the hot seat, the side currently permitted to drag is by
 * construction the side the local user is CURRENTLY PLAYING (`canAct` guarantees it), so seeing that
 * seat's own card face mid-drag is that seat's own information, not a leak of the other player's — a
 * different situation from the persistent hand render above, which must stay honest regardless of
 * whose turn it is because it is visible to BOTH seats at once.
 */
import { useEffect, useMemo, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { Card } from '../common/Card'
import { CardBack } from '../common/CardBack'
import { computeHandLayout, handContainerWidth, handCardHeight, handRestStep } from '../common/handLayout'
import { useCombatStore, selectHand, selectOpponentHand } from '../../state/combatStore'
import { useGameStore } from '../../state/gameStore'
import { cardBackArtFromHeroArt } from '../../state/cardBackArt'
import { canAct, playerIdForSide } from '../../state/combatModel'
import { playerColor } from '../../state/palette'
import { useCombatDrag } from './combatDragApi'
import { COMBAT_HAND_CONFIG, combatHandMaxFanWidthPx } from './combatHandConfig'
import type { CardId } from '../../engine/types'
import type { CombatCardDragPayload } from './combatTypes'
import './CombatHands.css'

/** Transient-only tint for a hand card's drag ghost when its owner's `PlayerSummary` doesn't
 *  resolve — mirrors `CombatCardSlots.tsx`'s own `COMBAT_CARD_NEUTRAL_FALLBACK` (a separate constant,
 *  not a shared import, since that file doesn't export one and this is presentational-only, per
 *  `CombatCardDragPayload.color`'s own doc comment). */
const COMBAT_HAND_DRAG_FALLBACK_COLOR = '#3a3f4d'

/** Live viewport width, the same resize-tracked seam `CardHand.tsx`'s `useHandConfig` uses for the
 *  bottom bar's `handMaxFanWidthPx`. */
function useViewportWidth(): number {
  const [width, setWidth] = useState(() => (typeof window === 'undefined' ? 1280 : window.innerWidth))
  useEffect(() => {
    const onResize = () => setWidth(window.innerWidth)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  return width
}

export function CombatHands() {
  const hand = useCombatStore((s) => selectHand(s))
  const opponentHand = useCombatStore((s) => selectOpponentHand(s))
  const opponentCount = useCombatStore((s) => s.hands.opponentCount)
  const opponentId = useCombatStore((s) => playerIdForSide(s, 'opponent'))
  const viewerId = useCombatStore((s) => s.viewer)
  // K.2: card drag is offered ONLY in PLACE_COMBAT_CARDS, for whichever side canAct(state, side)
  // names — canAct alone is insufficient (it is also true for a unit-drag turn), so `step` is
  // checked explicitly (doc 09 §3.3's gate table).
  const viewerCanPlaceCards = useCombatStore(
    (s) => s.step === 'PLACE_COMBAT_CARDS' && canAct(s, 'viewer'),
  )
  const opponentCanPlaceCards = useCombatStore(
    (s) => s.step === 'PLACE_COMBAT_CARDS' && canAct(s, 'opponent'),
  )
  const opponentHeroArt = useGameStore((s) => s.players.find((p) => p.id === opponentId)?.heroArt)
  const opponentBackArt = cardBackArtFromHeroArt(opponentHeroArt)
  const players = useGameStore((s) => s.players)
  const catalogCards = useGameStore((s) => s.catalog.cards)
  const { startDrag } = useCombatDrag()

  const colorIndexById = useMemo(
    () => new Map(players.map((p) => [p.id as string, p.colorIndex])),
    [players],
  )

  const viewportWidth = useViewportWidth()
  const cfg = { ...COMBAT_HAND_CONFIG, maxFanWidthPx: combatHandMaxFanWidthPx(viewportWidth) }

  const cardHeightPx = Math.round(handCardHeight(cfg))
  const viewerStep = handRestStep(hand.length, cfg)
  const opponentStep = handRestStep(opponentCount, cfg)
  const viewerWidth = handContainerWidth(hand.length, cfg)
  const opponentWidth = handContainerWidth(opponentCount, cfg)

  // Shared payload builder for both sides — see this file's header for why `art` is resolved from
  // the real catalog for BOTH the viewer's and the opponent's cards (the acting side is, by
  // construction, the side currently being played) without that touching the honesty rule (the
  // RENDER below never uses this — only `onPointerDown` does).
  function buildDragPayload(id: CardId, ownerId: string): CombatCardDragPayload {
    const art = catalogCards[id]?.art ?? null
    const colorIndex = colorIndexById.get(ownerId)
    const color = colorIndex !== undefined ? playerColor(colorIndex) : COMBAT_HAND_DRAG_FALLBACK_COLOR
    return { kind: 'combatCard', cardId: id, from: { kind: 'hand' }, art, color }
  }

  return (
    <div className="hud-combat-hands">
      <div
        className="hud-combat-hands__cluster hud-combat-hands__cluster--opponent"
        role="group"
        aria-label={`Opponent hand, ${opponentCount} cards`}
        style={{ width: opponentWidth, height: cardHeightPx }}
      >
        {Array.from({ length: opponentCount }, (_, i) => {
          const layout = computeHandLayout(opponentCount, i, cfg, opponentStep)
          // DEVIATION 5 (combatTypes.ts's `hands` field): the opponent's real id at this fan
          // position, known ONLY because the hot seat plays this seat too. Used solely to build a
          // drag payload below — the rendered element two lines down is a `<CardBack>` regardless.
          const opponentCardId = opponentHand[i]
          const draggable = opponentCanPlaceCards && opponentCardId !== undefined
          const onPointerDown = draggable
            ? (e: ReactPointerEvent<HTMLDivElement>) => {
                e.preventDefault()
                startDrag(buildDragPayload(opponentCardId, opponentId), e.clientX, e.clientY)
              }
            : undefined
          return (
            <div
              key={i}
              className="hud-combat-hands__card"
              style={{
                // MIRRORED (doc 05 §4.2): negate both translateX and rotateDeg so the opponent's
                // fan opens toward the centre of the screen instead of toward the left edge.
                transform: `translate(calc(-50% + ${-layout.translateX}px), -50%) rotate(${-layout.rotateDeg}deg)`,
                zIndex: layout.zIndex,
                cursor: draggable ? 'grab' : undefined,
              }}
              onPointerDown={onPointerDown}
            >
              {/* Always a card BACK — never the resolved `opponentCardId`'s face. The honesty rule
                  (doc 05 §3) holds regardless of whether this card is draggable right now. */}
              <CardBack width={cfg.cardWidth} artOverride={opponentBackArt} />
            </div>
          )
        })}
      </div>
      <div
        className="hud-combat-hands__cluster hud-combat-hands__cluster--viewer"
        role="group"
        aria-label={`Your hand, ${hand.length} cards`}
        style={{ width: viewerWidth, height: cardHeightPx }}
      >
        {hand.map((id, i) => {
          const layout = computeHandLayout(hand.length, i, cfg, viewerStep)
          const onPointerDown = viewerCanPlaceCards
            ? (e: ReactPointerEvent<HTMLDivElement>) => {
                e.preventDefault()
                startDrag(buildDragPayload(id, viewerId), e.clientX, e.clientY)
              }
            : undefined
          return (
            <div
              key={id}
              className="hud-combat-hands__card"
              style={{
                transform: `translate(calc(-50% + ${layout.translateX}px), -50%) rotate(${layout.rotateDeg}deg)`,
                zIndex: layout.zIndex,
                cursor: viewerCanPlaceCards ? 'grab' : undefined,
              }}
              onPointerDown={onPointerDown}
            >
              <Card id={id} width={cfg.cardWidth} enlargeAnchor="preview" />
            </div>
          )
        })}
      </div>
    </div>
  )
}
