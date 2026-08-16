/**
 * CombatCardSlots — the placed standard/reinforcement cards, as flat quads on the ground
 * (doc 05 §3). Mounted by `<CombatSkirmishRows>` (B.5's composition point; that file never edits
 * this one and this file never edits it back).
 *
 * IMPLEMENTED — milestone **C.2**. Two slots per side per skirmish: `standardCard` (inner,
 * `CBT-BG-120`) and `reinforcementCard` (outer, `CBT-BG-130`), read straight off `table.slots` —
 * every position below is `slot.position`/`slot.half` from the real `combatSlots()` table, never a
 * literal. Each slot renders one of **three** states, decided by the pure `combatCardFace()`
 * (`combatCardFace.ts`) so this file stays a thin switch over a unit-tested seam:
 *
 * | State | Renders | When |
 * |---|---|---|
 * | **Empty** | a dashed ground outline at the slot's footprint | `standard === null` and (this is the viewer's own side, or the state is not redactable) |
 * | **Face-up** | `<CardMarker textureUrl={art} />` with the real face | the id resolves and either this is the viewer's side, or opponent's side with redactable, or not redactable with `faceUp` |
 * | **Hidden** | `<CardMarker textureUrl={cardBackArt} />` — a card **back** | opponent's side with null id when redactable, or opponent's side with resolved id and not `faceUp` when not redactable |
 *
 * ## ⭐⭐⭐⭐ CORRECTION (this task — maintainer: *"after confirming card placement, the own cards
 * ## should flip on the backside (show backside of cards only) until the skirmish is resolved"*)
 *
 * Every other correction in this file is about what the viewer may be told about someone ELSE's
 * slot. This one narrows the viewer's OWN slot, and it is not a redaction change: the id is in hand
 * and stays in hand, this file simply stops painting its face once the card is committed. A card the
 * player has confirmed reads wrong lying face-up on the battlefield — it looks like it is still
 * theirs to move — so it turns over and waits for the reveal alongside the opponent's.
 *
 * `combatCardFace()` gains a sixth parameter, `concealOwn`; this file supplies it as
 * **`combatCardPlacementSide(state) !== 'viewer'`** — `combatDrop.ts`'s already-ported answer to
 * *"may the viewer drop a card onto a slot right now"* (`BattleDecider.currentCardPlacementContext`,
 * `BattleDecider.java:2661-2697`), reused rather than re-derived. That single predicate covers the
 * whole ask: it is `'viewer'` exactly while they are placing (so they see what they commit, and can
 * still drag it back — `draggable` below turns on the same window, so *visible* and *retractable* are
 * never out of step), it stops being `'viewer'` the moment they confirm (the flip), and it reopens
 * for a step-7 Cancel-replacement they personally owe (so a card they are being asked to replace is
 * visible while they choose). No step enumeration was added anywhere.
 *
 * **"Until the skirmish is resolved" needed no code at all**, and that is a property of the branch
 * order this file already had: the `SkirmishCardsRevealed` reveal branch and the `resolvedRows` gate
 * both `return` **before** `combatCardFace()` is consulted, so a resolved row's cards go face-up for
 * every viewer (Iteration 10's correction, unchanged) without `concealOwn` ever being asked. The flip
 * is therefore per-row, ending exactly when that row resolves — not a whole-battle mode.
 *
 * ⚠ A card the engine forced face-up at placement (`placement.faceUp`, Advanced Reconnaissance /
 * Parasite) is **exempt** — it is public, and hiding it from its owner while the opponent studies it
 * would be the one dishonest direction this file has never had to guard. `combatCardFace()` owns that
 * exemption; this file passes `concealOwn` unconditionally and lets the pure seam decide.
 *
 * ⚠ A concealed own card takes the `'back'` branch below, which by long-standing rule attaches **no**
 * `onPointerOver`/`onPointerOut`/`onClick` and no drag source — "no handler at all, not a disabled
 * one". That is consistent rather than a new restriction: the same window that closed the face also
 * makes `UnplaceCombatCard` illegal (`combatCardUnplaceOpen`/`combatCardUnplaceLegal`), so there was
 * nothing left to drag, and the card back's own art already identifies whose it is.
 *
 * ## ⭐⭐⭐ CORRECTION (previous task, maintainer clarification) — supersedes the table above and the
 * ## honesty-rule section immediately below it; this is the current, accurate table
 *
 * The table above (and the honesty-rule paragraph under it) assumed a non-own `standard === null` on
 * a redactable state is ALWAYS ambiguous between "not placed" and "placed but hidden," because
 * `PlayerView.of` nulls a hidden id before `CombatState` ever reaches the client. The maintainer
 * corrected that premise: *"the player IS able to see if the opposite player has placed cards or not
 * — they just cannot see the card's face."* The ambiguity was never real: the event stream
 * (`StandardCardPlaced`/`ReinforcementCardPlaced`/`CombatCardPlacedFromDeck`/`CombatCardUnplaced`,
 * `engine/view/RedactedEvent.java:643-670`, `EventRedactor.java:215-229`) keeps `player`/`side`/
 * `skirmishIndex`(/`slot`) unredacted for every viewer — only the card's own identity is
 * conditionally blanked. So a viewer always knows WHETHER a card sits in a slot; only WHICH card is
 * protected. See `combatCardFace.ts`'s own header CORRECTION for the full wire evidence and
 * `live/combatCardPlacementLog.ts`'s header for the derivation this file now sources.
 *
 * | State | Renders | When |
 * |---|---|---|
 * | **Empty** | a dashed ground outline at the slot's footprint | `standard === null` and (this is the viewer's own side, or the state is not redactable, or (redactable and the event log has NOT recorded a placement in this slot)) |
 * | **Face-up** | `<CardMarker textureUrl={art} />` with the real face | the id resolves and either this is the viewer's side, or opponent's side with redactable, or not redactable with `faceUp` |
 * | **Hidden** | `<CardMarker textureUrl={cardBackArt} />` — a card **back** | opponent's side with null id when redactable AND the event log HAS recorded a placement in this slot, or opponent's side with resolved id and not `faceUp` when not redactable |
 *
 * ## ⭐ The honesty rule (doc 05 §3, doc 01 §5) — pinned in `combatCardFace.test.ts`, exercised
 * ## end-to-end here in `CombatCardSlots.test.tsx`; narrowed by the CORRECTION above
 *
 * `PlayerView.of`'s `withoutHiddenBattleCards` redacts a viewer's ids to `null` for every side they
 * cannot see. Considered alone, a non-own `standard === null` on a REDACTABLE (wire-sourced) state
 * looks ambiguous between *not yet placed* and *placed but hidden* — but the viewer is never limited
 * to the id alone: `live/combatCardPlacementLog.ts`'s `useCurrentBattleCardPlacements()` answers the
 * question directly from the event log, so the answer is 'empty' when the log says nothing is there
 * and 'back' when it says something is, never a coin-flip between the two. A **resolved non-own id is
 * still the server's permission to show it**, unaffected by any of this; rendering back for one would
 * hide a revelation the server already made. When a non-own side has a resolved id and the state is
 * redactable, render face-up, exactly as before.
 *
 * > **CORRECTION (Iteration 8, defect fix — "attacker combat cards are already placed for some
 * > reason").** That premise — the state MIGHT have been redacted — does not hold for the
 * > prototype's `CombatState`, which is client-local and complete (no server, hot seat). Applying the
 * > wire rule there anyway meant every unplaced opponent slot rendered a card back, which read as
 * > "already placed." `combatCardFace()` now takes an explicit `redactable` parameter rather than
 * > assuming it from `side`; this file derives it as `redactable = !COMBAT_HOTSEAT`
 * > (`combatTypes.ts`), so today (`COMBAT_HOTSEAT === true`) an unplaced slot is a genuine empty
 * > outline on BOTH sides, and part two (`COMBAT_HOTSEAT === false`) gets back the exact rule
 * > described above, unchanged. See `combatCardFace.ts`'s own header for the full argument.
 *
 * > **CORRECTION (maintainer requirement — spectators).** `combatCardFace()` no longer takes
 * > `side: CombatSide`; it takes `own: boolean` — *"is this side the local player's own placement"* —
 * > because `side === 'viewer'` was only a correct proxy for that when the local player is a
 * > participant. This file now derives `own` per slot as `slot.side === 'viewer' &&
 * > viewerBattleSide(state) !== null`, which is `false` on BOTH screen sides for a spectator
 * > (`viewerBattleSide` returns `null` for one) — so a spectator's right-side unplaced slots correctly
 * > render `'back'` under a redactable frame instead of the old code's unconditional `'empty'`. See
 * > `combatCardFace.ts`'s own header CORRECTION for the full argument; this file only supplies the
 * > `own` input, it does not re-derive the decision.
 * >
 * > The same CORRECTION also fixes a latent, related bug: `viewerId` used to be read straight off
 * > `state.viewer` (the local player's own id), which only coincides with "whoever owns the screen's
 * > right side" for a participant. For a spectator, `state.viewer` is the SPECTATOR's own id, not the
 * > attacker's — using it to resolve the right side's owning player (for card-back art / fallback
 * > colour) would show the spectator's own leader art on a card back that belongs to the attacker.
 * > `viewerId` is now resolved through `playerIdForSide(state, 'viewer')` (`state/combatModel.ts`,
 * > already used for `opponentId` below), which already carries the correct spectator fallback
 * > (`viewerBattleSide(s) ?? 'ATTACKER'`) and is a no-op change for every participant scenario, since
 * > `playerIdForSide(state, 'viewer') === state.viewer` whenever the viewer IS a participant.
 *
 * ## ⚠ CORRECTION (live smoke run + geometry retune — doc 03 §3.1's "CORRECTION 3")
 *
 * The first version of this file passed `<CardMarker>` only `position`, never `slot.half` — so a
 * placed card silently ignored `CARD_W`/the slot table and sized itself from `CardMarker`'s own
 * private `CARD_MARKER_WIDTH` (tuned for the build overlay's parked technology cards) instead,
 * while `EmptyCardOutline` below *did* use `slot.half`. An empty and a filled slot in the same
 * column rendered at different sizes, and the drop hit-test footprint matched neither — measured
 * live at 83×20px against a predicted 79×65px. Fixed by passing `<CardMarker>`'s new `width` prop
 * as `slot.half[0] * 2` on both call sites below — the exact quantity `EmptyCardOutline` already
 * computed its own rectangle from, so the two are now provably the same size (see this file's own
 * test: `CombatCardSlots.test.tsx`'s "an empty outline and a filled card at the same slot are
 * exactly the same size"). A second, independently-investigated hypothesis (a bug in the
 * texture-aspect path itself, `CardMarker.tsx`'s `height = width / aspect`) did NOT reproduce: fed
 * the actual on-disk combat-card dimensions (1354×2089), that formula computes `height/width ===
 * 1.5428`, matching `CARD_ASPECT` to four decimal places. See `CardMarker.tsx`'s own header for the
 * full note.
 *
 * ## Reuse, not reimplementation (H4)
 *
 * The quad is the extracted `<CardMarker>` (C.1) — kept, not forked: its texture-aspect derivation
 * and its `fallbackColor` degrade path (`textureUrl={null}` renders an untextured faction-coloured
 * quad, never a broken texture) are exactly what a card whose art doesn't resolve needs. Card art
 * comes from the ordinary `gameStore.catalog.cards[id].art`, exactly as `<Card>`/`StagingCanvas` do.
 * Card backs come from `state/cardBackArt.ts#cardBackArtFromHeroArt`, resolved from the OWNING
 * player's own `PlayerSummary.heroArt` (never the shared generic fallback unless that player is
 * itself unresolvable) — the same per-leader identity cue, and the same "resolve, then degrade,
 * never throw" two-step shape, `CombatHands.tsx` already uses for the opponent's hand backs.
 * `playerColor()` (`state/palette.ts`) tints an unresolved-art face-up card by its OWNING player's
 * faction colour, mirroring `buildModels.tsx`'s technology branch (`fallbackColor={color}`) rather
 * than a hand-picked hex.
 *
 * ## ⚠⚠ CORRECTION (post-G.2 live-review fix) — G.2's rotation missed the OUTLINE and the FOOTPRINT
 *
 * The maintainer, looking at the running app: *"The card slots for friendly combat cards are still
 * vertical!"* G.2 (below) rotated the FILLED card but left two things portrait: `EmptyCardOutline`
 * (this file) drew straight from `slot.position`/a local rectangle with no rotation at all, and
 * `combatSceneLayout.ts`'s `cardHalf` — the frozen (H7) slot table's own footprint — was never
 * revisited, exactly the "known, deliberate deferral" that section's own header used to record. A
 * viewer slot with nothing placed renders the (unrotated) outline; an opponent slot with nothing
 * placed renders a (rotated) card BACK instead (the honesty rule below), which is why the defect
 * showed on the friendly side only, and only once wave 2's fixture stopped pre-placing every card.
 *
 * Both are now fixed: `cardHalf` is landscape (`combatSceneLayout.ts`'s own CORRECTION on that line),
 * and `EmptyCardOutline` below is wrapped in the identical `<group position rotation={[0,
 * cardSpin(side), 0]}>` the filled card uses, built from the SAME `CARD_LOCAL_HALF` constant
 * (`combatCardGeometry.ts`) the filled card's own width now derives from — the outline and the filled
 * card are therefore provably coincident (same position, same rotation, same size), not merely
 * same-width as G.2's own test proved. See `CombatCardSlots.test.tsx`'s strengthened test and doc 10
 * §2.3's own CORRECTION for the full arithmetic.
 *
 * ## ⚠ CORRECTION (G.2, doc 10 §2.3/H8) — supersedes the "both sides use the same rotation" paragraph below
 *
 * The paragraph that used to live here (kept, struck through in spirit, replaced in fact) argued that
 * doc 05 §2 never asked for opposite facings, so no rotation at all was applied. **Doc 10 (wave 2,
 * item 3) does ask for it, explicitly**: *"left player: rotate 90 degrees right; right player: rotate
 * 90 degrees left"* — placed cards must lie HORIZONTALLY, not vertically, and the two sides must spin
 * opposite ways. `CardMarker.tsx`'s own header note pointing at the old paragraph is updated too.
 *
 * **H8, restated.** `<CardMarker>`'s own group is `rotation={[-Math.PI / 2, rotationY, 0]}` under
 * THREE's default XYZ Euler order, i.e. `v' = Rx(-90°) · Ry(rotationY) · v` — `rotationY` spins the
 * card while it is still a STANDING quad, BEFORE the flatten. C.1 measured that at 180° this mirrors
 * the face left-right instead of spinning it in the ground plane. So `rotationY` is the wrong tool
 * for an in-plane rotation; `CardMarker` is not touched (it is shared with `hud/build/buildModels.tsx`
 * and every prop it has ever gained defaults to today's behaviour — keep that contract). Instead, an
 * **outer** `<group position={…} rotation={[0, θ, 0]}>` wraps a `<CardMarker>` that receives no
 * `position` and no `rotationY`: the flatten happens first (inside `CardMarker`'s own group), and the
 * in-plane spin is applied to the already-flat quad from outside it, in world space.
 *
 * **`cardSpin(side)`, exported below, is θ.** Derived from `sideSign(side)` (frozen
 * `combatSceneLayout.ts`) as `-sideSign(side) * Math.PI / 2`, so it can never independently disagree
 * with the handedness the rest of the scene uses (a `sideSign` flip anywhere else automatically flips
 * this too). Concretely: `cardSpin('viewer') === -Math.PI / 2`, `cardSpin('opponent') === +Math.PI /
 * 2`.
 *
 * **Verified numerically, not assumed** (the exact trap H8 names — "a wrong sign gives an upside-down
 * card that still passes a naive test"). Built the real nested-group transform with the actual `three`
 * package (outer `Object3D` at `rotation.set(0, θ, 0)` wrapping an inner one at `rotation.set(-Math.PI
 * / 2, 0, 0)`, exactly this file's runtime shape) and read where the plane's local "top of texture"
 * direction (+Y locally) lands in world space after `updateMatrixWorld`:
 *
 * ```
 * θ = 0        -> world dir (0, 0, -1)   // today's "up-screen" pose (CardMarker's own header)
 * θ = +π/2     -> world dir (-1, 0, 0)   // top edge swings to world -X
 * θ = -π/2     -> world dir (+1, 0, 0)   // top edge swings to world +X
 * ```
 *
 * `sideSign`'s own doc comment pins `+1` = viewer = screen right (+X), `-1` = opponent = screen left
 * (-X). Reading the ask as *"the card's own top edge turns toward its owner"* (the only reading that
 * makes "rotate toward" a coherent instruction for both seats at once): the viewer's top edge must
 * land on +X, which the table above shows is `θ = -π/2`; the opponent's must land on -X, which is `θ
 * = +π/2`. That is exactly `-sideSign(side) * Math.PI / 2` for both sides — the formula and the
 * measurement agree.
 *
 * ⚠ **A companion prose sentence elsewhere in doc 10 §2.3 states the two concrete values the other way
 * around** ("`cardSpin(side)` returns `−π/2` for the **left** (opponent) side and `+π/2` for the
 * **right** (viewer) side") — that sentence contradicts its own formula in the very same paragraph
 * (`-sideSign(side) * Math.PI / 2`, which computes `opponent -> +π/2`, `viewer -> -π/2`, matching the
 * measurement above) and contradicts doc 10 §2.3's own "top edge turning toward its owner" reading.
 * **The code and the measurement win**; see this file's own `CORRECTION` in
 * `docs/agents/tasks/iteration8/10-milestones-wave-2.md` for the doc-side fix.
 *
 * ## ⚠⚠⚠ CORRECTION (Iteration 8, defect fix — "all cards need to be rotated 180 degrees") —
 * ## supersedes the sign in the four paragraphs above
 *
 * The geometry-only measurement above was self-consistent, and is kept in place rather than deleted
 * because the METHOD it demonstrates (build the real nested-group transform, read where a local axis
 * lands in world space) is still the right way to verify a rotation — it just measured the wrong
 * thing. It tracked where the quad's local **geometric** +Y axis lands, not which way the **printed
 * card art** faces once textured; those two only coincide if the texture is mapped the way the
 * measurement assumed, and the maintainer's live look at the running app shows it is not: every card
 * renders upside down under `θ = -sideSign(side) * π/2`.
 *
 * A 180° correction is always a sign flip, and that is the whole fix: `cardSpin(side)` (this file
 * imports it from `combatCardGeometry.ts`, which owns the change and its own header CORRECTION) is
 * now `+sideSign(side) * Math.PI / 2`, i.e. `cardSpin('viewer') === +Math.PI / 2`, `cardSpin('opponent')
 * === -Math.PI / 2` — every value above with the OLD sign is superseded by this block; do not
 * "correct" `combatCardGeometry.ts`'s literal back to match the stale prose above.
 *
 * ⚠ Nothing else about H8's shape changes: the outer-wrapper-carries-the-spin structure, `CardMarker`
 * receiving neither `position` nor `rotationY`, and — because a 180° turn does not change a
 * rectangle's footprint — `CARD_LOCAL_HALF` (`combatCardGeometry.ts`) and the frozen
 * `combatSceneLayout.ts`'s `cardHalf`/`sideHalfExtentX` are all unchanged. Only the sign this file's
 * wrapper `<group rotation={[0, cardSpin(side), 0]}>` reads moves.
 *
 * `CardMarker` receives no `position` and no `rotationY` from any call site below: both are the
 * wrapper's job now.
 *
 * ## Item 6 — the clipping fix (doc 10 §2.6)
 *
 * `CombatBackdrop`'s ground sits at exactly `y = 0`; a card's own group used to sit at `slot.position`
 * whose `y` is also `0` — two exactly coplanar meshes, so "clips through the ground" is z-fighting,
 * not overlap. `EmptyCardOutline` already lifts by `0.01` for the identical reason against the same
 * ground plane; `CARD_PLANE_LIFT` (exported below) is that same constant, reused by BOTH the filled
 * card's wrapper group and the empty outline, so the two can never drift into different sizes/heights
 * the way C.2's live-smoke defect did for width. `renderOrder` alone would leave the depth TEST
 * tied (it only reorders draws, not the test); `polygonOffset` would need the flag set on
 * `CardMarker`'s shared material too, which has no such coplanarity problem in the build overlay it's
 * also used by — the wrong place to add a rendering flag for a caller-specific fix.
 *
 * ## Item 4's trigger half (doc 10 §2.4) — hover/click drive `combatCardPreviewStore` (G.5)
 *
 * Each FACE-UP card's wrapper group gets `onPointerOver`/`onPointerOut` -> `setHovered(side, id)` and
 * `onClick` -> `toggleLocked(side, id)`. A card BACK has no identity to show — honouring the honesty
 * rule above, it gets no handler at all, not a disabled one. The store's own setters already no-op on
 * an unchanged value (G.5's `toBe` discipline), so a per-hover write here is safe; nothing here reads
 * the pointer in `useFrame`.
 *
 * ## ⚠⚠ CORRECTION (Iteration 9, milestone **B.6**, doc 02 §D.2/§4.7) — `redactable` re-sourced from
 * ## `useIsLiveMode()`, not `COMBAT_HOTSEAT`; resolved rows render no card slot at all
 *
 * Doc 02 §D.2, "Job 2 — is this state redactable": `COMBAT_HOTSEAT` decided whether an opponent's
 * `null` card slot renders as an empty outline (complete local state) or a card back (a redacted
 * frame) — but that conflates "which mode am I in" with "who may act," and `COMBAT_HOTSEAT` is staying
 * `true` (mock-only, renamed) rather than being flipped by this wave (X.1/X.2 own that flip, W5, after
 * this wave). The honest question is not "has the hot seat been turned off" but "did this `CombatState`
 * arrive over the wire" — `redactable = useIsLiveMode()` (`live/liveReact.ts`) answers that directly: a
 * wire-sourced frame is always potentially redacted, a fixture/mock frame never is, regardless of
 * `COMBAT_HOTSEAT`'s own value. `combatCardFace.ts`'s pure decision and its
 * `describe('THE HONESTY RULE — redactable state', …)` coverage are unchanged by this — only the
 * caller's source for the boolean moves.
 *
 * **A row in `resolvedRows` renders no card slot of either kind, on either side** (doc 02 §4.7's B.6
 * acceptance line). `resolveSkirmish` (mock) / a `ResolveSkirmish`-driven reseed (live) both clear the
 * row's cards without revealing them (this file's honesty-rule section above already explains why
 * `faceUp` is never a resolution signal) — showing an empty outline OR a card back for a resolved row
 * would both be lies of a kind (the row has no cards to place any more, full stop), so the check runs
 * BEFORE `combatCardFace` is ever consulted, the same "degrade before deciding a face" shape
 * `CombatSkirmishClickTargets.tsx`'s own `resolvedRows.includes(row)` gate already uses for the click
 * target.
 *
 * ## ⭐⭐ CORRECTION (Iteration 10 — maintainer: *"when skirmishes are resolved, the cards just
 * ## disappear; they should stay and be revealed for all players"*) — read with the honesty rule
 *
 * B.6's "a resolved row renders nothing" was the honest answer available at the time, and it is still
 * the honest answer **from the `CombatState` alone**: `BattleApplier.applySkirmishResolved`
 * (`rulesEngine/.../BattleApplier.java:221-238`, esp. `:233`) installs `CardPlacement.empty()` on
 * BOTH sides in the same fold, so the ids genuinely leave the game state and no `PlayerView` ever
 * carries them again. Nothing was being hidden — there was nothing left to show.
 *
 * The ids do survive, on the **event stream**: `RedactedEvent.SkirmishCardsRevealed(skirmishIndex,
 * SideResult attacker, SideResult defender)`, **unredacted for every viewer**
 * (`EventRedactor.java:239-241`/`:267-273` — *"`BTL-BG-150`: … is public to every viewer"*). So this
 * file now takes a SECOND, strictly read-only input: `useCurrentBattleSkirmishReveals()`
 * (`live/skirmishRevealLog.ts`), a pure derivation over `consoleStore.eventTail`, windowed to the
 * battle currently on screen. A row with a reveal renders **both sides' revealed cards, face-up, for
 * every viewer including a spectator** — which is what the maintainer asked for and what the engine's
 * own redaction policy already intends.
 *
 * ⚠⚠ **The log is a DISPLAY path and nothing else.** Per the plan's hazard: *"nothing from the log
 * may be an input to a gesture, a gate, a projection, or any store write but its own — specifically,
 * never write a revealed `CardId` back into `CombatState` to 'make the board show it.'"* So the
 * revealed id reaches exactly one place: `<CardMarker textureUrl>`. It is never written to
 * `combatStore`, never merged into `placement`, never passed to `combatCardFace()`, and — a
 * deliberate, conservative call — **not even into `combatCardPreviewStore`**: a revealed card gets no
 * `onPointerOver`/`onPointerOut`/`onClick` at all, the same "no handler at all, not a disabled one"
 * treatment a card back gets, so that the invariant *"the log writes to no store"* is literally true
 * rather than nearly true. `skirmishRevealLog.test.ts`'s guard block pins the whole restriction by
 * scanning `src/**`.
 *
 * ⚠ **Why this does not weaken the honesty rule.** A *revealed* card and a *hidden* card are
 * different facts, and the reveal branch is reached only when the SERVER SAID SO — the branch's
 * trigger is the presence of a `SkirmishCardsRevealed` event for this row, never an inference from a
 * `null` id, a `faceUp` flag, or a `resolvedRows` entry. A row with no such event takes the
 * pre-existing `combatCardFace()` path **byte-identically**, in both regimes, on both sides,
 * including every unplayed and every redacted slot: this milestone adds a branch, it does not
 * re-tune the old one. And the reveal branch cannot unhide a merely-unplayed card either — a side
 * that placed no reinforcement carries `reinforcement: null` in the event itself, and that slot
 * renders nothing.
 *
 * ⚠ **Ordering.** The reveal check runs BEFORE the `resolvedRows` gate, deliberately. `resolvedRows`
 * is DERIVED client-side (`live/projection/projectBattle.ts:570-586`) and returns `[]` outright for a
 * spectator (*"both sides redacted, cannot tell"*), so gating the reveal on it would have shown the
 * revealed cards to participants and denied them to the very spectators the maintainer's "all
 * players" names. The reveal is the stronger fact and wins. In **mock mode** the hook returns an
 * empty map by construction (no event stream — see `skirmishRevealLog.ts`'s header), so every
 * pre-existing mock path, `resolvedRows` included, is untouched.
 *
 * ## ⭐⭐⭐ CORRECTION (this task, maintainer requirement — "return a placed combat card to hand, or
 * ## to another slot, when not yet confirmed") — the drag SOURCE this file was missing
 *
 * `CombatDragPayload`'s card variant has declared `from: {kind:'hand'} | {kind:'slot'; row; slot}`
 * since the skeleton, and `combatDrop.ts`'s `resolveCombatRelease` already produced a `returnCard`
 * kind for it; `CombatDragContext.tsx` already routed that to `submitCombatUnplaceCard`. What was
 * missing — confirmed by reading this file before touching it — is that a PLACED card had no
 * `onPointerDown` at all: `faceUpCard` built only `onPointerOver`/`onPointerOut`/`onClick`. This
 * file now also builds the drag source, so the `{kind:'slot',...}` arm finally gets constructed.
 * See `combatDrop.ts`'s own header CORRECTION for the full engine-cited argument behind the
 * move-to-another-slot mechanism (structurally two commands, honestly two gestures), the same-slot
 * no-op, and why `candidateSlotsFor`'s card branch needed no change.
 *
 * **Gating ("when not yet confirmed"), NOT a step check.** `combatDrop.ts`'s new
 * `combatCardUnplaceLegal` (live, selects from `useLiveStore((s) => s.legal)` via the already-
 * exported `matchUnplaceCombatCard`) and `combatCardUnplaceOpen` (mock, the narrower state-based
 * half — `decideUnplaceCombatCard` is NOT admitted during a `RESOLVE_SKIRMISHES` Cancel-replacement
 * the way a new placement is, a real engine asymmetry, see that file's header) are the two halves
 * this file combines with `own` (viewer's own side, never a spectator), "not drawn from the deck"
 * (`placement.standardFromDeck` — `BattleDecider.java:1112-1115` refuses an unplace of one outright),
 * and simply being in this branch at all (which already excludes a revealed or resolved row — both
 * `return` earlier in the `.map()`).
 *
 * **Only the viewer's own cards, never the opponent's, never a spectator.** `draggable` is computed
 * from `own`, which is already `false` on the opponent's slot always, and `false` on BOTH slots for
 * a spectator (`isParticipant` from `viewerBattleSide(s) !== null`) — the same predicate this file
 * already uses for the honesty rule, reused rather than re-derived.
 *
 * **Separating drag from the preview's click.** `CardSlotMarker` now takes a fourth, independently-
 * optional handler, `onPointerDown`, alongside the pre-existing `onPointerOver`/`onPointerOut`/
 * `onClick` — see that component's own header for the mechanism: a genuine drag (the pointer moves
 * before release) never synthesizes a native `click`, so attaching `onPointerDown` for the drag next
 * to `onClick` for the lock never produces a spurious lock, and a stationary click still locks
 * exactly as before. This mirrors `scene/map/tokens/BaseMarker.tsx`'s own `onPointerDown` (drag) +
 * `Planet.tsx`'s `onClick` (destroy chooser) coexisting on one element — an established pattern in
 * this codebase, not a new invention.
 *
 * ## ⭐⭐⭐ CORRECTION (this task, mid-task maintainer requirement — "when a skirmish is resolved,
 * ## the combat cards in that skirmish are no longer hoverable/clickable — they should still be")
 *
 * Reverses one clause of the Iteration 10 reveal work above: a REVEALED card now gets the SAME
 * `previewable: true` every other face-up card gets (hover previews, click locks), via the same
 * `faceUpCard` helper — see that function's own doc comment for why this does not weaken
 * `skirmishRevealLog.ts`'s guard test. **It is still never draggable** — `draggable: false` is
 * passed explicitly at the reveal call site, unconditionally: a resolved row's cards are spent, and
 * the server offers no command for one, so this stays true regardless of whose side it is on or
 * whether the viewer is a participant.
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
import { CardMarker } from '../common/CardMarker'
import { combatCardFace } from './combatCardFace'
import { useCombatCardPreviewStore } from './combatCardPreviewStore'
import { CARD_LOCAL_HALF, CARD_PLANE_LIFT, cardSpin } from './combatCardGeometry'
// [Iteration 9, B.6 — doc 02 §D.2] `redactable` is sourced from `useIsLiveMode()`, not
// `COMBAT_HOTSEAT` — see this file's header CORRECTION.
import { useIsLiveMode } from '../../live/liveReact'
// [Iteration 10] The revealed-card display path — READ ONLY, renderer-only. See this file's header
// CORRECTION and `skirmishRevealLog.ts`'s own header for the hazard this import sits under.
import { useCurrentBattleSkirmishReveals } from '../../live/skirmishRevealLog'
import type { SkirmishReveal } from '../../live/skirmishRevealLog'
// [This task] The placed-slot display path — READ ONLY, renderer-only, same shape as the reveal
// path above. See this file's header CORRECTION and `combatCardPlacementLog.ts`'s own header for
// the wire evidence and the hazard this import sits under.
import { isCardPlaced, useCurrentBattleCardPlacements } from '../../live/combatCardPlacementLog'
import type { EngineCardSlot } from '../../live/combatCardPlacementLog'
// [This task] The drag SOURCE for a placed card — `useCombatDrag()` is no-op-safe outside a
// provider (`combatDragApi.ts`'s own header), the same seam `CombatHands.tsx`'s hand-card drag
// source already uses.
import { useCombatDrag } from './combatDragApi'
// [This task] Live mode's draggability half — `useLiveStore((s) => s.legal)` read here (the render
// site), never inside `combatDrop.ts` (which stays a pure "data in, data out" module — see that
// file's own header CORRECTION for why this store read belongs here and not there).
import { useLiveStore } from '../../live/liveStore'
// [This task] `combatCardPlacementSide` is ALSO the source of `concealOwn` — see this file's header
// CORRECTION. Already this file's neighbour import (`CombatHands.tsx` reads it the same way, through
// the same `useCombatStore((s) => combatCardPlacementSide(s) === 'viewer')` shape).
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

/** Transient-only tint: `<CardMarker fallbackColor>` is what a card slot shows for the instant
 *  before its real texture (art or back) resolves, or — degenerately — if that texture never does.
 *  A neutral, faction-agnostic grey rather than a guessed hex, kept separate from the per-owner
 *  `playerColor()` tint used for a face-up card's OWN degrade (see the header's H4 note). */
const COMBAT_CARD_NEUTRAL_FALLBACK = '#3a3f4d'

/** The dashed empty-slot outline's colour and dash rhythm. Deliberately translucent (`opacity`
 *  below 1, no `alphaTest`) — doc 08 §5.3's trap is `transparent` combined with a hard `alphaTest`,
 *  which discards fragments outright; this material only ever sets `transparent`, never
 *  `alphaTest`, so it stays merely faint, not invisible. */
const EMPTY_CARD_OUTLINE_COLOR = '#f4f1ea'
const EMPTY_CARD_OUTLINE_OPACITY = 0.55
const EMPTY_CARD_OUTLINE_DASH = 0.08
const EMPTY_CARD_OUTLINE_GAP = 0.06

/**
 * A dashed rectangle lying flat on the ground at `position`, sized from `CARD_LOCAL_HALF`
 * (`combatCardGeometry.ts`) — never a hand-picked size, so a retune of `CARD_W`/`CARD_ASPECT` in
 * `combatSceneLayout.ts` resizes this outline automatically.
 *
 * ⚠ **CORRECTION (post-G.2 live-review fix, H8-shaped).** This used to draw its rectangle directly
 * from `slot.half` with NO wrapper rotation — the exact defect the maintainer found live ("still
 * vertical"). `slot.half` is now the card's POST-rotation WORLD footprint (`combatSceneLayout.ts`'s
 * own CORRECTION), so drawing from it unrotated would in fact be doubly wrong today. Instead this
 * mirrors `CardSlotMarker` below exactly: the LOCAL (pre-rotation) rectangle is built from the SAME
 * `CARD_LOCAL_HALF` the filled card's width derives from, and an OUTER `<group position rotation={[0,
 * cardSpin(side), 0]}>` — never `slot.half` — carries it to the slot's real, landscape footprint. That
 * is what makes the two **provably coincident**: same position, same rotation, same size, derived
 * from the same two constants rather than independently re-derived (H8's own trap: "a wrong sign
 * gives an upside-down card that still passes a naive test" applies just as much to an outline that
 * silently never rotates at all).
 *
 * `THREE.LineDashedMaterial` needs a per-vertex `lineDistance` attribute, which `THREE.Line`'s own
 * `computeLineDistances()` normally supplies — but that is an INSTANCE method on a mounted
 * `Line`/`LineSegments` object, reachable only through a ref into a real R3F reconciler. This file
 * (like every other combat-scene file with no `@react-three/fiber` hooks of its own —
 * `CardMarker.tsx`, `CombatBackdrop.tsx`) must stay mountable through PLAIN `react-dom` too, where a
 * ref onto a `<lineSegments>` intrinsic resolves to a generic DOM node with no such method
 * (`CombatCardSlots.test.tsx` mounts it exactly that way, the same trick `CardMarker.test.tsx`/
 * `CombatBackdrop.test.tsx` already established). So the distances are computed by hand, in the
 * `useMemo` below, mirroring `Line.computeLineDistances()`'s own algorithm (cumulative distance
 * between consecutive vertices) rather than calling it on an object that may not exist yet.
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

    // Hand-computed cumulative per-vertex distance — see this function's header for why this
    // can't be `line.computeLineDistances()` on a ref.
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
 * units, applied here to a skirmish's two card placements instead. Not itself in `combatModel.ts`
 * (A.1's file, which exports no card-placement resolver), so this is a small local port of the same
 * spectator rule, parameterised on the already-resolved `rightBattleSide` so it isn't recomputed
 * per slot.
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
 * [Iteration 10] Which REVEALED card id belongs in one slot — the same engine-axis-to-screen-axis
 * bridge `cardsBySide` above applies to a `CombatSkirmish`, applied to a `SkirmishReveal` from the
 * event log instead (its `attacker`/`defender` are on the ENGINE axis, exactly as the wire's are).
 *
 * `null` means *"this side placed no reinforcement"* — an honest absence carried by the event
 * itself (`RedactedEvent.SkirmishCardsRevealed.SideResult.reinforcement` is an `Optional<CardId>`),
 * not an inference from a redacted `null`. `standard` is never `null`: `BTL-BG-100` requires one in
 * every skirmish that reaches resolution, and the wire component is a bare `CardId`.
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
 * [This task] The same engine-axis-to-screen-axis bridge `cardsBySide`/`revealedCardId` above apply,
 * ported to `combatCardPlacementLog.ts`'s keying — its map is keyed on the ENGINE `CombatBattleSide`
 * ('ATTACKER'/'DEFENDER'), exactly as the event log itself is, never on the screen's `CombatSide`.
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
 * receives NEITHER `position` NOR `rotationY` — both are this wrapper's job now. `onPointerOver`/
 * `onPointerOut`/`onClick` are optional so a card BACK (rendered by the same helper, see the two call
 * sites below) can be mounted with none of the three — "no handler at all, not a disabled one," the
 * honesty rule's own phrasing applied to the preview trigger.
 *
 * [This task] `onPointerDown` is the fourth, independently-optional handler — the drag SOURCE for a
 * placed card the viewer may currently pick up. It coexists with `onClick` the same way
 * `scene/map/tokens/BaseMarker.tsx`'s own `onPointerDown` (drag) + `Planet.tsx`'s `onClick` (destroy
 * chooser) already do on one element: *"a plain click still reaches `onClick` because that's a
 * distinct DOM `click` event, not synthesized from this drag machinery."* A real drag (pointer moves
 * away before release) never fires a native `click`; a stationary press-and-release does, regardless
 * of whether `onPointerDown` is also attached — so no threshold/flag bookkeeping is needed here, only
 * in `CombatCardSlots`'s own choice of when to pass each handler (`faceUpCard`'s own comment).
 */
/** No-op fallback for `useLongPressHover`'s required callbacks when this marker isn't
 *  `previewable` — the hook itself must still be called unconditionally (rules of hooks), but its
 *  handlers are then never wired onto the group below, so these are never invoked either. */
function noopThreeEvent(): void {}

function CardSlotMarker({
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
  // [Iteration 13, M5] `previewable` mirrors `faceUpCard`'s own flag: a marker with no
  // `onPointerOver`/`onPointerOut` (an empty outline or a card back) has nothing for a long press
  // to gate, so it gets none of this hook's handlers either — "no handler at all, not a disabled
  // one", the same contract this file already applies to `onPointerDown`.
  const previewable = onPointerOver !== undefined || onPointerOut !== undefined
  const longPress = useLongPressHover<ThreeEvent<PointerEvent>>({
    onHoverStart: onPointerOver ?? noopThreeEvent,
    onHoverEnd: onPointerOut ?? noopThreeEvent,
  })
  // Composed, not replaced: `onPointerDown` above is the pre-existing drag source (when
  // `draggable`), and it stays the ONLY thing that runs for a mouse or for a draggable-but-not-
  // previewable marker — `longPress.onPointerDown` is itself a no-op for `pointerType === 'mouse'`
  // and does nothing when not `previewable` (its own `onHoverStart`/`onHoverEnd` are the no-ops
  // above), so composing it here never changes the pre-existing drag-start behaviour.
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
      <CardMarker textureUrl={textureUrl} fallbackColor={fallbackColor} width={width} />
    </group>
  )
}

export function CombatCardSlots({ table }: CombatCardSlotsProps) {
  const skirmishes = useCombatStore((s) => s.skirmishes)
  // [Iteration 9, B.6] A resolved row renders no card slot of either kind — see this file's header
  // CORRECTION. Read once, checked per slot below (`CombatSkirmishClickTargets.tsx`'s own
  // `resolvedRows.includes(row)` gate is the precedent for this shape).
  const resolvedRows = useCombatStore((s) => s.resolvedRows)
  // [Iteration 9, B.6] `redactable`'s source — see this file's header CORRECTION. A reactive
  // subscription (not a plain function call): a mode change must re-render this component.
  const live = useIsLiveMode()
  // [Iteration 10] The revealed-card display path. READ ONLY: this map's ids reach `<CardMarker
  // textureUrl>` and nothing else — never `combatStore`, never `placement`, never
  // `combatCardFace()`, never `combatCardPreviewStore`. See this file's header CORRECTION.
  const reveals = useCurrentBattleSkirmishReveals()
  // [This task] The placed-slot display path. READ ONLY: this map's booleans reach exactly one
  // place — `combatCardFace()`'s `placed` parameter — and nothing else. See this file's header
  // CORRECTION and `combatCardPlacementLog.ts`'s own header for the wire evidence and the hazard.
  const cardPlacements = useCurrentBattleCardPlacements()
  // CORRECTION (spectators): resolved through `playerIdForSide`, not a raw `s.viewer` read — see
  // this file's header CORRECTION. Identical value to before for every participant.
  const viewerId = useCombatStore((s) => playerIdForSide(s, 'viewer'))
  const rightBattleSide = useCombatStore((s) => viewerBattleSide(s) ?? 'ATTACKER')
  // `false` for a spectator (`viewerBattleSide` returns `null`), which is what makes `own` below
  // correctly `false` on BOTH screen sides for them — see this file's header CORRECTION.
  const isParticipant = useCombatStore((s) => viewerBattleSide(s) !== null)
  const opponentId = useCombatStore((s) => playerIdForSide(s, 'opponent'))
  const catalogCards = useGameStore((s) => s.catalog.cards)
  const players = useGameStore((s) => s.players)
  const setHovered = useCombatCardPreviewStore((s) => s.setHovered)
  const toggleLocked = useCombatCardPreviewStore((s) => s.toggleLocked)
  // [This task] The drag source. `startDrag` is no-op-safe outside a `<CombatDragProvider>` — see
  // `combatDragApi.ts`'s own header.
  const { startDrag } = useCombatDrag()
  // [This task] Live mode's draggability half — see `combatDrop.ts`'s `combatCardUnplaceLegal` doc
  // comment for why this store read lives here and not there. `null` before the first legal fetch,
  // which `combatCardUnplaceLegal` already treats as "nothing draggable."
  const legal = useLiveStore((s) => s.legal)
  // [This task] Mock mode's draggability half — see `combatDrop.ts`'s `combatCardUnplaceOpen` doc
  // comment for why this is narrower than `combatCardPlacementSide`. A reactive subscription so a
  // step/awaiting change re-renders this component, exactly like every other `useCombatStore` read
  // above.
  const mockUnplaceOpen = useCombatStore((s) => combatCardUnplaceOpen(s))
  // [This task] ⭐⭐ "After confirming card placement, the own cards should flip on the backside …
  // until the skirmish is resolved." `concealOwn` is simply "the viewer's own card-placement window
  // is not open" — `combatCardPlacementSide` (`combatDrop.ts`, ported from
  // `BattleDecider.currentCardPlacementContext`, `BattleDecider.java:2661-2697`) already answers that
  // for BOTH windows the engine has: the ordinary step-6 turn and the step-7 Cancel-replacement. A
  // primitive boolean read straight off the selector (H3-safe, no allocation), and a reactive one so
  // a confirm re-renders this component — the same shape `CombatHands.tsx:961` already uses for the
  // hand's own drag gate. See `combatCardFace.ts`'s header CORRECTION for why this predicate rather
  // than a step enumeration, and why "until the skirmish is resolved" needs nothing here: the reveal
  // and `resolvedRows` branches below both return BEFORE `combatCardFace` is consulted.
  const concealOwn = useCombatStore((s) => combatCardPlacementSide(s) !== 'viewer')

  const playerById = useMemo(
    () => new Map<string, PlayerSummary>(players.map((p) => [p.id as string, p])),
    [players],
  )

  // [Iteration 10] The predicate is a TYPE predicate now (it was a plain boolean) so `slot.kind` is
  // narrowed to the two card kinds for the rest of this component — `revealedCardId` below picks a
  // `SideResult` component from it and must not be handed a `'frontline'`. Purely a typing change:
  // the runtime filter is character-for-character the same test it always was.
  const cardSlots = useMemo(
    () =>
      table.slots.filter(
        (slot): slot is CombatSlot & { kind: 'standardCard' | 'reinforcementCard' } =>
          slot.kind === 'standardCard' || slot.kind === 'reinforcementCard',
      ),
    [table],
  )

  /**
   * A face-up card at `slot`, with the owning player's colour as `<CardMarker>`'s degrade tint.
   *
   * `previewable` is the item-4 preview trigger (hover/click, driving `combatCardPreviewStore`):
   * `true` for both a card the viewer placed/can see through the ordinary `combatCardFace()` path
   * AND — per this task's own maintainer requirement — a REVEALED card on a resolved row, which now
   * previews exactly like any other face-up card. Passing the revealed id into
   * `combatCardPreviewStore` here does not weaken the reveal-log guard
   * (`skirmishRevealLog.test.ts`'s `describe('⚠⚠ THE GUARD …')`): that guard pins WHO may import
   * `skirmishRevealLog.ts` (exactly this file, and it still does) and that no store WRITE happens
   * inside that module or its forbidden list (`combatStore`, `projectBattle`, `combatCardFace`, …,
   * none of which gain a reveal-log mention here either). `combatCardPreviewStore` is CLIENT-LOCAL
   * UI STATE — which card the pointer is over / which is locked open — never battle/game state, a
   * gesture input, a gate, or a projection; feeding it a revealed id is exactly the same class of
   * write this file already made for every OTHER face-up card, just now including the revealed ones
   * too. See this file's header CORRECTION for the full argument.
   *
   * `draggable` is the NEW, independent drag-source trigger (this task): `true` only for the
   * viewer's own, currently-unplaceable-back-to-hand card (never a REVEALED card — a resolved row's
   * cards represent something the game has already spent, and the server offers no command for one;
   * never the opponent's side; never for a spectator). The two flags are deliberately SEPARATE
   * parameters, not one "interactive" bit, because a revealed card is now previewable-but-not-
   * draggable — a combination the old single boolean could not express.
   */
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
    // [This task] The drag source, built only when `opts.draggable` — a card that may not be
    // dragged gets no `onPointerDown` at all, not a disabled one (`CardSlotMarker`'s own header, the
    // same "no handler, not a disabled one" contract every other combat drag source follows). `from`
    // is the slot-origin arm `CombatCardDragPayload.from` has carried since the skeleton but nothing
    // constructed until this task (`combatDrop.ts`'s header CORRECTION).
    const handlePointerDown = opts.draggable
      ? (e: ThreeEvent<PointerEvent>) => {
          // Stops this press from also reaching a camera pan / ancestor handler — the same guard
          // `PlacedUnitGroup`/`BaseMarker` use for their own drag-source `onPointerDown`s. It does
          // NOT stop the browser's native `click` from firing on THIS element later if the pointer
          // never actually moves — see `CardSlotMarker`'s own header for why the two coexist.
          e.stopPropagation()
          const payload: CombatCardDragPayload = {
            kind: 'combatCard',
            cardId: id,
            from: { kind: 'slot', row: slot.row, slot: slot.kind === 'standardCard' ? 'standard' : 'reinforcement' },
            art,
            color: fallbackColor,
          }
          startDrag(payload, e.nativeEvent.clientX, e.nativeEvent.clientY)
        }
      : undefined
    return (
      <CardSlotMarker
        key={slot.id}
        position={slot.position}
        side={slot.side}
        textureUrl={art}
        fallbackColor={fallbackColor}
        // Sized from the SAME `CARD_LOCAL_HALF` `EmptyCardOutline` builds its own local rectangle
        // from (post-G.2 live-review fix; see this file's header CORRECTION). `slot.half[0] * 2` is
        // NOT the right quantity here any more: after `combatSceneLayout.ts`'s footprint fix,
        // `slot.half` is the card's POST-rotation WORLD extent, not the LOCAL width `CardMarker`
        // needs before the outer `cardSpin` wrapper rotates it into place.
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

        // [Iteration 10] ⭐⭐ THE REVEAL BRANCH — see this file's header CORRECTION.
        //
        // The trigger is the PRESENCE of a `SkirmishCardsRevealed` event for this row in the
        // current battle's window — the server telling every viewer what these cards were — never
        // an inference from a `null` id, a `faceUp` flag or a `resolvedRows` entry. It runs FIRST,
        // ahead of the `resolvedRows` gate, because `resolvedRows` is derived client-side and is
        // empty for a spectator by construction (`projectBattle.ts:571`), and the maintainer asked
        // for "all players". A row with no reveal falls straight through to the pre-existing
        // `combatCardFace()` path, byte-identically.
        const reveal = reveals.get(slot.row)
        if (reveal) {
          const revealedId = revealedCardId(reveal, rightBattleSide, slot.side, slot.kind)
          // A side that placed no reinforcement: the event says so itself. Nothing to draw — an
          // outline here would invite a placement into a skirmish that is over.
          if (revealedId === null) return null
          // [This task] Reversed per the maintainer: "resolved skirmish cards should still be
          // hoverable/clickable." Previewable, never draggable — a resolved row's cards are spent;
          // the server offers no command for one. See `faceUpCard`'s own doc comment for the guard
          // argument.
          return faceUpCard(slot, revealedId, { previewable: true, draggable: false })
        }

        // [Iteration 9, B.6] A resolved row has no cards to place any more, on either side — see
        // this file's header CORRECTION. Checked BEFORE `combatCardFace` so a resolved row's slots
        // never render an empty outline or a stale-looking back.
        if (resolvedRows.includes(slot.row)) return null

        const placement = cardsBySide(rightBattleSide, skirmish)[slot.side]
        const slotCardId = slot.kind === 'standardCard' ? placement.standard : placement.reinforcement
        // The honesty rule's premise (combatCardFace.ts's header CORRECTION): whether `null`
        // unambiguously means "not placed" depends on whether this `CombatState` could have arrived
        // already-redacted over the wire — see this file's header CORRECTION for why that is
        // `useIsLiveMode()`, not `COMBAT_HOTSEAT`.
        const redactable = live
        // `own`: is THIS side the local player's own placement? Only ever true on the screen's
        // 'viewer' slot, and only for a participant — `false` on BOTH slots for a spectator. See
        // this file's header CORRECTION for why this replaced a raw `slot.side === 'viewer'` check.
        const own = slot.side === 'viewer' && isParticipant
        // [This task] Whether the event log confirms a card sits in THIS exact slot, independent of
        // `slotCardId` — the fact `combatCardFace()`'s `placed` parameter needs to tell "not placed"
        // from "placed but redacted" honestly. See this file's header CORRECTION.
        const placed = isCardPlaced(
          cardPlacements,
          slot.row,
          engineSideFor(rightBattleSide, slot.side),
          engineSlotFor(slot.kind),
        )
        const face = combatCardFace(
          own,
          slotCardId,
          placement.faceUp,
          redactable,
          placed,
          concealOwn,
        )

        if (face === 'empty') {
          return <EmptyCardOutline key={slot.id} position={slot.position} side={slot.side} />
        }

        if (face === 'back') {
          const ownerId = slot.side === 'viewer' ? viewerId : opponentId
          const ownerPlayer = playerById.get(ownerId)
          // A card back has no identity to show — no onPointerOver/onPointerOut/onClick at all (item
          // 4's trigger half is face-up cards only, see this file's header).
          //
          // [This task] This branch is now reachable for the VIEWER'S OWN slot too, once they have
          // confirmed their placement (`concealOwn`) — `ownerId` above already resolves to `viewerId`
          // for `slot.side === 'viewer'`, so an own back correctly wears the viewer's own leader art,
          // not the opponent's. Nothing else here needed to change: a concealed own card has no legal
          // unplace command behind it either, so the "no handler at all" rule costs the player no
          // affordance they would otherwise have had.
          return (
            <CardSlotMarker
              key={slot.id}
              position={slot.position}
              side={slot.side}
              textureUrl={cardBackArtFromHeroArt(ownerPlayer?.heroArt)}
              fallbackColor={COMBAT_CARD_NEUTRAL_FALLBACK}
              // See `faceUpCard`'s own `width` comment — the same `CARD_LOCAL_HALF`-derived
              // quantity, so a back, a face and an outline are provably the same size.
              width={CARD_LOCAL_HALF[0] * 2}
            />
          )
        }

        // face === 'faceUp' — combatCardFace only ever returns this when `slotCardId` resolves.
        if (slotCardId === null) return null // unreachable per combatCardFace's own contract
        // [This task] Draggable only for the viewer's OWN placement (`own` is `false` on both sides
        // for a spectator, and always `false` for the opponent's slot — "only the viewer's own
        // cards", this file's header CORRECTION), a card not drawn from the deck (`BattleDecider
        // .java:1112-1115` — `UnplaceCombatCard` refuses one outright), and the mode-appropriate
        // "may I unplace RIGHT NOW" answer: `combatCardUnplaceLegal` (live, selects from `legal`) or
        // `mockUnplaceOpen` (mock, `combatCardUnplaceOpen`'s state-based half). Reaching this branch
        // at all already guarantees the row is neither revealed nor resolved (both return earlier).
        const cardSlotName: 'standard' | 'reinforcement' =
          slot.kind === 'standardCard' ? 'standard' : 'reinforcement'
        const deckDrawnStandard = slot.kind === 'standardCard' && placement.standardFromDeck
        const draggable =
          own &&
          !deckDrawnStandard &&
          (live ? combatCardUnplaceLegal(legal, slot.row, cardSlotName) : mockUnplaceOpen)
        return faceUpCard(slot, slotCardId, { previewable: true, draggable })
      })}
    </>
  )
}
