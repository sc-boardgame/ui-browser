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
 * | Hold-to-open | ✅ viewer only, **including while the card is a drag source** | [Live report] See the CORRECTIONs under "one press, one meaning" below — travel is the handover. |
 * | Swipe-to-scrub | ✅ viewer only, **including while the card is a drag source** | ⭐⭐ [Live report, the deferred drag] Was ❌, on the argument that the drag's payload was frozen at `pointerdown`. Deferring the drag unfroze it — see CORRECTION 2. |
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
 * ### ⭐⭐ CORRECTION 1 (live mobile report): the hold IS armed during placement — one press,
 * ### TWO PHASES, with travel as the handover
 *
 * ⚠⚠ **Its "the drag is not deferred" half is SUPERSEDED by CORRECTION 2 immediately after it, and
 * so is everything that followed from it — the travel rule and the disarmed scrub.** It is kept in
 * full because the argument it makes is the one CORRECTION 2 has to answer, and because the half
 * that matters most — *the two gestures are sequential, not simultaneous* — survives intact and is
 * what CORRECTION 2 builds on.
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
 * ⚠⚠ **SUPERSEDED by CORRECTION 2 — this is the paragraph the live report overrules.** (It is still
 * true, word for word, of a MOUSE press, which is the one thing CORRECTION 2 does not change.)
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
 * So during placement a card press ran (⚠ superseded — see CORRECTION 2 for the current table):
 *
 * | Moment | What happened |
 * |---|---|
 * | `pointerdown` | `startCardDrag` → `startDrag`, **and** the `SELECT_PRESS_MS` timer is armed |
 * | move past `CLICK_TRAVEL_THRESHOLD_PX` *before* the timer fires | `useLongPressHover` cancels the timer, permanently — a swipe opens nothing |
 * | timer fires (finger still within the threshold) | the prominent display opens on the card the drag is carrying; the release is marked "not a tap" (`clusterLift.cancelTap`) |
 * | move past `CLICK_TRAVEL_THRESHOLD_PX` *after* it fired | the prominent display closes (`useCardSelection.clear`) and the drag — already in flight — carries on |
 * | `pointerup` without travel | the display stays open; the drag resolves as a miss, `{ kind: 'none' }` |
 *
 * **Why `CLICK_TRAVEL_THRESHOLD_PX` was "dragged away from the hand".** It is this repo's ONE
 * click-vs-drag boundary — the same constant `useLongPressHover` cancels its timer on and
 * `useClusterLift` marks a press "not a tap" on — so "the hold is still viable", "the tap is still
 * viable" and "the peek is still up" all stopped being true at the same pixel. The geometric
 * alternative ("the finger left the cluster's bounding box") is a *second* threshold, it depends on
 * layout this component would have to measure every move, and the box is not even a stable target —
 * a tap-lifted fan is wider than a resting one. (⚠ CORRECTION 2 does introduce a second, larger
 * threshold, and answers both of those objections head-on rather than dismissing them —
 * `combatHandDragEscapePx`'s own doc comment is where that argument lives.)
 *
 * **The scrub is NOT armed during placement — the one gesture that really is incompatible.** ⚠⚠ The
 * premise of this paragraph is exactly what CORRECTION 2 removes; kept verbatim because it names the
 * bar the new design has to clear. A scrub changes which card the prominent display shows; the
 * drag's payload was fixed to ONE `cardId` at `pointerdown` and cannot follow it (`startDrag` has
 * already been called and the controller owns the gesture). Arming both would put a prominent
 * display of card 4 over a ghost carrying card 0 — the UI actively lying about what the finger is
 * holding — and it would race the dismissal rule on the same horizontal movement.
 *
 * ### ⭐⭐ CORRECTION 2 (live mobile report, this round): the drag is DEFERRED, and the scrub is back
 *
 * > *"The hold -> prominent view now works, but the „swiping" over the card hand for quickly
 * > switching the cards in the prominent view does not work (as it collides with the drag and drop).
 * > The drag and drop should only start after moving the thumb upwards away from the card hand."*
 *
 * The user is overruling the parenthetical CORRECTION 1 ended on — *"the alternative, hold the
 * `startDrag` call back until the finger travels, is technically possible… rejected because it would
 * make every non-holding drag start five pixels late"*. It is now the requirement, and it pays for
 * itself several times over, because **a deferred drag has no payload yet**:
 *
 *  - CORRECTION 1's case against the scrub was entirely "the payload is frozen at `pointerdown` and
 *    cannot follow a scrub". Choose the payload at the moment the finger leaves the hand instead and
 *    the objection evaporates — better than evaporates: the drag now carries **the card the user last
 *    scrubbed to** (`pressedCardRef.current.carriedId`), so the ghost and the prominent display name
 *    the same card by construction rather than by luck. That is the whole reason the two gestures
 *    stopped contradicting each other.
 *  - A press that never leaves the hand starts no drag at all, so a hold-and-release during placement
 *    no longer resolves a phantom `{ kind: 'none' }` release on every inspect.
 *  - A side benefit, not designed for: `startCardDrag` calls `e.preventDefault()`, and on a real
 *    touchscreen a `preventDefault`ed `pointerdown` suppresses the compatibility `click` — which is
 *    what `useClusterLift`'s tap-to-lift is driven by. Deferring it means a tap on a card during
 *    placement lifts the fan again, like it does in every other step.
 *
 * **The discrimination rule** — "swiping sideways to scrub" vs "lifting away to drag", on one
 * continuous press — is {@link combatHandDragEscapePx}, and its doc comment carries the full
 * argument: an UPWARD displacement from the press origin past half the resting fan's own on-screen
 * band (59px at the shipped 105 × 162 card). It is a band exit stated relatively, which is what
 * answers CORRECTION 1's two objections to geometry: no layout is read on any `pointermove` (it is
 * arithmetic on the origin, which was already tracked), and the tap-lift cannot break it (a
 * displacement does not care where the band currently is or how tall it currently is). It is not an
 * axis test: `|dy| > |dx|` would refuse a perfectly ordinary drag aimed up-and-left.
 *
 * **Latched.** Once `dragStarted` is set, the press is the drag's until it ends — sideways movement
 * never resumes scrubbing, the display never re-opens, and no second drag can start.
 *
 * So during placement a **touch/pen** card press now runs:
 *
 * | Moment | What happens |
 * |---|---|
 * | `pointerdown` | **nothing but bookkeeping** — the press is recorded (origin, `carriedId` = the pressed card) and the `SELECT_PRESS_MS` timer is armed. No drag. A second finger is refused outright. |
 * | move past `CLICK_TRAVEL_THRESHOLD_PX` (5px) *before* the timer fires | `useLongPressHover` cancels the timer, permanently, exactly as it always did — a swipe opens nothing |
 * | move up past `combatHandDragEscapePx` — at ANY point, before or after the hold | the drag starts, carrying `carriedId`; the prominent display closes (`useCardSelection.clear`); the scrub is disarmed; `dragStarted` latches |
 * | timer fires (finger still within 5px) | the prominent display opens on the pressed card; the release is marked "not a tap" (`clusterLift.cancelTap`); **the scrub arms** |
 * | sideways movement after that | ⭐ the scrub — `handCardIndexAtOffsetX` + `useCardSelection.select`, exactly as outside placement — and it moves `carriedId` with it |
 * | `pointerup` without leaving the hand | the display stays open (the ordinary hold-to-open outcome, dismissed the ordinary way). **No drag ever started, so there is no release to resolve.** |
 * | `pointercancel` / `pointerleave` | the press, the scrub and the latch are all forgotten; an already-started drag is the controller's own `window` listeners' problem, exactly as for every other drag source |
 *
 * **Mouse is byte-identical, in both modes.** The deferral is gated on an explicit `'touch' | 'pen'`
 * allow-list (H6 — a pointer-type gate, never a viewport width), so a mouse still starts its drag on
 * `pointerdown` with the pressed card's payload, at the same pixel, in the same call. It never
 * reaches the handover branch, and it never reaches the scrub either, because `useLongPressHover` is
 * a complete no-op for it (its own header, hazard H8) and the scrub only arms from that hook. The
 * travel-dismissal a mouse used to be explicitly excluded from is simply gone — there is no
 * mouse-reachable branch left in `handleCardPointerMove` at all. `onClick`'s `pressSelects` gate is
 * unchanged: a mouse click during placement still starts a drag and selects nothing.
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
  visiblePx,
} from '../common/bottomOverflow'
import type { OverflowSpec, OverflowState } from '../common/bottomOverflow'
import { useCardSelection } from '../common/useCardSelection'
import { useClusterLift } from '../common/useClusterLift'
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
  overflow: OverflowSpec,
  picked = false,
): { transform: string; zIndex: number } {
  const layout = computeHandLayout(count, index, cfg, step)
  const fanX = layout.translateX + shiftXPx
  const translateX = mirrored ? -fanX : fanX
  const rotateDeg = mirrored ? -layout.rotateDeg : layout.rotateDeg
  const translateYPx = overflowTranslateYPx(cardHeightPx, overflow, state) - (picked ? PICKED_RAISE_PX : 0)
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
  overflow,
  pickedId,
  onPick,
}: {
  hand: readonly CardId[]
  cfg: HandLayoutConfig
  cardHeightPx: number
  startCardDrag: ((id: CardId, e: ReactPointerEvent<HTMLDivElement>) => void) | null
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
   * The press currently in flight on a CARD — one pointer at a time, and everything about it that
   * outlives a single event.
   *
   * ⭐⭐ [Live report, the deferred drag] `carriedId` and `dragStarted` are this round's additions,
   * and together they are the whole reason the two gestures are now compatible:
   *
   *  - `id` is the card the finger LANDED on; `carriedId` is the card the gesture is currently
   *    ABOUT — the scrub moves it, and it is what the drag picks up when the finger finally lifts
   *    away. Before this round the drag's payload was frozen at `pointerdown` and could not follow a
   *    scrub, which is exactly why the scrub had to be disarmed. Deferring the drag unfreezes it.
   *  - `dragStarted` is the LATCH. Once the drag has begun, this press has permanently stopped
   *    being an inspect gesture: no later move can scrub, re-open the display, or start a second
   *    drag, however the finger moves. It is never unset within a press.
   *
   * `originX`/`originY` are the reference point for both travel questions — the same point
   * `useLongPressHover` cancels its own timer against, so "the hold is dead" and "this is a drag"
   * are measured from one place and can never disagree about where the press began.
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
  // The pointer type of the gesture that produced a click, so a touch TAP (which lifts the cluster)
  // cannot also select. Defaults to `'mouse'` so a synthetic/keyboard click still selects (H5).
  const lastPointerTypeRef = useRef<string>('mouse')

  /**
   * Whether a press on a card belongs to THIS fan ALONE rather than being shared with the drag
   * controller. It no longer gates the HOLD, and — ⭐⭐ [live report, this round] — it no longer
   * gates the SCRUB either: a deferred drag's payload is chosen when the finger leaves the hand, so
   * a scrub can now move it and the two gestures agree by construction. What it still gates is the
   * MOUSE's click-to-select: a mouse press during placement is the drag's, start to finish, exactly
   * as it always was.
   */
  const pressSelects = startCardDrag === null

  /** ⭐⭐ [Live report, this round] How far up the finger must travel before this press stops being
   *  an inspect gesture and becomes a drag — see {@link combatHandDragEscapePx} for the derivation
   *  and for why it is a signed vertical distance rather than an angle or a bounding box. */
  const dragEscapePx = combatHandDragEscapePx(cardHeightPx, overflow)

  /**
   * ⭐⭐ Whether this press is one a DEFERRED drag is waiting behind.
   *
   * Two gates, both about the gesture rather than the device (hazard H6 — never a viewport width):
   *
   *  - `startCardDrag !== null` — this card is a drag source right now (`combatCardPlacementSide`
   *    said so). Outside placement nothing is deferred because nothing drags.
   *  - `pointerType` is `'touch'` or `'pen'` — an explicit ALLOW-list, not `!== 'mouse'`. A mouse
   *    (and any pointer that does not name itself, which is what a bare `new PointerEvent(...)`
   *    produces) keeps starting its drag on `pointerdown`, byte-identically: it has no hold and no
   *    scrub to be confused with, so there is nothing for it to wait for and waiting would only make
   *    the desktop drag start late. The user's report says "thumb"; this is the thumb's path.
   */
  const deferredDragPointer = (e: ReactPointerEvent<HTMLDivElement>): boolean =>
    startCardDrag !== null && (e.pointerType === 'touch' || e.pointerType === 'pen')

  const longPressSelect = useLongPressHover<ReactPointerEvent<HTMLDivElement>>({
    pressMs: SELECT_PRESS_MS,
    onHoverStart: (e) => {
      const pressed = pressedCardRef.current
      if (pressed === null || pressed.pointerId !== e.pointerId) return
      clickCard(pressed.id)
      // This press opened a card; the `pointerup` that ends it must not ALSO toggle the cluster.
      clusterLift.cancelTap()
      // ⭐⭐ [Live report, this round] The scrub is armed in BOTH modes now — the `if (!pressSelects)
      // return` that used to stand here is gone. It arms HERE, at the moment the hold fires, rather
      // than at `pointerdown`, in both modes for the same reason: the scrub's whole job is to change
      // what the prominent display shows, so it cannot exist before there is one. (A press that
      // swipes before the hold fires therefore still opens nothing and scrubs nothing — H5,
      // unchanged.)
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
  const step = strip ? strip.step : hovered !== null ? hoverStep : restStep
  // ⭐⭐ [Live feedback, follow-up — *"still no fan out … It can get much closer to the middle so fan
  // out to the left should be possible much more"*] …and any hover tier ALSO slides the whole fan
  // inward by exactly half its own growth, which pins its OUTER (screen-edge) edge to the resting
  // footprint's outer edge and sends every extra pixel toward the middle of the screen. Identical in
  // shape to `hud/bottom/CardHand.tsx`'s `handHoverShiftPx` — the same fix, on the other hand, for
  // the same reason: a fan that spreads symmetrically about a fixed centre is bounded by whichever
  // side has less room, and this one's screen-edge side has only `COMBAT_HANDS_EDGE_PADDING_PX`.
  // Zero at rest, so the resting fan is exactly where it always was inside its footprint.
  const hoverShiftXPx = strip
    ? strip.scrollMax / 2 - scroll
    : hovered !== null
      ? combatHandHoverShiftPx(hand.length, viewportWidth, viewportHeight, cfg)
      : 0
  const containerWidth = strip?.width ?? handContainerWidth(hand.length, cfg)
  const restVisibleHeightPx = visiblePx(cardHeightPx, overflow, 'rest')

  /**
   * ⭐⭐ Has this press left the hand upward — i.e. is it a DRAG now? [Live report, this round]
   *
   * The whole discrimination rule, in one expression: a signed UPWARD displacement from the press
   * origin, past {@link combatHandDragEscapePx} (half the resting fan's own on-screen band). The
   * horizontal component is deliberately absent — a drag onto a slot up and to the left is still a
   * drag, and a slide along the band is still a scrub however far it goes. See
   * `combatHandDragEscapePx`'s doc comment for why this shape and not `|dy| > |dx|`, and not an
   * absolute `getBoundingClientRect().top` test.
   */
  const liftedAwayFromHand = (
    pressed: { originY: number },
    e: ReactPointerEvent<HTMLDivElement>,
  ): boolean => pressed.originY - e.clientY >= dragEscapePx

  /** Every move on a card, in both modes — now ONE pipeline rather than two, which is the point:
   *
   *  **The handover** runs first, and only for a deferred (touch/pen) press on a live drag source.
   *  Below the escape distance it does nothing at all and the move falls through to the scrub; at
   *  it, the drag starts — carrying `carriedId`, i.e. **the card the scrub last landed on**, not the
   *  card the finger originally pressed — the prominent display closes, and the press latches into
   *  `dragStarted` so no later move can take it back.
   *
   *  **The scrub** then runs in both modes: while a hold has a card open and that same finger is
   *  still down, every move re-derives which card is under it from pure fan geometry
   *  (`handCardIndexAtOffsetX`, the inverse of `computeHandLayout`) and SETS the slot. No new
   *  listener — touch's implicit pointer capture delivers these moves to the card the press began on,
   *  which is also why `e.target` cannot answer the question and geometry has to. `step` is whichever
   *  step the fan is rendering with RIGHT NOW (rest, or the wider hover spread if the cluster was
   *  already tap-lifted before the hold began — `hovered` is not reset by a hold,
   *  `hud/bottom/CardHand.tsx`'s own `handleCardPointerMove` reads it the same way, "from the
   *  render," for the same reason: the geometry the finger is judged against must be the geometry
   *  actually on screen).
   *
   *  A MOUSE reaches the scrub block too and provably does nothing in it: `scrubRef` is only ever
   *  armed from `useLongPressHover`'s `onHoverStart`, which is a no-op for `pointerType === 'mouse'`
   *  (that hook's own header, hazard H8). So there is no mouse branch here to keep in step — the
   *  mouse simply has no gesture that reaches either job. */
  const handleCardPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    // Unconditional in BOTH modes, and it must be: this is what cancels the hold timer when a press
    // becomes a drag (H5). Its own per-pointer filter makes it a no-op for anything it is not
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
    // ⭐⭐ [Live report, this round] The scrub now also moves what the press is CARRYING, so a drag
    // started after it picks up the card the player is actually looking at. In the non-placement
    // mode `carriedId` is simply never read — the same one line, no branch.
    if (pressed !== null && pressed.pointerId === e.pointerId) pressed.carriedId = id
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

  const cluster = (
    <div
      ref={containerRef}
      className={`hud-combat-hands__cluster hud-combat-hands__cluster--viewer${strip && strip.scrollMax > 0 ? ' hud-combat-hands__cluster--long' : ''}`}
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
        const liftPx = cardLiftPx(cardHeightPx, overflow, state)
        const cardStyle = {
          ...fanCardStyle(hand.length, i, cfg, step, cardHeightPx, state, false, hoverShiftXPx, overflow, pickedId === id),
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
            className={`hud-combat-hands__card${pickedId === id ? ' hud-combat-hands__card--picked' : ''}${isSelected ? ' hud-combat-hands__card--selected' : ''}${liftPx > 0 ? ' hud-combat-hands__card--lifted' : ''}`}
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
              lastPressedIdRef.current = id
              // One pointer owns the press — the identical discipline `useLongPressHover` and
              // `useClusterLift` already apply, and it matters more now than it did: a second finger
              // landing mid-gesture must not reset `dragStarted` and start a SECOND drag with a
              // different card. A repeat event from the SAME pointer (a mouse's second button) falls
              // through, so the mouse path below is unchanged.
              const inFlight = pressedCardRef.current
              if (inFlight !== null && inFlight.pointerId !== e.pointerId) return
              // ⭐⭐ [Live report, this round] The drag is DEFERRED for a thumb and only for a thumb.
              // A mouse (and any pointer that does not name its type) still starts its drag right
              // here, on `pointerdown`, with this card's payload, byte-identically. A touch/pen press
              // starts nothing yet: it belongs to the hold and the scrub until it leaves the hand
              // upward, and `handleCardPointerMove` is what hands it over — with whatever card the
              // scrub has since landed on. The premise the previous round's "the drag is not
              // deferred" argument rested on is exactly what the user has now overruled: *"The drag
              // and drop should only start after moving the thumb upwards away from the card hand."*
              if (startCardDrag !== null && !deferredDragPointer(e)) startCardDrag(id, e)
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
        // Part 2: `hand` (== `hands.viewer`) is NOT the spectator's own battle hand — see this
        // file's header. Backs, using this array's length only as a "how many" placeholder; no id
        // is ever surfaced, and nothing here is interactive.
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
