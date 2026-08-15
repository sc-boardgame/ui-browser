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
 * `hud/common/handLayout.ts`'s `computeHandLayout`/`handRestStep`/`handHoverStep`/`handContainerWidth`,
 * reused AS FUNCTIONS, driven by this file's own `COMBAT_HAND_CONFIG` (`combatHandConfig.ts`) — no
 * new layout maths, `handLayout.ts` itself untouched.
 *
 * > **CORRECTION (live feedback, this task — *"when hovering (clicking on mobile) the cards don't
 * > fan out they just move up a little - they need to fan out as much as possible"*): the fan DOES
 * > now re-spread on hover.** The paragraph that used to be here said the opposite, and was correct
 * > when written — at the old `cardWidth: 120, restOverlap: 0.6` and the commands panel's old
 * > corner position, there really was no free margin for a wider fan to grow into. Both premises
 * > have since changed (`combatHandConfig.ts`'s own CORRECTION on `hoverOverlap` has the full
 * > argument), so there now is real, boundable room. The viewer's hand still ONLY calls
 * > `handHoverStep` — never re-implements it — but never uses its raw, un-budget-capped answer
 * > either: `combatHandConfig.ts`'s `combatHandHoverStep` clamps it to whatever room is provably
 * > safe against the two obstacles a combat fan (unlike the bottom bar's) actually has — the screen
 * > edge and the commands panel's centred reserve. `handContainerWidth` (the cluster's own BOX size)
 * > stays REST-only, unchanged, by the same contract it always had — the hover fan overflows that
 * > fixed box via `overflow: visible`, it does not grow it.
 *
 * > **⭐⭐ CORRECTION (live feedback, follow-up round — *"still no fan out. It seems like the combat
 * > hand is blocked in width. It can get much closer to the middle so fan out to the left should be
 * > possible much more"*): the fan now expands INWARD with its outer edge pinned.** The clamp the
 * > paragraph above describes was real but the wrong SHAPE: it assumed the fan still grew
 * > symmetrically about the cluster box's own centre, so it took `min(roomTowardScreenEdge,
 * > roomTowardReserve)`, and `roomTowardScreenEdge` — the 24px `COMBAT_HANDS_EDGE_PADDING_PX` — was
 * > the smaller term nearly everywhere. All the room toward the middle was measured and discarded.
 * > `combatHandHoverShiftPx` (`combatHandConfig.ts`) is the fix, and it is `hud/bottom/CardHand.tsx`'s
 * > own `handHoverShiftPx` idiom rather than a second invention: one signed X offset added to every
 * > card while the fan is hovered, pinning the fan's OUTER (screen-edge) edge to the resting
 * > footprint's outer edge and sending the entire expansion toward the centre. The screen edge
 * > therefore stops being a constraint at all and the commands panel's centred reserve is the only
 * > bound left. Nothing in CSS was clipping the fan — `.hud-combat-hands`,
 * > `.hud-combat-hands__cluster` and `.hud-combat-hands__card` are all `overflow: visible` and the
 * > clusters are `flex-shrink: 0`; the symmetric clamp was the whole story.
 *
 * The vertical tier: each card's `translateY` is `overflowTranslateYPx` of one of
 * `bottomOverflow.ts`'s three `COMBAT_HAND_OVERFLOW` states, computed in React state
 * (`rest`/`clusterHover`/`cardHover`), the same primitive the horizontal spread shares the
 * `hovered !== null` gate with. ⭐ [Live feedback, *"the 'move card 1/4 up when hovering over it on
 * desktop' only applies in normal ui, not in combat ui"*] the `'cardHover'` tier now also carries
 * `COMBAT_HAND_OVERFLOW.cardHoverLift` — a quarter card height (41px at the shipped 105×162 combat
 * card) ABOVE the anchor line, the same ratio `HAND_OVERFLOW` uses for the bottom hand, and the
 * reason `translateY` is `overflowTranslateYPx` rather than `hiddenPx` now. The gap it opens under
 * the card stays hoverable via `.hud-combat-hands__card--lifted::after` (`CombatHands.css`), the
 * same transparent-band mechanism `CardHand.css` uses; desktop only, by the tier's own
 * `useHoverCapable()` + `pointerType === 'mouse'` gate (hazard H6), so mobile's tap-lift,
 * hold-to-open and scrub are untouched.
 *

 * ## ⭐⭐ THE UNIFICATION (iteration 14) — this hand is now the bottom-HUD hand's system, not a
 * ## parallel one
 *
 * The maintainer: *"Hook up the new combat card hand to the combat ui as well. They should use the
 * same hand system."* Everything the sections above describe about the FAN was already shared
 * (`computeHandLayout` driven by `COMBAT_HAND_CONFIG`); everything AROUND it was not, and had been
 * re-solved here from scratch — its own hover lift, its own width cap, its own enlarge anchor, and
 * no touch story at all. This component now composes the same five `hud/common/**` modules
 * `hud/bottom/CardHand.tsx` does. What it adopted, and — just as deliberately — what it did not:
 *
 * | Mechanism | Here | Why |
 * |---|---|---|
 * | `bottomOverflow.ts` (`COMBAT_HAND_OVERFLOW`) | ✅ both fans | A fourth SETTING of one mechanism. Each card is anchored `bottom: 0` on the cluster's own line and pushed DOWN by `hiddenPx` — the contract, honoured exactly (the cluster has no bottom padding, so that line IS the viewport's bottom edge). |
 * | Three tiers, `useHoverCapable`-gated card tier | ✅ viewer only | The opponent's fan is card BACKS. |
 * | `useCardSelection` (one slot, ONE document listener) | ✅ viewer only, participants only | H4: extended, never duplicated. |
 * | `enlargeAnchor="prompt"` (fixed prominent display) | ✅ viewer only | The ask's *"this prominent display position should be fixed"*, and combat had the sliding `'preview'` anchor. |
 * | `useClusterLift` (tap to lift) | ✅ viewer only | |
 * | Hold-to-open | ✅ viewer only, **including while the card is a drag source** | [Live report, this task] See the CORRECTION under "one press, one meaning" below — travel is the handover. |
 * | Swipe-to-scrub | ✅ viewer only, and **not while the card is a drag source** | Same CORRECTION: a scrub would change which card is shown while the drag's payload cannot follow. |
 * | `handHoverStep` (the fan re-spreads on hover) | ✅ viewer only, CAPPED | [This task, live feedback] Was ❌ — `combatHandConfig.ts`'s old `hoverOverlap` comment had the argument, and it was true at the old `cardWidth`/`restOverlap`/panel position. Both premises changed (see that file's own CORRECTION), so there is now real room; `combatHandHoverStep` clamps `handHoverStep`'s raw answer to it rather than using it unbounded (bottom-HUD-style), because a combat fan — unlike the bottom bar's — has a hard obstacle (the commands reserve) in the middle. |
 * | `bottomCardSizes.ts` / `--ui-scale` | ❌ | `combatHandConfig.ts`'s header, "`--ui-scale`: still deliberately NOT applied". |
 *
 * ### The opponent's fan is display-only, and that is the point
 *
 * It gets the shared overflow primitive at the same `rest` tier — so both fans sit on one baseline
 * — and nothing else: no hover tiers, no tap-lift, no selection, no hold, no scrub, no
 * `pointer-events` affordance of any kind. Every one of those exists to reveal or choose a CARD,
 * and there is no card there to reveal: `hands.opponent` was deleted outright (see Part 1 above),
 * the cluster renders `hands.opponentCount` `<CardBack>`s, and lifting a back on hover would
 * advertise an affordance that does not and must not exist. A spectator's viewer-side cluster is
 * backs for the same reason (Part 2) and gets exactly the same treatment.
 *
 * ### One press, one meaning (the drag interaction, which is out of scope and stays working)
 *
 * ⚠⚠ **SUPERSEDED for the HOLD by the CORRECTION immediately below — kept because its premise is
 * still the thing the correction has to answer.** A viewer hand card is ALSO combat drag system
 * 3.8's one DOM drag source: while `combatCardPlacementSide(state) === 'viewer'` its `pointerdown`
 * calls `startDrag` and the gesture belongs to the drag from that instant. So the two press-driven
 * inspect gestures — hold-to-open and the scrub — were armed only when the card is NOT currently a
 * drag source, and the same rule was applied to the click-to-select so a mouse and a finger never
 * disagree about what a press on this card means. Nothing is lost: card placement is legal in two
 * narrow situations (`PLACE_COMBAT_CARDS`, and a `RESOLVE_SKIRMISHES` Cancel-replacement), the hover
 * tiers still work throughout both, and outside them every gesture is available. The alternative —
 * arming both — is a press that shows a drag ghost AND, 400ms later, a prominent card, with a scrub
 * gesture pointed in the same direction as the drag; that is not a richer surface, it is two
 * gestures fighting over one finger.
 *
 * ### ⭐⭐ CORRECTION (live mobile report, this task): the hold IS armed during placement — one press,
 * ### TWO PHASES, with travel as the handover
 *
 * > *"On mobile the 'hold' to open prominent preview does not work. Probably collides with the drag
 * > drop feature for placing cards. Make sure that they are compatible. For this make the prominent
 * > display disappear once we drag the card away from the hand. This only applies to the moment
 * > where we need to place cards."*
 *
 * The diagnosis is exact and the section above is the collision: disarming the hold while the card
 * is a drag source is precisely why nothing happens when a player holds a card during
 * `PLACE_COMBAT_CARDS`. What the report also supplies is the rule the old paragraph could not find —
 * the two gestures are not simultaneous, they are **sequential**, and TRAVEL is the boundary between
 * them. A finger that is still is inspecting; a finger that is moving is dragging. One press,
 * exactly one meaning at any instant, and a single well-defined moment where the meaning changes.
 *
 * **The drag is not deferred, delayed or re-started — it still begins on the same `pointerdown`,
 * with the same payload, before anything else in the handler runs.** That is the load-bearing choice
 * here, and it is what makes this safe: `startDrag` (`CombatDragContext.tsx`) attaches its own
 * `window` `pointermove`/`pointerup`/`pointercancel` listeners and owns the gesture from that instant
 * onward, so nothing this file does afterwards can change what the drag sees, when it sees it, or
 * where it resolves. The `combatDragStore`/`combatDrop`/`CombatDragContext`/`combatDragPointer`/
 * `CombatDragGhost` suites pass byte-unmodified because the drag's own inputs are byte-unmodified.
 *
 * (The alternative — hold the `startDrag` call back until the finger travels, so the long press
 * "consumes" the gesture first — *is* technically possible: `startDrag` takes plain coordinates, not
 * an event, and could be called from the first `pointermove`. It was rejected because it would make
 * every non-holding drag start five pixels late, which is a regression in the one behaviour the
 * report did not ask to change.)
 *
 * So during placement a card press now runs:
 *
 * | Moment | What happens |
 * |---|---|
 * | `pointerdown` | `startCardDrag` → `startDrag` (unchanged), **and** the `SELECT_PRESS_MS` timer is armed |
 * | move past `CLICK_TRAVEL_THRESHOLD_PX` *before* the timer fires | `useLongPressHover` cancels the timer, permanently, exactly as it always did — a swipe opens nothing |
 * | timer fires (finger still within the threshold) | the prominent display opens on the card the drag is carrying; the release is marked "not a tap" (`clusterLift.cancelTap`) |
 * | move past `CLICK_TRAVEL_THRESHOLD_PX` *after* it fired | the prominent display closes (`useCardSelection.clear`) and the drag — already in flight — carries on: ghost, highlights, drop |
 * | `pointerup` without travel | the display stays open (it is the ordinary hold-to-open outcome, dismissed the ordinary way); the drag resolves as a miss, which for a hand-origin card is `{ kind: 'none' }` — literally nothing (`combatDrop.ts`'s `resolveCombatRelease`) |
 *
 * **Why `CLICK_TRAVEL_THRESHOLD_PX` is "dragged away from the hand".** It is this repo's ONE
 * click-vs-drag boundary — the same constant `useLongPressHover` cancels its timer on and
 * `useClusterLift` marks a press "not a tap" on — so "the hold is still viable", "the tap is still
 * viable" and "the peek is still up" all stop being true at the same pixel, and there is no window in
 * which two of them disagree. The geometric alternative ("the finger left the cluster's bounding
 * box") is a *second* threshold, it depends on layout this component would have to measure every
 * move, and the box is not even a stable target — a tap-lifted fan is wider than a resting one. It
 * would also keep a full-size prominent card on screen over the first half of the drag, covering the
 * drop targets the player is aiming at, which is the concrete harm the superseded paragraph above was
 * actually right about.
 *
 * **The scrub is NOT armed during placement — the one gesture that really is incompatible.** A scrub
 * changes which card the prominent display shows; the drag's payload was fixed to ONE `cardId` at
 * `pointerdown` and cannot follow it (`startDrag` has already been called and the controller owns
 * the gesture). Arming both would put a prominent display of card 4 over a ghost carrying card 0 —
 * the UI actively lying about what the finger is holding — and it would race the dismissal rule on
 * the same horizontal movement. So during placement the prominent display is a **peek at the card
 * the drag picked up**, and the first real movement ends it. Outside placement the scrub is
 * untouched, and it is available in every step where a card is not currently a drag source.
 *
 * **Mouse is byte-identical, in both modes.** `useLongPressHover` is a complete no-op for
 * `pointerType === 'mouse'` (its own header, hazard H8), so a held mouse button still opens nothing;
 * `onClick`'s `pressSelects` gate is unchanged, so a mouse click during placement still starts a drag
 * and selects nothing; and the travel-dismissal is `pointerType`-gated away from the mouse (H6 — a
 * pointer-type gate, never a viewport width) because there is no mouse gesture on this surface that
 * can open a peek to dismiss.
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
import { useEffect, useMemo, useRef, useState } from 'react'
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
  COMBAT_HAND_OVERFLOW,
  cardLiftPx,
  overflowTranslateYPx,
  visiblePx,
} from '../common/bottomOverflow'
import type { OverflowState } from '../common/bottomOverflow'
import { useCardSelection } from '../common/useCardSelection'
import { useClusterLift } from '../common/useClusterLift'
import { useHoverCapable } from '../common/useHoverCapable'
import { SELECT_PRESS_MS, useLongPressHover } from '../common/useLongPressHover'
// [Live report, this task] The repo's ONE click-vs-drag boundary — already the threshold
// `useLongPressHover` cancels its timer on and `useClusterLift` marks a press "not a tap" on. It is
// reused, not re-tuned, as the definition of "dragged away from the hand"; see this file's header.
import { CLICK_TRAVEL_THRESHOLD_PX } from '../../scene/sceneConstants'
import { useCombatStore, selectHand } from '../../state/combatStore'
import { useGameStore } from '../../state/gameStore'
import { cardBackArtFromHeroArt } from '../../state/cardBackArt'
import { playerIdForSide, viewerBattleSide } from '../../state/combatModel'
import { makeFactionColorOf } from '../../state/factions'
import { useCombatDrag } from './combatDragApi'
import { combatCardPlacementSide } from './combatDrop'
import {
  COMBAT_HAND_CONFIG,
  COMBAT_HANDS_EDGE_PADDING_PX,
  combatHandHoverShiftPx,
  combatHandHoverStep,
  combatHandMaxFanWidthPx,
} from './combatHandConfig'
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

/** Live viewport size, the same resize-tracked seam `hud/bottom/CardHand.tsx`'s/`BottomHud.tsx`'s own
 *  `useViewportSize` use — a private per-file copy of the same shape, not a shared import (neither of
 *  those files exports one). [This task] Widened from width-only to width+height: the combat hand's
 *  new hover cap ({@link combatHandHoverStep}) has to tell a PHONE-sized viewport from a merely
 *  narrow desktop one (hazard H6), and `phoneViewport.ts`'s `isPhoneSizedViewport` — the one licensed
 *  gate — reads BOTH axes (a landscape phone like 852×393 matches on height alone, hazard H9's own
 *  worked example). The rest budget (`combatHandMaxFanWidthPx`) still only ever reads width; height
 *  is new, and used by nothing else in this file. */
function useViewportSize(): { width: number; height: number } {
  const [size, setSize] = useState(() => ({
    width: typeof window === 'undefined' ? 1280 : window.innerWidth,
    height: typeof window === 'undefined' ? 720 : window.innerHeight,
  }))
  useEffect(() => {
    const onResize = () => setSize({ width: window.innerWidth, height: window.innerHeight })
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  return size
}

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
 * Reversing them rotates the fan's spread instead of spreading the fan's rotation, which looks
 * nearly identical until the fan gets wide.
 *
 * `translateY` is `overflowTranslateYPx`, i.e. literally "how much of this card is hidden right
 * now" MINUS how far the `'cardHover'` tier lifts it clear: the card is anchored `bottom: 0` on the
 * cluster's own bottom line (`CombatHands.css`), so `translateY(0)` is "fully visible, flush with
 * that line", positive is hidden below it and NEGATIVE is floating above it. That bottom anchor is
 * `bottomOverflow.ts`'s stated precondition, and it is why this file no longer centres the card with
 * `top: 50%` / `-50%` the way it used to. (It was `hiddenPx` until [live feedback, *"the 'move card
 * 1/4 up when hovering over it on desktop' only applies in normal ui, not in combat ui"*] gave
 * `COMBAT_HAND_OVERFLOW` a `cardHoverLift`; `overflowTranslateYPx` IS `hiddenPx` for every state but
 * `'cardHover'`, so the other two tiers are byte-for-byte unchanged.)
 *
 * `shiftXPx` is {@link combatHandHoverShiftPx}: the whole hovered fan slides INWARD by it, which
 * pins its outer edge to the resting footprint's outer edge — see that function's own doc comment.
 * 0 at rest, so a resting fan sits exactly where it always did.
 *
 * `mirrored` negates BOTH horizontal terms — the fan's own offset AND the shift — for the opponent's
 * fan (doc 05 §4.2), so it opens toward the centre of the screen and "inward" means rightward there.
 * The vertical term is deliberately not mirrored — "up" means the same thing on both sides.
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
): { transform: string; zIndex: number } {
  const layout = computeHandLayout(count, index, cfg, step)
  const fanX = layout.translateX + shiftXPx
  const translateX = mirrored ? -fanX : fanX
  const rotateDeg = mirrored ? -layout.rotateDeg : layout.rotateDeg
  const translateYPx = overflowTranslateYPx(cardHeightPx, COMBAT_HAND_OVERFLOW, state)
  return {
    transform: `translate(calc(-50% + ${translateX}px), ${translateYPx}px) rotate(${rotateDeg}deg)`,
    zIndex: layout.zIndex + (state === 'cardHover' ? CARD_HOVER_Z_BUMP : 0),
  }
}

/**
 * A DISPLAY-ONLY fan of card backs — the opponent's cluster always, and the viewer's cluster for a
 * spectator (Part 2). It shares the fan geometry and the shared overflow primitive at its `'rest'`
 * tier, so both fans sit on one baseline, and it shares nothing else on purpose: no hover tiers, no
 * tap-lift, no selection, no hold, no scrub, and no `pointerdown` handler of any kind. See this
 * file's unification table — every one of those mechanisms exists to reveal or choose a CARD, and a
 * back is not one.
 */
function CombatHandBacks({
  count,
  artOverride,
  cfg,
  cardHeightPx,
  mirrored,
  modifier,
  ariaLabel,
}: {
  count: number
  artOverride: string
  cfg: HandLayoutConfig
  cardHeightPx: number
  mirrored: boolean
  modifier: 'opponent' | 'viewer'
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
        height: visiblePx(cardHeightPx, COMBAT_HAND_OVERFLOW, 'rest'),
      }}
    >
      {Array.from({ length: count }, (_, i) => (
        <div
          key={i}
          className="hud-combat-hands__card"
          // A display-only fan never leaves the `'rest'` tier, so it never spreads and never shifts
          // — 0, not `combatHandHoverShiftPx`, and that is a statement rather than an omission.
          style={fanCardStyle(count, i, cfg, step, cardHeightPx, 'rest', mirrored, 0)}
        >
          <CardBack width={cfg.cardWidth} artOverride={artOverride} />
        </div>
      ))}
    </div>
  )
}

/**
 * The viewer's own hand, for a participant — the interactive one, and the whole of the unification.
 * Structurally the same component `hud/bottom/CardHand.tsx` is, reading a different store and a
 * different config; every hook here is that file's, imported, never re-implemented.
 *
 * `startCardDrag` non-null means "this card is a drag source right now" (`combatCardPlacementSide`
 * said so), and it is also the switch on the press-driven inspect gestures — see this file's header,
 * "one press, one meaning".
 */
function CombatViewerHand({
  hand,
  cfg,
  cardHeightPx,
  startCardDrag,
  viewportWidth,
  viewportHeight,
}: {
  hand: readonly CardId[]
  cfg: HandLayoutConfig
  cardHeightPx: number
  startCardDrag: ((id: CardId, e: ReactPointerEvent<HTMLDivElement>) => void) | null
  viewportWidth: number
  viewportHeight: number
}) {
  const perCardHoverEnabled = useHoverCapable()
  // ONE piece of state, three meanings, exactly as `CardHand` encodes it: `null` = rest,
  // `'cluster'` = the pointer is somewhere in this fan's hit area, a `CardId` = it is on THAT card.
  // The two tiers can never both be active because the type cannot express it.
  const [hovered, setHovered] = useState<CardId | 'cluster' | null>(null)
  const containerRef = useRef<HTMLDivElement | null>(null)

  // H4: the shared selection slot and its ONE document-level `pointerdown` listener, reference
  // counted — mounting this fan beside the bottom HUD's hand adds a registered container, never a
  // second listener.
  const {
    selectedCardId,
    toggle: clickCard,
    select: selectCard,
    // [Live report, this task] The mid-press dismissal — no `pointerdown` lands outside anything
    // (the finger never lifted), so the shared document listener cannot be what closes the peek.
    // Still the same module and still ONE listener (H4): `clear` is a third WRITER, not a second
    // listener — `useCardSelection.ts`'s own header carries the argument.
    clear: clearCard,
  } = useCardSelection(containerRef)

  const clusterLift = useClusterLift<ReactPointerEvent<HTMLDivElement>>({
    containerRef,
    onTap: () => setHovered((prev) => (prev === null ? 'cluster' : null)),
    onDismiss: () => setHovered(null),
  })

  // The press currently in flight on a CARD, and where it started. [Live report, this task] The
  // origin is new and it is the only new state this correction needs: during placement, travel from
  // it past `CLICK_TRAVEL_THRESHOLD_PX` is what "dragged away from the hand" means. It is measured
  // from the PRESS origin rather than from wherever the finger happened to be when the hold fired,
  // so it is the same reference point `useLongPressHover` cancels its own timer against — the two
  // can never answer "has this become a drag?" differently.
  const pressedCardRef = useRef<{
    pointerId: number
    id: CardId
    originX: number
    originY: number
  } | null>(null)
  const scrubRef = useRef<{ pointerId: number; fanCentreX: number; lastIndex: number } | null>(null)
  // The pointer type of the gesture that produced a click, so a touch TAP (which lifts the cluster)
  // cannot also select. Defaults to `'mouse'` so a synthetic/keyboard click still selects (H5).
  const lastPointerTypeRef = useRef<string>('mouse')

  /**
   * Whether a press on a card belongs to THIS fan ALONE rather than being shared with the drag
   * controller. It no longer gates the HOLD (see the header's CORRECTION — the hold is armed in both
   * modes now); it still gates the scrub, and it still gates the mouse's click-to-select, which is
   * why the name did not change to something narrower.
   */
  const pressSelects = startCardDrag === null

  const longPressSelect = useLongPressHover<ReactPointerEvent<HTMLDivElement>>({
    pressMs: SELECT_PRESS_MS,
    onHoverStart: (e) => {
      const pressed = pressedCardRef.current
      if (pressed === null || pressed.pointerId !== e.pointerId) return
      clickCard(pressed.id)
      // This press opened a card; the `pointerup` that ends it must not ALSO toggle the cluster.
      clusterLift.cancelTap()
      // [Live report, this task] During placement the prominent display is a PEEK at the card the
      // drag already picked up, and nothing more: no scrub is armed, because the drag's payload was
      // fixed to one `cardId` at `pointerdown` and cannot follow a scrub, so a scrub could only make
      // the display disagree with the ghost. See the header's CORRECTION.
      if (!pressSelects) return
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

  // [This task, live feedback — *"the cards don't fan out they just move up a little - they need to
  // fan out as much as possible"*] The fan's horizontal geometry now RE-SPREADS whenever the pointer
  // (or a mobile tap-lift, which sets the same `hovered` state) is anywhere in the cluster — the
  // exact shape `hud/bottom/CardHand.tsx`'s own `step = hovered !== null ? hoverStep : restStep`
  // already uses: only the VERTICAL `COMBAT_HAND_OVERFLOW` term further distinguishes `clusterHover`
  // from `cardHover` below, so both hover tiers spread the SAME horizontal amount, uniformly, and
  // never jitter as the pointer moves from the cluster's hit area onto one particular card.
  // `combatHandHoverStep` — not the raw `handHoverStep` — because a combat fan, unlike the bottom
  // bar's, has a hard obstacle (the commands reserve) in the middle; see that function's own doc
  // comment (`combatHandConfig.ts`) for the bound it derives.
  const restStep = handRestStep(hand.length, cfg)
  const hoverStep = combatHandHoverStep(hand.length, viewportWidth, viewportHeight, cfg)
  const step = hovered !== null ? hoverStep : restStep
  // ⭐⭐ [Live feedback, follow-up — *"still no fan out … It can get much closer to the middle so fan
  // out to the left should be possible much more"*] …and any hover tier ALSO slides the whole fan
  // inward by exactly half its own growth, which pins its OUTER (screen-edge) edge to the resting
  // footprint's outer edge and sends every extra pixel toward the middle of the screen. Identical in
  // shape to `hud/bottom/CardHand.tsx`'s `handHoverShiftPx` — the same fix, on the other hand, for
  // the same reason: a fan that spreads symmetrically about a fixed centre is bounded by whichever
  // side has less room, and this one's screen-edge side has only `COMBAT_HANDS_EDGE_PADDING_PX`.
  // Zero at rest, so the resting fan is exactly where it always was inside its footprint.
  const hoverShiftXPx =
    hovered !== null ? combatHandHoverShiftPx(hand.length, viewportWidth, viewportHeight, cfg) : 0
  const containerWidth = handContainerWidth(hand.length, cfg)
  const restVisibleHeightPx = visiblePx(cardHeightPx, COMBAT_HAND_OVERFLOW, 'rest')

  /** Has the press this pointer started travelled past the repo's ONE click-vs-drag boundary?
   *  `false` for any pointer that is not the one currently pressing a card. */
  const pressTravelled = (e: ReactPointerEvent<HTMLDivElement>): boolean => {
    const pressed = pressedCardRef.current
    if (pressed === null || pressed.pointerId !== e.pointerId) return false
    const dx = e.clientX - pressed.originX
    const dy = e.clientY - pressed.originY
    return Math.hypot(dx, dy) > CLICK_TRAVEL_THRESHOLD_PX
  }

  /** Every move on a card, in both modes. Two jobs, split by `pressSelects`:
   *
   *  **The scrub** (not a drag source): while a hold has a card open and that same finger is still
   *  down, every move re-derives which card is under it from pure fan geometry
   *  (`handCardIndexAtOffsetX`, the inverse of `computeHandLayout`) and SETS the slot. No new
   *  listener — touch's implicit pointer capture delivers these moves to the card the press began on,
   *  which is also why `e.target` cannot answer the question and geometry has to. `step` is whichever
   *  step the fan is rendering with RIGHT NOW (rest, or the wider hover spread if the cluster was
   *  already tap-lifted before the hold began — `hovered` is not reset by a hold,
   *  `hud/bottom/CardHand.tsx`'s own `handleCardPointerMove` reads it the same way, "from the
   *  render," for the same reason: the geometry the finger is judged against must be the geometry
   *  actually on screen).
   *
   *  **The handover** (a drag source — [live report, this task]): no scrub at all; the first travel
   *  past the threshold takes the peek down and leaves the finger to the drag. See the header. */
  const handleCardPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    // Unconditional in BOTH modes, and it must be: this is what cancels the hold timer when a press
    // becomes a drag (H5), and during placement almost every press IS a drag. Its own per-pointer
    // filter makes it a no-op for anything it is not tracking (a mouse, a second finger).
    longPressSelect.onPointerMove(e)
    if (!pressSelects) {
      // [Live report, this task] "…make the prominent display disappear once we drag the card away
      // from the hand." The drag itself is already in flight and untouched — this only takes the
      // peek down. Mouse-excluded (H6, a pointer-type gate): a mouse cannot open a peek on this
      // surface in the first place (`useLongPressHover` no-ops for it, and `onClick` is
      // `pressSelects`-gated), so there is nothing of the mouse's to dismiss and its behaviour stays
      // byte-identical.
      if (e.pointerType !== 'mouse' && pressTravelled(e)) clearCard()
      return
    }
    const scrub = scrubRef.current
    if (scrub === null || scrub.pointerId !== e.pointerId) return
    // `- hoverShiftXPx` un-does the hovered fan's inward slide before asking the (centre-relative)
    // inverse which card is under the finger: `fanCentreX` is the cluster BOX's centre, and while
    // the fan is lifted it no longer sits centred on it. Read from the render, like `step`, for the
    // same reason — a tap-lift moves BOTH terms at once, and correcting only one would be off by a
    // card near the ends. `hud/bottom/CardHand.tsx`'s own scrub carries the identical correction.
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
    // `select`, not `toggle`: scrubbing back over the card the hold opened must keep showing it.
    selectCard(id)
  }

  const endScrub = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (scrubRef.current?.pointerId === e.pointerId) scrubRef.current = null
  }

  /** Forget the tracked card press. [Live report, this task] It now has to be cleared explicitly:
   *  the press is tracked in BOTH modes, so a stale entry would otherwise let a later pointer with
   *  the same id measure its travel from a dead origin. */
  const endCardPress = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (pressedCardRef.current?.pointerId === e.pointerId) pressedCardRef.current = null
  }

  return (
    <div
      ref={containerRef}
      className="hud-combat-hands__cluster hud-combat-hands__cluster--viewer"
      role="group"
      aria-label={`Your hand, ${hand.length} cards`}
      style={{ width: containerWidth, height: restVisibleHeightPx }}
      onPointerEnter={(e) => {
        // Mouse-gated (H6): a touch `pointerenter` fires at the instant of CONTACT, so ungated this
        // would lift on finger-down and drop on finger-up, cancelling the tap toggle.
        if (e.pointerType === 'mouse') setHovered((prev) => prev ?? 'cluster')
      }}
      onPointerLeave={(e) => {
        if (e.pointerType === 'mouse') setHovered(null)
        clusterLift.onPointerLeave(e)
      }}
      onPointerDown={clusterLift.onPointerDown}
      onPointerMove={clusterLift.onPointerMove}
      onPointerUp={clusterLift.onPointerUp}
      onPointerCancel={clusterLift.onPointerCancel}
    >
      {hand.map((id, i) => {
        const isSelected = selectedCardId === id
        // `perCardHoverEnabled` is the ONLY thing between a touch device and the `'cardHover'` tier.
        const state: OverflowState =
          hovered === id && perCardHoverEnabled
            ? 'cardHover'
            : hovered !== null
              ? 'clusterHover'
              : 'rest'
        // ⭐ [Live feedback — *"the 'move card 1/4 up when hovering over it on desktop' only applies
        // in normal ui, not in combat ui"*] How far this card floats above where it would sit at
        // `'cardHover'` WITHOUT the lift, i.e. exactly the height of the gap the lift opens
        // underneath it. 0 in every other state, and unreachable without `perCardHoverEnabled` +
        // `pointerType === 'mouse'` (hazard H6 — a capability gate, never a viewport width).
        // `.hud-combat-hands__card--lifted::after` re-claims that gap as hit area, so the pointer
        // following the card up never leaves the card and the lift cannot oscillate. Same mechanism,
        // same custom-property seam, as `hud/bottom/CardHand.tsx`/`CardHand.css`.
        const liftPx = cardLiftPx(cardHeightPx, COMBAT_HAND_OVERFLOW, state)
        const cardStyle = {
          ...fanCardStyle(hand.length, i, cfg, step, cardHeightPx, state, false, hoverShiftXPx),
          cursor: startCardDrag === null ? undefined : 'grab',
          // Hazard H1 in the licensed direction: the SIZE is computed in TS and handed to CSS, never
          // mirrored from it. The stylesheet only decides the SHAPE of the box (`::after`,
          // `top: 100%`, full width). Set only while lifted, so a resting card carries no extended
          // hit area at all and can never sponge up a click aimed past it.
          ...(liftPx > 0 ? { '--combat-hand-card-lift': `${liftPx}px` } : {}),
        } as CSSProperties
        return (
          <div
            key={id}
            className={`hud-combat-hands__card${isSelected ? ' hud-combat-hands__card--selected' : ''}${liftPx > 0 ? ' hud-combat-hands__card--lifted' : ''}`}
            style={cardStyle}
            onPointerEnter={(e) => {
              // Capability half of the gate (`useHoverCapable`) plus the per-gesture half
              // (`pointerType`): a hybrid laptop's mouse gets the per-card tier, its touchscreen
              // must not.
              if (perCardHoverEnabled && e.pointerType === 'mouse') setHovered(id)
            }}
            onPointerLeave={(e) => {
              // Back to the CLUSTER tier, not to rest — the pointer is still inside the fan.
              if (perCardHoverEnabled && e.pointerType === 'mouse') {
                setHovered((prev) => (prev === id ? 'cluster' : prev))
              }
              longPressSelect.onPointerLeave(e)
              endScrub(e)
              endCardPress(e)
            }}
            onPointerDown={(e) => {
              lastPointerTypeRef.current = e.pointerType
              // ⭐ [Live report, this task] UNCHANGED and deliberately FIRST: the drag still begins
              // on this very `pointerdown`, with this card's payload, before anything below runs —
              // `startDrag` then owns the gesture through its own `window` listeners and nothing
              // this file does afterwards can reach it. That is what lets the hold be armed too
              // (the `return` that used to be here is gone) without the drag changing at all.
              if (startCardDrag !== null) startCardDrag(id, e)
              pressedCardRef.current = {
                pointerId: e.pointerId,
                id,
                originX: e.clientX,
                originY: e.clientY,
              }
              longPressSelect.onPointerDown(e)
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
              if (pressSelects && lastPointerTypeRef.current === 'mouse') clickCard(id)
            }}
          >
            {/* `enlargeOnHover={false}` + `forceEnlarged` + `enlargeAnchor="prompt"`: ONE enlarge
                path, driven by the shared selection slot, landing in the SAME fixed rect every hand
                and in-play card in the app opens in (`promptEnlargedRect`). This replaces the
                `'preview'` anchor, whose whole behaviour — centre on the preview it grew from — is
                the sliding position the ask asked to be made fixed.
                ⚠ Known and accepted: `hud/bottom/CardHand.tsx` is still mounted behind this modal
                and shares the one global `selectedCardId`, so when a battle hand and the map hand
                hold the same `CardId` (in live mode `projectBattle` puts `Player.hand` in
                `hands.viewer`, so they do) BOTH portal an overlay. They are pixel-identical — same
                card, same fixed rect — so this is a duplicate DOM node, not a visible defect, and
                the single-slot contract is what makes it duplicate rather than contradictory. */}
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
}

export function CombatHands() {
  const hand = useCombatStore((s) => selectHand(s))
  const opponentCount = useCombatStore((s) => s.hands.opponentCount)
  const opponentId = useCombatStore((s) => playerIdForSide(s, 'opponent'))
  // Resolved through `playerIdForSide`, not a raw `s.viewer` read — for a spectator, `s.viewer` is
  // the SPECTATOR's own id, not the right side's actual owner (the attacker, by README D3's
  // spectator convention). Identical value to `s.viewer` for every participant.
  const rightOwnerId = useCombatStore((s) => playerIdForSide(s, 'viewer'))
  // Part 2 (maintainer requirement): `viewerBattleSide(s) === null` iff the local player is a
  // spectator — neither attacker nor defender. Drives both "no dragging" and "render backs" below.
  const isSpectator = useCombatStore((s) => viewerBattleSide(s) === null)
  // K.2: card drag is offered for the viewer whenever `combatDrop.ts`'s `combatCardPlacementSide`
  // says the viewer may place a card right now — `PLACE_COMBAT_CARDS` (canAct('viewer')) OR a
  // RESOLVE_SKIRMISHES Cancel-replacement pending for the viewer's own battle side. A spectator is
  // excluded by that same predicate. Part 1 removes the opponent cluster's gate entirely: it never
  // drags, in any mode or phase.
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
  // match the unit colours beside it, and `colorIndex` is turn-order position.
  const colorOf = useMemo(() => makeFactionColorOf(players), [players])

  const { width: viewportWidth, height: viewportHeight } = useViewportSize()
  const cfg = useCombatHandConfig(viewportWidth)
  // `Math.round` to match `<Card>`/`<CardBack>`'s own `Math.round(width * CARD_ASPECT)` exactly —
  // the overflow maths and the element being offset must agree to the pixel, or the card's bottom
  // edge misses the anchor line.
  const cardHeightPx = Math.round(handCardHeight(cfg))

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
      ? (id: CardId, e: ReactPointerEvent<HTMLDivElement>) => {
          e.preventDefault()
          startDrag(buildDragPayload(id, rightOwnerId), e.clientX, e.clientY)
        }
      : null

  return (
    <div
      className="hud-combat-hands"
      // H1: the horizontal insets are TS sizes consumed by TS — `CombatHands.css` declares no
      // horizontal padding for this file to mirror. [This task] Symmetric again:
      // `.hud-combat__commands` is centred (`CombatCommands.css`), not pinned to the right corner
      // any more, so both fans get the same edge inset and clearing the panel is
      // `combatHandMaxFanWidthPx`'s job (a centred reserve), not a wider right-side padding's.
      style={{
        paddingLeft: COMBAT_HANDS_EDGE_PADDING_PX,
        paddingRight: COMBAT_HANDS_EDGE_PADDING_PX,
      }}
    >
      <CombatHandBacks
        count={opponentCount}
        artOverride={opponentBackArt}
        cfg={cfg}
        cardHeightPx={cardHeightPx}
        mirrored
        modifier="opponent"
        ariaLabel={`Opponent hand, ${opponentCount} cards`}
      />
      {isSpectator ? (
        // Part 2: `hand` (== `hands.viewer`) is NOT the spectator's own battle hand — see this
        // file's header. Backs, using this array's length only as a "how many" placeholder; no id
        // is ever surfaced, and nothing here is interactive.
        <CombatHandBacks
          count={hand.length}
          artOverride={rightBackArt}
          cfg={cfg}
          cardHeightPx={cardHeightPx}
          mirrored={false}
          modifier="viewer"
          ariaLabel={`Your hand, ${hand.length} cards`}
        />
      ) : (
        <CombatViewerHand
          hand={hand}
          cfg={cfg}
          cardHeightPx={cardHeightPx}
          startCardDrag={startCardDrag}
          viewportWidth={viewportWidth}
          viewportHeight={viewportHeight}
        />
      )}
    </div>
  )
}
