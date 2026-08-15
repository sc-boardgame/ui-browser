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
 * contract regardless). It DOES rise a little further on hover, though (live feedback, this task):
 * each `.hud-combat-hands__card`'s own vertical `translateY` reads `--combat-hand-hover-lift`
 * (`CombatHands.css`), which a `@media (hover: hover)`-gated `:hover` rule bumps from 0 to
 * `-COMBAT_HAND_HOVER_LIFT_PX` — see that constant's own doc comment (`combatHandConfig.ts`) for why
 * this is a NEW, separate mechanism from both the horizontal fan above and `Card.tsx`'s own delayed
 * portal-enlarge, not a widening of either.
 *
 * ## Not in band 5, deliberately (doc 05 §4.3)
 *
 * No draw pile, no discard pile, no deck count.
 *
 * ## Wave 2, K.2 — hand cards become drag sources (doc 09 §1.3's turns 4/5) — PART 1 CORRECTION below
 *
 * Part one's "no drag" note above is superseded: doc 04 §1 named `payload.kind: 'combatCard'` as
 * *the* extension point on `CombatDragContext`'s controller, and turns 4/5 (`PLACE_COMBAT_CARDS`)
 * are exactly that — the acting side drags a hand card onto its own card slots. `useCombatDrag()`
 * (`combatDragApi.ts`, D.1) is **no-op-safe** until K.1 lands the controller a wave later — the same
 * "inert until the provider exists" arrangement `CombatStagingArea` shipped part one under. This
 * file builds no drag store, no pointer listeners, no ghost; it only ever calls `startDrag`.
 *
 * **Gating.** `combatDrop.ts`'s `combatCardPlacementSide(state)` (F.4, owned by this same milestone)
 * is consulted, never re-derived — it answers `'viewer'` (drag offered), `'opponent'` (never reached
 * here, see Part 1 below) or `null` (not offered). A card that is not a drag source right now gets no
 * `onPointerDown` at all, not a disabled one — the same "no handler, not a disabled one" contract
 * every other combat drag source already follows.
 *
 * > ### CORRECTION (iteration 8, the RESOLVE_SKIRMISHES card-placement stall)
 * >
 * > Originally this gate was `canAct(state, side)` (F.1) narrowed inline to `step ===
 * > 'PLACE_COMBAT_CARDS'` — `canAct` alone can also be true during `ESTABLISH_SKIRMISHES`/
 * > `ASSIGN_SUPPORT` (those steps have their own unit-drag gates, owned by `CombatUnitSlots`/
 * > `CombatStagingArea`), so the step check was doing real work. That inline gate turned out to be
 * > too narrow: `PlaceStandardCard`/`PlaceReinforcementCard` are ALSO legal during `RESOLVE_SKIRMISHES`
 * > for a Cancel-replacement (`BattleDecider.currentCardPlacementContext`,
 * > `BattleDecider.java:2680-2690`), and the old inline check had no way to admit that second context
 * > — a player whose card got Cancelled mid-resolution could never pick up a replacement, silently
 * > (no console banner either — the command is viewport-driven in the stall allowlist). Replaced by
 * > `combatCardPlacementSide`, `combatDrop.ts`'s own shared answer to "is card placement open right
 * > now, and for which screen side" — see that function's doc comment for the full two-context
 * > argument and the mock-mode decision (mock never reaches the new branch: `state.pending` is never
 * > set outside live projection, so mock behaviour is unchanged, byte-for-byte).
 *
 * > ## ⭐⭐ CORRECTION (Part 1 — maintainer requirement, cross-cutting): the opponent hand never
 * > drags, in any mode or phase — `hands.opponent`/`selectOpponentHand` are DELETED
 * >
 * > The maintainer: *"At the moment it is possible to drag and drop cards from the left player's
 * > hand — this does not make any sense as the current player is always on the right side —
 * > therefore we only need to be able to drag and drop cards from the right hand."* K.2's whole
 * > "resolving the opponent hand has no identities gap" section below (kept for history — it explains
 * > WHY `hands.opponent` existed, which the delete-list entry alone would not) describes a **hot-seat**
 * > affordance: one local user playing both sides needed the opponent-turn seat to have real ids to
 * > drag, because there was no other way for that turn to happen at all. The maintainer's ruling
 * > removes the premise — the current player is always on the right, full stop, so there is no
 * > "opponent's turn to drag from THIS client" to support. `hands.opponent`, `selectOpponentHand`
 * > (`combatStore.ts`), and this file's entire opponent-drag branch (the `opponentCanPlaceCards`
 * > gate, the `opponentHand`/`draggable`/`onPointerDown` machinery on the left cluster) are deleted
 * > outright — not disabled, not gated off, gone. The opponent (left) cluster below now has **no
 * > `onPointerDown` at all, in any mode or phase** — the same "no handler, not a disabled one"
 * > contract every other combat drag source already follows, just permanently applied here instead
 * > of conditionally.
 * >
 * > This was already on iteration 9's X.1 part-two delete list (doc 02 §4.1 item 7) for a different
 * > reason — *"a real server never sends the opponent's hand"* — so this task only moves that one
 * > item's timing up; `COMBAT_HOTSEAT`/`COMBAT_STEP6_FIRST_PLACER`/`pendingDecision`/
 * > `mustPlayCardsFirstFaceUp` remain X.1's alone (see `state/combatTypes.ts`'s own CORRECTION).
 *
 * ## Wave 2, K.2 — resolving the "opponent hand has no identities" gap (F.2's own flagged gap) — HISTORICAL, see the CORRECTION above
 *
 * `EXAMPLE_BATTLE` makes the viewer the DEFENDER, so the ATTACKER — who opens turn 4 — is the
 * OPPONENT screen side. Under `COMBAT_HOTSEAT` (doc 09 §2.4) the single local user plays the
 * opponent's turn too, and needs something to pick up. `CombatState.hands.opponent` (DEVIATION 5,
 * `combatTypes.ts`) was the prototype-only, hot-seat-only answer: real `CardId`s the opponent's drag
 * source could build a payload from, resolved through `selectOpponentHand` (`combatStore.ts`, the same
 * H3-safe plain-field-read `selectHand` already is). **This entire mechanism is deleted by the
 * CORRECTION above** — kept described here, in the past tense, only so a future reader understands
 * why `hands.opponent` ever existed at all, since the plain delete-list entry doesn't say.
 *
 * ⚠ **This does not touch the honesty rule (doc 05 §3).** The opponent cluster below is UNCHANGED
 * by either K.2 or its Part-1 reversal: still exactly `hands.opponentCount` real `<CardBack>`s, still
 * never a `<Card>`, regardless of whose turn it is. `CombatHands.test.tsx`'s "still renders backs,
 * never faces" test is the regression guard for exactly this line.
 *
 * ## ⭐⭐ Part 2 — spectators (maintainer requirement)
 *
 * *"The combat UI should also be accessible by players that are not actually participating in the
 * battle. They … should not be able to interact with anything and should only see the backside of
 * cards."* A spectator is a viewer who is neither attacker nor defender —
 * `viewerBattleSide(state) === null` (`state/combatModel.ts`). Two things follow for this file:
 *
 * 1. **No dragging.** The viewer (right) cluster's drag gate now additionally requires
 *    `viewerBattleSide(state) !== null` — a spectator can never start a card drag, in any step, even
 *    though the screen's 'viewer' side is still nominally "acting" by `actingSide`'s ATTACKER-default
 *    spectator fallback (`state/combatModel.ts`'s own header explains why that fallback exists — it
 *    is a RENDER/geometry convention, not a permission grant, and this file is what stops it being
 *    read as one).
 * 2. **The viewer cluster renders backs, not faces.** A spectator holds no hand IN THIS BATTLE.
 *    `hands.viewer` is nonetheless whatever `live/projection/projectBattle.ts` puts there for
 *    `wire.player` — which, measured directly (`projectBattle.ts`'s own `hands.viewer` line), is
 *    `Player.hand` for the LOCAL PLAYER's own entry, i.e. the spectator's own real hand from
 *    elsewhere in the game, not a battle-relevant quantity at all: `projectBattle` has no
 *    battle-scoped concept of "the attacker's hand size" to hand a spectator (only
 *    `hands.opponentCount`, keyed off `playerOn('opponent')`, is ever populated from `handSizes`,
 *    and a spectator's screen-'opponent' side is the DEFENDER, not the attacker whose hand the right
 *    cluster is meant to represent). Rendering `hands.viewer`'s ids as real `<Card>` faces for a
 *    spectator would therefore show them SOMEONE ELSE'S unrelated hand's card identities, dressed up
 *    as "the battle's right-hand player's hand" — a worse lie than showing nothing. Honestly, this
 *    file cannot currently show the CORRECT count either (that data isn't projected), so it renders
 *    `hands.viewer.length` `<CardBack>`s — using the one number that IS available purely as a "how
 *    many" placeholder, never surfacing an id — rather than fabricate a count of 0 that would itself
 *    assert "the attacker has no cards," which nobody here actually knows. Fixing `projectBattle` to
 *    carry a real battle-scoped right-side hand count for a spectator is a `live/**` change outside
 *    this file's ownership; flagged, not silently worked around.
 */
import { useEffect, useMemo, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { Card } from '../common/Card'
import { CardBack } from '../common/CardBack'
import { computeHandLayout, handContainerWidth, handCardHeight, handRestStep } from '../common/handLayout'
import { useCombatStore, selectHand } from '../../state/combatStore'
import { useGameStore } from '../../state/gameStore'
import { cardBackArtFromHeroArt } from '../../state/cardBackArt'
import { playerIdForSide, viewerBattleSide } from '../../state/combatModel'
import { makeFactionColorOf } from '../../state/factions'
import { useCombatDrag } from './combatDragApi'
import { combatCardPlacementSide } from './combatDrop'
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
  const opponentCount = useCombatStore((s) => s.hands.opponentCount)
  const opponentId = useCombatStore((s) => playerIdForSide(s, 'opponent'))
  // Resolved through `playerIdForSide`, not a raw `s.viewer` read — for a spectator, `s.viewer` is
  // the SPECTATOR's own id, not the right side's actual owner (the attacker, by README D3's
  // spectator convention). Identical value to `s.viewer` for every participant. See this file's
  // header, Part 2.
  const rightOwnerId = useCombatStore((s) => playerIdForSide(s, 'viewer'))
  // Part 2 (maintainer requirement): `viewerBattleSide(s) === null` iff the local player is a
  // spectator — neither attacker nor defender. Drives both "no dragging" and "render backs" below.
  const isSpectator = useCombatStore((s) => viewerBattleSide(s) === null)
  // K.2: card drag is offered for the viewer whenever `combatDrop.ts`'s `combatCardPlacementSide`
  // says the viewer may place a card right now — `PLACE_COMBAT_CARDS` (canAct('viewer')) OR a
  // RESOLVE_SKIRMISHES Cancel-replacement pending for the viewer's own battle side (doc 09 §3.3's
  // gate table, amended by the CORRECTION `combatDrop.ts`'s header records for the silent stall this
  // closes). A spectator is excluded by that same predicate (`viewerBattleSide(state) === null` ⇒
  // `null`) — `actingSide`'s screen-convention ATTACKER default for a spectator is a RENDER
  // convention, never a permission grant, and this is still the one place that stops it being read as
  // one. Part 1 (maintainer requirement) also removes the opponent cluster's gate entirely: it never
  // drags, in any mode or phase — see this file's header.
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

  // [maintainer] FACTION colour, not seat colour — the drag ghost of a played combat card must
  // match the unit colours beside it, and `colorIndex` is turn-order position. See
  // `makeFactionColorOf`'s own note.
  const colorOf = useMemo(() => makeFactionColorOf(players), [players])

  const viewportWidth = useViewportWidth()
  const cfg = { ...COMBAT_HAND_CONFIG, maxFanWidthPx: combatHandMaxFanWidthPx(viewportWidth) }

  const cardHeightPx = Math.round(handCardHeight(cfg))
  const viewerStep = handRestStep(hand.length, cfg)
  const opponentStep = handRestStep(opponentCount, cfg)
  const viewerWidth = handContainerWidth(hand.length, cfg)
  const opponentWidth = handContainerWidth(opponentCount, cfg)

  // The viewer's own drag-payload builder — the opponent cluster never drags any more (Part 1), so
  // this is no longer shared between two call sites.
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
          return (
            <div
              key={i}
              className="hud-combat-hands__card"
              style={{
                // MIRRORED (doc 05 §4.2): negate both translateX and rotateDeg so the opponent's
                // fan opens toward the centre of the screen instead of toward the left edge.
                // The vertical term reads `--combat-hand-hover-lift` (CombatHands.css) instead of a
                // flat `-50%` — see that file's own comment for why the lift can't be a plain
                // `:hover` transform override on top of this inline style.
                transform: `translate(calc(-50% + ${-layout.translateX}px), calc(-50% + var(--combat-hand-hover-lift, 0px))) rotate(${-layout.rotateDeg}deg)`,
                zIndex: layout.zIndex,
              }}
              // No `onPointerDown` here at all — the opponent (left) hand is never a drag source, in
              // any mode or phase (Part 1, maintainer requirement). "No handler, not a disabled one."
            >
              {/* Always a card BACK. The honesty rule (doc 05 §3) and "the left hand never drags"
                  (Part 1) both hold unconditionally here. */}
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
          const style = {
            // The vertical term reads `--combat-hand-hover-lift` (CombatHands.css) instead of a
            // flat `-50%` — see that file's own comment for why the lift can't be a plain `:hover`
            // transform override on top of this inline style.
            transform: `translate(calc(-50% + ${layout.translateX}px), calc(-50% + var(--combat-hand-hover-lift, 0px))) rotate(${layout.rotateDeg}deg)`,
            zIndex: layout.zIndex,
            cursor: viewerCanPlaceCards ? 'grab' : undefined,
          }
          if (isSpectator) {
            // Part 2: `hand` (== `hands.viewer`) is NOT the spectator's own battle hand — see this
            // file's header for what `projectBattle` actually puts there and why. Render a back,
            // using this array's length only as a "how many" placeholder; never surface `id`.
            return (
              <div key={i} className="hud-combat-hands__card" style={style}>
                <CardBack width={cfg.cardWidth} artOverride={rightBackArt} />
              </div>
            )
          }
          const onPointerDown = viewerCanPlaceCards
            ? (e: ReactPointerEvent<HTMLDivElement>) => {
                e.preventDefault()
                startDrag(buildDragPayload(id, rightOwnerId), e.clientX, e.clientY)
              }
            : undefined
          return (
            <div key={id} className="hud-combat-hands__card" style={style} onPointerDown={onPointerDown}>
              <Card id={id} width={cfg.cardWidth} enlargeAnchor="preview" />
            </div>
          )
        })}
      </div>
    </div>
  )
}
