# 01 — The projection, the commands, and the legality rule

**Everything measured here was read at plan time from:** `rulesEngine` HEAD `7794f23` on `main`
(the same checkout iteration 8 wave 2 read, so its citations still resolve); `../ui-console` on
`main`, clean; `../server` on `main`; and `ui-browser` on `iteration8` at 205 files / 4184 tests.
**Read-only; nothing in any sibling was modified.** Where a claim is a hypothesis rather than a
measurement, it says so.

---

## §A — `live/projection/projectBattle.ts`

### A.1 Signature, placement, and the boundary problem

```ts
// src/live/projection/projectBattle.ts — pure, total, no React, no I/O, no store access
// (the contract projectView.ts:1-15 states for the whole directory).
export function projectBattle(
  wire: WirePlayerView,
  catalog: Catalog,          // the ui-shaped catalog, for UnitDef.assist and Race
): BattleProjection | null

export interface BattleProjection {
  /** The `CombatState` minus `open` — `openCombat` forces `open: true` itself. */
  state: Omit<CombatState, 'open'>
  /** Reverse lookups the command bridge needs. Merged into `ProjectionIndex` (§A.9). */
  index: BattleProjectionIndex
}
```

Returns `null` when `topFrame(wire)` is not a `BattleFrame` — the exact shape
`setupFrameFlow.ts:34`'s `setupFrameInfo` already has, and the reason §E's observer can be one
`useEffect` with no separate "is there a battle" predicate.

> **⚠ CORRECTION to doc 01 §5.** It says the `BattleFrame` is *"reachable with
> `findFrame(view, 'BattleFrame')`"*. Use **`topFrame`**, not `findFrame`.
> `Rejection.CannotDestroyDuringBattle` (`Rejection.java:692-695`) exists precisely because a
> `BattleFrame` can sit *below* the top of the stack while something else is open, and every one of
> the engine's own battle guards keys on position 0 — `BattleDecider.currentBattleFrame`
> (`BattleDecider.java:2599-2603`) and `LegalCommandGenerator.openBattleFrame` (`:1669-1675`) both
> test `stack.get(0) instanceof Frame.BattleFrame`. `findFrame` would open the viewport for a battle
> that is not the thing currently being asked about. The console panel already gets this right
> (`src/console/screenSelection.ts:33` — *"whenever the **top** frame is a `BattleFrame`"*).

**The boundary problem, and its fix.** `projectBattle` cannot name `CombatState` today —
`src/live/importBoundary.test.ts:94` forbids `live/** → hud/**` per import specifier, and
`CombatState` is declared in `src/hud/combat/combatTypes.ts`. **README E1** is the fix: move the
eight wire-shaped declarations to `src/state/combatTypes.ts` and re-export them from the old path.
`classify()` (`importBoundary.test.ts:63`) returns `'state'` for a `../../state/*` specifier, and
`'state'` is on the allowed list — `live/** → state/**` is already an edge this repo uses.

### A.2 The field map

`CombatState` has 14 fields today and gains two (§A.11), for 16. **Seven are a direct copy. Six
need real work — a mapping, a padding, a filter, a port, an expansion — and every one of them is
somewhere a naive `frame.x` assignment compiles, passes the unit suite, and is wrong in the live
app.** They are flagged ⚠ below and each has its own subsection.

| `CombatState` field | Source | Notes |
|---|---|---|
| `open` | **not projected** | The observer sets it (§E). `openCombat` forces `true`. |
| `step` | `frame.step` | Identical nine-value union; `combatTypes.ts:75-84` vs `enums.ts:49-58`. Verified member-for-member, no drift. |
| `awaiting` | `frame.awaiting` | Copy verbatim, **including when stale** (§A.7). |
| `planetId` | **`engineToUiPlanetId(frame.planet)`** | ⚠ Not a straight copy — see §A.3. |
| `areaIndex` | `frame.areaIndex` | 0-based on both sides; the header adds 1 at the render site. |
| `attacker` / `defender` | `frame.attacker` / `frame.defender` | `PlayerId` is a bare string on both sides. |
| `skirmishes` | `frame.skirmishes`, mapped + **padded** | ⚠ Two derivations — §A.4 and §A.5. |
| `viewer` | **`wire.player`** | `PlayerView.player`, `view.ts:347`. DEVIATION 2 stays; it is just re-sourced. |
| `units` | `wire.state.units`, filtered to the contested area | §A.6. |
| `staging` | ported `BattleQuery.unassignedSupportCandidates` | §A.6. |
| `hands.viewer` | `wire.state.players[wire.player].hand` | Already a `CardId[]` of combat cards. The opponent's `hand` arrives as `[]` (`PlayerView.java:158`). ⚠ **CORRECTION (a later, cross-cutting task):** this is `wire.player`'s OWN hand — correct for a participant (`wire.player` IS the battle's viewer-side owner), but for a **spectator** `wire.player` is neither `frame.attacker` nor `frame.defender`, so this is the spectator's own real hand from elsewhere in the game, not a battle-scoped quantity. `hud/combat/CombatHands.tsx` (not this file) is where that gets handled: a spectator renders this array's `.length` as backs, never its ids as `<Card>` faces. Flagged, not fixed here — a real battle-scoped right-side hand SIZE for a spectator would need a new field this projection doesn't emit. |
| `hands.opponentCount` | `mapGet(wire.handSizes, opponentId)` | ⚠ `handSizes` **omits the viewer's own entry** (`PlayerView.java:264-272`) — harmless here, we only want the opponent's, but do not reuse this read for the viewer. |
| `hands.opponent` | **deleted** | README E7. ⚠ **CORRECTION (a later, cross-cutting task): already deleted, ahead of X.1, by a maintainer requirement unrelated to README E7's wire argument** — see `state/combatTypes.ts`'s own header CORRECTION. This row's original reasoning (README E7: a real server never sends it) still holds and is now moot rather than wrong. |
| `modules` | `wire.state.players[x].moduleCounts` | §A.8. |
| `resolvedRows` | ported `BattleQuery.isSkirmishResolved` | ⚠ **Kept, not deleted** — §A.5. |
| `pendingDecision` **(new)** | `frame.pending !== null` | ⚠ Required, not optional — §C.5's stall. |
| `mustPlayCardsFirstFaceUp` **(new)** | `frame.mustPlayCardsFirstFaceUp` | Replaces `COMBAT_STEP6_FIRST_PLACER`; needed by the **mock** `confirmPhase` only (§A.11). |

> ### ⚠ CORRECTION (A.1, as built) — the two new fields cannot live on `CombatState` yet.
>
> The table lists `pendingDecision` and `mustPlayCardsFirstFaceUp` as `CombatState` fields, but
> `src/state/combatTypes.ts` gains them only in **X.1**, and doc 02 §4.1 is explicit that *"no third
> milestone touches"* that file — A.1 does not own it. Both are genuinely needed now (§C.5 makes
> `pendingDecision` the thing that stops the viewport lying about a stalled battle), so A.1 projects
> them and types its return as
>
> ```ts
> export type ProjectedCombatState = Omit<CombatState, 'open'> & {
>   pendingDecision: boolean
>   mustPlayCardsFirstFaceUp: CombatBattleSide | null
> }
> ```
>
> **X.1's job is then to delete the intersection arm**, at which point the type collapses to
> `Omit<CombatState, 'open'>` with no value change — the field names and types are identical. Until
> then a downstream consumer that spreads the state (`openCombat({ ...state, open: true })`) is
> unaffected: TypeScript does not excess-property-check spread-in properties.
>
> Likewise `hands.opponent`: A.1 simply does not emit it (the field is optional today), so E7's
> deletion in X.1 is a type edit with no projection change behind it.

### A.3 `planetId` — a straight copy is wrong, and would degrade silently

`CombatHeader.tsx:181` resolves the title through
`planetsMeta[planetId(rawPlanetId)]?.name ?? null`, and `planetsMeta` is keyed by the **ui** planet
id space (`projectCatalog.ts:531` — `planetsMeta[planetId(uiId)] = …`). `BattleFrame.planet` is the
**engine** id space (snake_case). The two spellings are exactly what
`src/live/projection/planetIdMap.ts` exists to bridge (`engineToUiPlanetId(engineId)`, `:65`).

A straight copy compiles, passes every unit test that hand-authors a `CombatState`, and degrades
silently in the live app: `combatTitle(null, n)` returns `'Combat'` instead of
`'Combat — Tarsonis Area 2'` (`combatLayout.ts:185`'s honest-absence fallback doing its job on
data that was never absent). **Not recorded anywhere in iteration 8's docs.**

`projectBattle` maps it, and `engineToUiPlanetId`'s `undefined` (an unmapped planet) falls back to
the raw engine id rather than the empty string, so the title degrades to `'Combat'` exactly as it
does today for genuinely-unknown planets.

### A.4 `skirmishes` — the wire has only the rows that exist, and that breaks step 4

**Measured.** A wire `Skirmish` exists only once `PairSkirmish` has created it
(`BattleApplier` appends to `frame.skirmishes`, a `PVector`). So during `ESTABLISH_SKIRMISHES` a
real frame's `skirmishes` **grows from zero, one row per accepted pairing**.

The prototype does the opposite: `combatStore`/`exampleBattle` seed exactly
`skirmishCount(attackerUnits, defenderUnits)` fully-empty rows at open time, *"which is what gives
the attacker something to drop onto"* (doc 09 §3.2). Feed a real frame in unchanged and turn 1 has
**zero drop targets and therefore no gesture at all** — the same class of bug doc 09 §4.1 caught in
D3's old corollary, one level down.

**Decision: `projectBattle` pads.** `skirmishes` is
`frame.skirmishes.map(projectSkirmish)` followed by `skirmishCount(…) − frame.skirmishes.length`
fully-empty rows. This is hookup guide §2.5 option 1 (*"compute it in the projection, with a
documented deviation"*), and the deviation is exactly the one `resourceSummary` already carries:
the render tree still receives a server-shaped aggregate from **one** seam.

Two consequences that must be written into the code, not just here:

- **`skirmishCount` / `frontLineEligibleCount` survive the delete list, and this is why.** They are
  not a legality check; they are the *number of rows to draw*. The engine's own comment calls the
  count *"the fixed target `arrangementComplete` compares `frame.skirmishes().size()` against"*
  (`BattleQuery.java`, above `frontLineEligibleCount`), and it is the one quantity `legal` cannot
  supply: a `PairSkirmish` candidate names two units and **no row index at all**
  (`Command.java:600`), because the command *creates* the row.
- **A padded row's index is meaningless to the server.** It is a presentational bucket. §B.2's
  `PairSkirmish` gesture must not send it.

### A.5 `resolvedRows` — **keep the field, re-source it**, and the prototype's semantics are wrong

Doc 09 §4.3 item 4 says: *"`CombatState.resolvedRows` → the frame carries resolution state
(`BattleQuery.isSkirmishResolved`, `frame.resolvingSkirmish()`)."* Half right. Measured:

```java
// rulesEngine/src/main/java/engine/query/BattleQuery.java — isSkirmishResolved, verbatim
public static boolean isSkirmishResolved(Frame.BattleFrame frame, int skirmishIndex) {
    if (frame.resolvingSkirmish().isPresent()
            && frame.resolvingSkirmish().get().skirmishIndex() == skirmishIndex) {
        return false;
    }
    Skirmish skirmish = frame.skirmishes().get(skirmishIndex);
    return skirmish.attackerCards().standard().isEmpty() && skirmish.defenderCards().standard().isEmpty();
}
```

Three things follow, and **only the first was anticipated**:

1. **It is fully derivable from data a client already has** — `Skirmish.attackerCards.standard`,
   `Skirmish.defenderCards.standard` and `frame.pending`. No new wire field. So the honest move is
   **not to delete `CombatState.resolvedRows` but to compute it in `projectBattle`**, which leaves
   `CombatSkirmishClickTargets.tsx` and `CombatCommands.tsx`'s resolved-count line **byte-identical**.
   Deleting the field would force both to be rewritten for no gain.

2. **Resolution *removes* the cards. It does not reveal them.** The prototype's `resolveSkirmish`
   flips `faceUp = true` on both placements (`combatStore.ts:530-534`) and the row renders its cards
   face-up. A real resolved row has **no cards at all**. So:
   - `resolveSkirmish`'s `faceUp` flip is live-mode dead code (README E2 already stops it running).
   - **A resolved row must render no card slots**, not two card backs. Rendering the opponent's
     empty-because-resolved slot as a back — which today's `redactable` rule would do — is a lie in
     the direction the honesty rule was never aimed at. §A.10 specifies the fix.

3. **Derivability depends on the viewer being a participant.** The viewer's own `standard` is never
   redacted (`PlayerView.java:254-259` hides only a *deck-drawn* standard, and only until reveal),
   so "my own standard is null in step 7" is an unambiguous *resolved*. A **spectator** sees both
   sides redacted and cannot tell. `projectBattle` returns an empty `resolvedRows` for a spectator
   and the click targets are inert anyway (a spectator has no `legal`). Stated, not silently wrong.

> ### ⚠⚠ CORRECTION (A.1, measured) — the derivation MUST be step-gated, and §A.5 as written is
> ### catastrophically wrong before step 7.
>
> §A.5 gives the predicate as *"both sides' `standard` cards are empty"* with **no step condition**,
> and item 3 only qualifies it with *"in step 7"* in passing. Applied literally to a real frame that
> is wrong at every other step: cards are placed in `PLACE_COMBAT_CARDS`, so at
> `ESTABLISH_SKIRMISHES` and `ASSIGN_SUPPORT` **every** row has two empty standard slots. An ungated
> port therefore reports the **whole board resolved** at the exact step the player is meant to be
> arranging it — dimming every row and, once **B.6** lands, removing every card slot. That is a
> visible, total defect that no internally-consistent hand-authored fixture would surface.
>
> The engine gets away with the ungated body because its only callers are step-7 code, and
> `BattleQuery`'s own Javadoc above `isSkirmishResolved` says so in as many words:
>
> > *"Every skirmish still open in Step 7 is guaranteed to hold a standard card on both sides when it
> > first opens (`BattleStep.PLACE_COMBAT_CARDS` never closes into Step 7 otherwise, `CBT-BG-120`),
> > so an empty standard slot unambiguously means 'already resolved'."*
>
> **That guarantee IS the step gate.** A client that ports the body without it has ported half the
> function. `projectBattle` returns `[]` unless `step` is one of `RESOLVE_SKIRMISHES`,
> `RESOLVE_SPLASH_DAMAGE`, `RESOLVE_RETREATS` (the latter two because every skirmish is genuinely
> resolved by then). `projectBattle.test.ts`'s negative control measures the ungated port
> disagreeing on **24 of 81** matrix cells.
>
> Two smaller as-built notes on the same derivation:
>
> - `frame.resolvingSkirmish()` is `pending` narrowed to its `SkirmishResolution` variant
>   (`Frame.java:461-464`), so on the wire the check is
>   `pending?.['@kind'] === 'SkirmishResolution' && pending.skirmishIndex === i`. No extra field.
> - **A padded row (§A.4) is never resolved.** `resolvedRows` indexes the rows the *wire* carried;
>   a presentational bucket the server has never seen cannot be a resolved skirmish.
> - The `standardFromDeck` exclusion below can never drop a genuinely-resolved row:
>   `BattleApplier.applySkirmishResolved` installs `CardPlacement.empty()`, which clears the flag.

   ⚠ **The one hole:** `standardFromDeck === true` with `standard === null` on the viewer's own side
   is *"I played a card from my deck and have not been shown it"*, not *resolved*.
   `PlaceCombatCardFromDeck` is out of scope (README E6) so this UI cannot create the state, but the
   console can. `projectBattle` excludes any row whose own-side `standardFromDeck` is true from
   `resolvedRows`, which is the conservative direction (an unresolved row stays clickable).

### A.6 `units` and `staging` — one port, one filter, and a crash the projection must prevent

**`units`.** Every unit in `wire.state.units` whose `UnitId.owner` is the attacker or the defender
**and** which sits in the contested area `(frame.planet, frame.areaIndex)`. That is
`BattleQuery.unitsInContestedArea`'s definition, and it is a structural filter over data the view
already carries, not a rule.

`CombatUnit` needs `{ id, owner, unitDefId, race, assist }`:
- `id` — §A.9's opaque string encoding of the wire `UnitId` record.
- `owner` — `unit.id.owner`, through `projectView.ts:160`'s `unitOwner()` transitional helper
  (`UnitId.owner` vs. the older `Unit.controller`; do not read either field directly — that helper
  exists because both shapes were live at once).
- `unitDefId` — the **raw wire id** (`terran_marine`), never the stripped model-registry id.
  `projectCatalog.ts:316-322` records a real live bug from getting this backwards; stripping happens
  only at model-lookup time.
- `race` — the owner's race from `wire.state.players`.
- `assist` — `catalog.units[unitDefId]?.assist ?? false`, which needs README **E3**'s two lines.

**`staging`**, per screen side — a port with a citation, `BattleQuery.java:206-208`:

```java
public static List<UnitId> unassignedSupportCandidates(GameState state, Frame.BattleFrame frame, PlayerId controller) {
    Set<UnitId> frontLine = frontLineUnits(frame);
    Set<UnitId> supporting = supportingUnits(frame);
    return unitsInContestedArea(state, frame, controller).stream()
            .filter(id -> !frontLine.contains(id) && !supporting.contains(id))
            .toList();
}
```

A set difference, not a rule. **One definition serves both steps.** Step 4's own candidate set is
the narrower `unpairedUnits` (`BattleQuery.java:98`, which additionally applies `KEY-BG-080`'s
Assist exclusion) — deliberately **not** ported: an Assist unit that appears in the staging panel
during step 4 and is simply not draggable (because no `PairSkirmish` in `legal` names it) is the
legality-correct behaviour, and porting `unpairedUnits` would be writing that rule client-side.

> ### ⚠⚠ CRASH CLASS: a resolved skirmish can name a destroyed unit, and `supportersBySide` throws.
>
> Resolution destroys units; a destroyed unit leaves `wire.state.units`. The wire `Skirmish` keeps
> naming it. So a live frame in step 7 routinely carries `supportingUnits` / `attackerUnit` ids that
> resolve to nothing.
>
> `state/combatModel.ts:177` throws on exactly that:
> ```ts
> if (!unit) throw new Error(`combatModel.supportersBySide: unknown unit id "${unitId}"`)
> ```
> and `sideOfUnit` (`:87`) does the same. `combatLayoutInput` calls `supportersBySide` once per row,
> from `CombatViewport.tsx:110`'s `useMemo` — **inside the render**. One destroyed supporter
> therefore blanks the whole viewport, and no unit test can see it, because every fixture is
> internally consistent by construction. This is the same shape as **H3**'s blank page and doc 08
> §8's *"a component gated on a condition that was never true."*
>
> **Two guards, both required** (belt and braces, because either alone is one edit away from
> failing):
> 1. **`projectBattle` never emits a dangling id.** `supportingUnits` is filtered to resolvable ids;
>    an unresolvable `attackerUnit`/`defenderUnit` becomes `null`. This is `projectView.ts`'s own
>    stated contract — *"Every lookup degrades (skip/fallback) rather than throwing."*
>
>    > ### ⚠⚠ CORRECTION (iteration 8 wave, maintainer requirement) — guard 1 now TOMBSTONES a
>    > ### destroyed unit instead of dropping it. The invariant is unchanged; the mechanism is not.
>    >
>    > The maintainer: *"When a skirmish is resolved (and a unit should be destroyed), we want to
>    > flip the destroyed unit on the side (flip it downwards towards the camera by 90 degrees so it
>    > lays on its side)."* A destroyed unit must therefore **render**, which means the row must go
>    > on naming it and `state.units` must resolve it.
>    >
>    > A.1's implementation rejected exactly this, in `projectBattle.ts`'s own header, on the grounds
>    > that a tombstone *"would need a fabricated `unitDefId` and `race`."* **That premise was
>    > wrong**, and the requirement overturns the conclusion regardless: `UnitId` is
>    > `(owner, type, index)`, so `unitDefId` is the unit's own `id.type` and `race` is
>    > `raceOf(id.owner)` — the *identical* expressions the live branch uses. Nothing is fabricated;
>    > the wreck is the model that unit rendered while it stood.
>    >
>    > **The stated invariant — "never emit an id `state.units` cannot resolve" — is unchanged and
>    > is now satisfied more strongly**: instead of removing the id, the projection adds the entry.
>    > `sideOfUnit`/`supportersBySide` never see an unknown id either way, and the no-throw test and
>    > its paired throwing control both still pass (the control now injects a genuinely unaccountable
>    > id, since a destroyed one is legitimately resolvable).
>    >
>    > **⚠ How destruction is known, and the trap in it.** `Applier.applyUnitDestroyed`
>    > (`rulesEngine/.../reduce/applier/Applier.java:224-226`) is `state.units().minus(event.unit())`,
>    > and `PlayerView` copies `state.units()` verbatim for every viewer (`PlayerView.java:81, 99,
>    > 131, 172, 229`). So the signal is *"the frame names it and **`wire.state.units`** does not
>    > carry it."* It is **NOT** *"absent from the projection's own contested-area `units`"* — a
>    > Step-9 retreat or a `KEY-BG-020` cloak withdrawal MOVES a still-named unit to another area,
>    > where it is alive but outside the local filter. Tombstoning on the local filter would lay a
>    > living, retreated unit on its side. The event stream (`RedactedEvent.UnitDestroyed`) is the
>    > only other candidate and is worse: it needs a battle window and rides a **capped** event tail.
>    >
>    > Guard 1 still produces `null` for an id nothing can account for — notably an owner who is
>    > neither participant, which is precisely the case `sideOfUnit` throws on, so a tombstone there
>    > would reopen the crash class rather than close it. The `| null` widening therefore survives
>    > this change too; see the CORRECTION below, which is amended only in *which* case produces it.
> 2. **`supportersBySide` and `sideOfUnit` degrade instead of throwing** — skip the id, and return a
>    stable side, respectively. `canDragUnit`/`canDropUnitOn` already made exactly this choice for
>    exactly this reason (`combatModel.ts:341-345`: *"a missing/dangling id is a reason to say no,
>    not a reason to crash the viewport mid-render"*). The two throwing functions are the
>    inconsistency, and this is where it costs something.

> ### ⚠ CORRECTION to doc 09 §4.3 item 5.
> It says *"`CombatSkirmish.attackerUnit`/`defenderUnit`'s `| null` → a projected frame never
> produces it."* **It does** — guard 1 above produces it for a destroyed front-line unit. The
> widening stays, for a second reason nobody anticipated, and every consumer keeps its null guard.
>
> **Confirmed at the type level (A.1, as built).** `../ui-console`'s `Skirmish` declares
> `attackerUnit: UnitId` / `defenderUnit: UnitId` — **non-nullable**, so a half-paired wire row does
> not even type-check and `projectBattle.test.ts` cannot express one. The destroyed-unit guard is
> therefore the *only* source of `null` from a real frame, which makes it the only thing keeping
> every consumer's null branch alive. A milestone that "simplifies" one of those branches away on
> the strength of the wire type being non-nullable reintroduces the blank page.
>
> > **CORRECTION (iteration 8 wave, maintainer requirement) — the null now comes from a DIFFERENT,
> > rarer case, and the branches matter more, not less.** A destroyed unit is a tombstone now (see
> > the CORRECTION on guard 1 above), so it is no longer a source of `null` at all. What remains is
> > an id the projection cannot account for: a unit named by the frame whose owner is neither the
> > attacker nor the defender. That is rarer than a destruction and so **less likely to be exercised
> > by accident** — which makes deleting a consumer's null branch on the strength of the wire type
> > exactly as dangerous as it was, with less chance of being caught. Every consumer keeps its guard.

### A.7 `awaiting` — the stale-value measurement re-verified, and widened

Doc 09 §1.2's measurement **holds exactly**, re-verified against `7794f23`:

- `Frame.BattleFrame.awaiting` is `Optional<BattleSide>` (`Frame.java:354`), mutated only through
  `withAwaiting` (`Frame.java:392`). `grep -rn "withAwaiting(" src/main/java/` returns **exactly two
  hits**: the record method itself and `BattleApplier.applyBattleSideAwaited` (`:118-120`).
  **`Optional.empty()` is never passed anywhere in main source — nothing ever clears it.**
- The complete emission list for `Event.BattleSideAwaited` is `BattleDecider.java:110, 398, 711,
  796, 805, 1154` — unchanged from doc 09's six.
- `drawCombatCardsForBattle:472` emits `BattleStepAdvanced(ESTABLISH_SKIRMISHES)` as its **last**
  statement, with no `BattleSideAwaited`. `decideConfirmCardPlacement:1157-1158` returns a
  **single-element** list containing only `BattleStepAdvanced(RESOLVE_SKIRMISHES)`.
- `applyBattleStepAdvanced` (`BattleApplier.java:57-59`) calls only `frame.withStep(...)`.

So `actingBattleSide`'s hard-coded `'ATTACKER'` for `ESTABLISH_SKIRMISHES` and `RESOLVE_SKIRMISHES`
is still correct, and **it is on doc 09 §4.3's `Keep:` line for a good reason** — a client still has
to *say* whose turn it is, and `legal` cannot answer that (an empty `legal` means "no candidates",
which is honestly indistinguishable from "not your turn" — the repo's own decision D1 for Setup).

**Two things doc 09 did not record:**

1. **`awaiting` is stale in four steps, not two.** No `BattleSideAwaited` is emitted entering
   `RESOLVE_SPLASH_DAMAGE` (`BattleDecider.java:508`) or `RESOLVE_RETREATS` (`:2193`) either.
   Those steps are out of scope, but `actingBattleSide`'s `default: return null` already handles
   them correctly and must not be "helpfully" extended to read `awaiting` there.
2. **The engine's own generator agrees, and names the safe set.**
   `LegalCommandGenerator.openAwaitedBattleFrame` (`:1655`) is *only ever called with*
   `START_OF_BATTLE_ABILITIES`, `ASSIGN_SUPPORT`, `PLACE_COMBAT_CARDS`. That is the authoritative
   list of steps in which `awaiting` is meaningful, and it matches `actingBattleSide` exactly on the
   two the viewport builds.

**If upstream ever "fixes" it** (emits `BattleSideAwaited(ATTACKER)` entering steps 4 and 7, or
clears `awaiting` on step advance): `actingBattleSide` keeps returning the right answer either way,
because it never reads `awaiting` for those steps — it hard-codes the value the fix would supply.
Nothing breaks. The one thing that *would* break is a milestone "simplifying" `actingBattleSide` to
`return s.awaiting` across the board on the strength of such a fix; the function's header already
forbids it, and doc 02 §4.3's **H11** makes it a review gate. A clearing fix (`awaiting = null` on
advance) would additionally make `CombatState.awaiting` null in steps 4/7 — also harmless, same
reason.

### A.8 `modules` — derivable, with one hypothesis flagged

`Player.moduleCounts: MapEntry<ModuleType, number>[]` (`../ui-console/src/core/model/view.ts:272`),
present for **every** player (only `hand` and `combatCardDrawPile` are redacted,
`PlayerView.java:157-158`). `ModuleType` is the same three-member union
(`enums.ts:18` vs `moduleMarkerIcons.ts:33`).

`projectBattle` expands each side's counts into `ModuleRef[]` (`{ race, type }`, repeated `count`
times) — the shape `moduleMarkerFile` already keys on.

> **Hypothesis, not a measurement.** `moduleCounts` is a *player-global* count. Whether the ask's
> *"active modules"* means "modules this player owns" or "modules affecting this battle" is not
> answerable from the wire — there is no per-battle module concept in `BattleFrame` (grep for
> `Module` in `BattleDecider.java` returns **zero hits**; module effects live in Mobilize).
> **Decision: project owned counts, and label the strip honestly** (`"Modules"`, not
> `"Active in this battle"`). If the maintainer wants battle-relevance, that is an upstream question,
> not a client derivation. The fallback if this reads wrong in the live run is hookup guide §2.5
> option 2: render the strip empty rather than guess.

### A.9 `BattleProjectionIndex` — the reverse lookups, and the unit-id encoding

Hookup guide §2.2: *"If your new element needs a reverse lookup that doesn't exist yet, **add a
field to this index rather than re-deriving the mapping ad hoc elsewhere**."*

```ts
export interface BattleProjectionIndex {
  /** `CombatUnit.id` (an opaque string) → the wire `UnitId` record every battle command needs. */
  unitIdByCombatUnitId: ReadonlyMap<string, UnitId>
}
```

Merged into `ProjectionIndex` as one optional field, populated by `projectView` only when a
`BattleFrame` is on top — the same additive discipline `liveStore.ts` documents for the
bridge-facing store ("frozen shape, additive only").

> ### ⚠ CORRECTION (A.1, as built) — the field's name, and the seam `projectView` needs to fill it.
>
> **The field is `ProjectionIndex.battle?: BattleProjectionIndex`** (absent, not an empty map, when
> no battle is on top — so "is there a battle" is one `?` at every read site). Matchers therefore
> reach the map as `index.battle?.unitIdByCombatUnitId`. **A.2/A.4 code against that name.**
>
> `projectView` **cannot call `projectBattle`**: `projectBattle(wire, catalog)` takes the *projected
> ui* `Catalog` (for `UnitDef.assist`), while `projectView(wire, catalog)` holds the *wire*
> `CatalogIndex` — different types, and projecting the catalog a second time inside `projectView`
> would be both wasteful and a new coupling. So `projectBattle.ts` exports a second, catalog-free
> entry point:
>
> ```ts
> export function projectBattleIndex(wire: WirePlayerView): BattleProjectionIndex | null
> ```
>
> which `projectBattle` also uses internally. One derivation, two call sites — the two id spaces
> cannot drift, which is the whole point of putting the lookup on the index in the first place.
> `battleFrameOf(wire)` and `combatUnitId(id)` are exported from the same module for the same reason.

**The id format.** `bu-${owner}|${type}|${index}` — prefix `bu-` (battle unit), added to the guide's
§2.3 table. Two rules, both from that section's own warning that *"ids aren't delimiter-safe"*:
**the separator inside is `|`, never `-`** (a `PlayerId` may contain a dash), and **the string is
never parsed** — resolution is always through the map. It is derived from the `UnitId`'s own
components rather than from an array position so that it is stable across reseeds, which
`projectView.ts:1-15` requires (*"Same input ⇒ same output (stable ids + deterministic ordering) so
React keys and **in-flight drags** stay coherent across re-seeds"*) — and an in-flight drag across a
reseed is exactly what combat's ~1-RTT gestures will produce.

**`order` is deliberately not on the index.** Every one of the 25 battle commands carries
`order: OrderId`, and every matcher can read it off `topFrame(wireView).order` — the same way
`matchBuildUnitDrop` reads `topFrame(view).planet` (hookup guide §5.1). It must **not** go on
`CombatState`: `OrderId` is a `sc-console/core` type, and `CombatState` is re-exported into
`hud/**`, which may never import that package (`importBoundary.test.ts:125`).

### A.10 `faceUp` — a real wire field the sibling's type forgot, and a semantics correction

**Doc 01 §2's CORRECTION and deviations §1.1 both concluded `faceUp` is "not a wire field."
Re-measured one level deeper, and that is wrong.**

| Layer | Measurement |
|---|---|
| Engine record | **4 components.** `rulesEngine/.../engine/state/Skirmish.java:98-100` — `record CardPlacement(Optional<CardId> standard, Optional<CardId> reinforcement, boolean standardFromDeck, boolean faceUp)`. Its own Javadoc (`:87-96`) calls it *"a genuine persisted fact, not a derived one … it can't be recomputed from state alone once a battle has moved on."* |
| Redaction | **Preserved.** `PlayerView.java:243-248` `blanked()` returns the placement **verbatim** when `faceUp`; `:254-259` `hideOwnDeckDrawnStandard()` threads `placement.faceUp()` through. `Skirmish.java:95-97`: *"Carried through EventRedactor/PlayerView untouched — face-up-ness is itself never a hidden fact, only the card identity is."* Asserted end-to-end at `PlayerViewTest.java:300-301`. |
| Serialization | **Emitted.** `server/.../codec/OutboundJson.java:135-148`'s `encodeRecord` iterates `type.getRecordComponents()` reflectively with **no allowlist, no denylist, no `@JsonIgnore`, and no per-type code for `CardPlacement` anywhere**. `Optional` → the value or JSON `null` (`:101-103`), never an omitted key. Wire shape: `{"standard": 12, "reinforcement": null, "standardFromDeck": false, "faceUp": true}`. |
| ui-console type | **3 fields.** `../ui-console/src/core/model/view.ts:135-139`. |
| ui-console decode | **A bare cast.** `transport/http.ts:125-135` — `(await res.json()) as T`, then an `apiVersion` check and nothing else. No zod/ajv anywhere (`package.json` deps are `@inquirer/prompts` + `picocolors`). SSE is the same (`sse/stream.ts:39`). |

**So `faceUp` is present on the runtime object in every client today and invisible only to the type
system.** Nothing in `ui-console` reads it, which is why nothing caught it; and
`wireManifest.test.ts:59-92` — the drift alarm — diffs commands, events and rejections with **no
`PlayerView` shape coverage at all**, so it never could have.

**Decision (README E4): add the field to `../ui-console/src/core/model/view.ts`'s `CardPlacement`
plus its `format/fixtures.ts:176-177` literals.** Additive, and nothing reads it, so it cannot break
`ui-console`. `CombatCardPlacement.faceUp` stops being a prototype fixture field.

> ### ⚠ AND: `faceUp` does **not** mean "the cards are visible." Two rules, not one.
>
> Every write of `faceUp` derives from `BattleDecider.mustPlayFaceUp` (`:421-440`) at **placement**
> time, from one of two sources: Advanced Reconnaissance (`frame.mustPlayCardsFirstFaceUp`,
> whole-battle) or Parasite (per-skirmish, a defender with
> `Ability.ForcesOpponentCardsFaceUpIfUnitPresent` and a matching front-line/supporting unit *in that
> skirmish*). Stamped onto the placement event and installed verbatim by the applier
> (`BattleApplier.java:155, 166, 194, 523`); unplace carries it through (`:177-179`).
>
> **There is no write of `faceUp = true` anywhere in the resolution path.** Resolution reveal is a
> *different* mechanism: `PlayerView.withoutHiddenBattleCards` (`:196-237`) skips redaction entirely
> for the skirmish named by `resolvingSkirmish()` **once `awaitingTargetChoice` is non-empty**
> (`:200-210`) — the card ids simply appear while `faceUp` stays `false`. Deliberately gated on
> `awaitingTargetChoice` rather than on `resolvingSkirmish` alone, *"to avoid leaking Cancel-phase
> unrevealed cards"* (`PlayerView.java:191-195`), so there is a window mid-resolution in which the
> cards are still hidden.
>
> **The consequence for `combatCardFace.ts`.** Its opponent-with-an-id branch is
> `faceUp ? 'faceUp' : 'back'` (`:112+`). Against a redacted frame that is **backwards**: redaction
> has *already* decided visibility, so a non-null opponent id is by construction one the server
> chose to show us, and painting a back over it hides information the server gave us. The branch
> becomes:
>
> ```ts
> // opponent, cardId !== null
> return redactable ? 'faceUp' : (faceUp ? 'faceUp' : 'back')
> ```
>
> `redactable === true` (live): the id's mere presence is the permission. `redactable === false`
> (the hot seat's complete local state): `faceUp` is the only thing hiding it, unchanged. One line,
> both regimes already have `describe` blocks, and the existing `null`-branch rule is untouched.
>
> **Second consequence:** a **resolved** row (§A.5) has both `standard`s empty, so today's
> `redactable` rule would paint the opponent's slot as a card back for a slot with no card in it.
> `CombatCardSlots.tsx` renders **no card slots at all** for a row in `resolvedRows`. That is also
> what the row's existing dimmed "spent" treatment implies, so it is a subtraction, not a new visual.

### A.11 The seven omitted `BattleFrame` fields — what part two needs

`combatTypes.ts:200-202` lists them. Verdict per field, with what sets it:

| Field | Verdict | Why |
|---|---|---|
| `order` | **needed, but not on `CombatState`** | §A.9 — matchers read it off `wireView`. |
| `pending` | **needed, as one boolean** | §C.5. `Optional<PendingBattleDecision>` (`Frame.java:361`), two variants (`PendingBattleDecision.java:49, 126`). Mirroring the whole shape means building the choosers, which is out of scope (README E6). Mirroring **`pendingDecision: boolean`** is what stops the viewport lying about a stalled battle, and it is one line. |
| `mustPlayCardsFirstFaceUp` | **needed** | Replaces `COMBAT_STEP6_FIRST_PLACER` (doc 09 §4.3 item 3). `BattleSide \| null`; `BattleDecider.java:805` and `:1150` both read `.orElse(ATTACKER)`. Mirror it and read it in `confirmPhase`'s mock path; the live path never needs it (the server decides `awaiting`). |
| `battleWideDetector` | omitted | `PSet<BattleSide>`, set in step 2, read only by step-7 cloak logic (`BattleDecider.java:1523, 1557`). No visual. |
| `triggeredSplash` | omitted | Drained in step 8, out of scope. |
| `battleWideBonus` | omitted | `PMap<BattleSide, Ability.GrantsBattleWideBonus>` — the wire types its value as `unknown` (`view.ts:229`), and `idLabels.ts:106-115` reads it structurally. Rendering combat values is not in scope. |
| `pendingAdaptiveDraw` | omitted | Step 6 M11.2 event card; its own two commands are deferred (README E6). Note `battle.ts:58-63` records that its two candidate ids are **not owner-redacted server-side today** — an upstream leak, ours neither to exploit nor to fix. |

Adding any of the four omitted ones later is additive.

---

## §B — The commands

### B.1 The 25, and the two lists that agree

The authoritative engine set is 25 records in `engine/command/Command.java`. This repo already
enumerates the same 25 by name, in one place, with a stated reason:
`src/live/commandsArea.ts:218-242` — 24 marked `'BattleFrame — combat UI planned separately'` plus
`Retreat`, marked `'BattleFrame — has its own map gesture instead'`. **The two lists agree
member-for-member**, verified. (`UseRecall` is *not* one of them: it is declared `phase: 'combat'`
upstream but is genuinely MobilizeFrame-gated — `commandsArea.ts:253-257` records the trap.
`DiscardCombatCards` is a hand-limit command with a `cardSet` editor, excluded for its own reason at
`:192`.)

### B.2 The six acting turns → the commands they submit

Doc 09 §1.3's six-turn table, with the command each gesture now sends and the matcher that selects
it. Every command carries `player` + `order: OrderId`.

| # | Step | Actor | Gesture | Command | Matcher |
|---|---|---|---|---|---|
| 1 | `ESTABLISH_SKIRMISHES` | attacker | drop **both** halves of a row's front line | `PairSkirmish(order, attackerUnit, defenderUnit)` — `Command.java:600` | `matchPairSkirmish` |
| 1 | " | " | drag a placed front-line unit out | `UnpairSkirmish(order, skirmishIndex)` — `:612` | `matchUnpairSkirmish` |
| 1 | " | " | Confirm | `ConfirmArrangement(order)` — `:624` | `matchBattleConfirm` |
| 2/3 | `ASSIGN_SUPPORT` | acting side | drop own unit on a support slot | `AssignSupport(order, supportingUnit, skirmishIndex)` — `:636` | `matchAssignSupport` |
| 2/3 | " | " | drag a supporter back to staging | `UnassignSupport(order, supportingUnit)` — `:646` | `matchUnassignSupport` |
| 2/3 | " | " | Confirm | `ConfirmSupport(order)` — `:664` | `matchBattleConfirm` |
| 4/5 | `PLACE_COMBAT_CARDS` | acting side | drop a hand card on the inner slot | `PlaceStandardCard(order, skirmishIndex, card)` — `:677` | `matchPlaceCombatCard` |
| 4/5 | " | " | drop a hand card on the outer slot | `PlaceReinforcementCard(order, skirmishIndex, card)` — `:688` | `matchPlaceCombatCard` |
| 4/5 | " | " | drag a placed card back to hand | `UnplaceCombatCard(order, skirmishIndex, slot)` — `:711` | `matchUnplaceCombatCard` |
| 4/5 | " | " | Confirm | `ConfirmCardPlacement(order)` — `:725` | `matchBattleConfirm` |
| 6 | `RESOLVE_SKIRMISHES` | attacker | click an unresolved row | `ResolveSkirmish(order, skirmishIndex)` — `:740` | `matchResolveSkirmish` |

**Eleven commands in scope.** Every one is a plain structural selection from `legal`; **none has an
`editable` aspect**, so every one goes through `submitAndReport` → `submitDirect`, never
`openConfirmFor`. (Verify with `commandTypeNeedsConfirm(type)` — `commandBridge.ts:93` — in a test
rather than trusting this sentence; that is the check `matchBuildUnitDrop` needed and this one
should not skip.)

`matchPlaceCombatCard` covers both card commands from one gesture — the `UNIT_DROP_MATCHERS` shape
(hookup guide §5.2): they are disjoint by `@type` and by target slot, so the two candidate sets can
be concatenated without de-duplication. `matchBattleConfirm(legal, step)` covers all three Confirms
the same way; they are mutually exclusive by step.

### B.3 `PairSkirmish` is atomic, and the client gesture is not. The draft store.

`Command.PairSkirmish(player, order, attackerUnit, defenderUnit)` names **both** units and creates
the whole `Skirmish`. There is no half-pair command, and — with README **E2**'s no-optimism rule —
no local `CombatState` mutation to park the first half in. Doc 09 §4.3 item 5's *"with a server the
pairing is submitted the instant the second half lands"* is right and says nothing about where the
first half lives for the seconds in between.

**Decision: one small client-local draft store, `hud/combat/combatPairDraftStore.ts`.**

```ts
/** Front-line halves the local user has aimed but not yet completed into a PairSkirmish. */
interface CombatPairDraftState {
  /** One entry per padded row (§A.4), in row order. Never a board fact. */
  rows: { attackerUnit: string | null; defenderUnit: string | null }[]
  place(row: number, unitId: string, side: 'ATTACKER' | 'DEFENDER'): void
  clear(): void
}
```

- **Why this is not optimism.** It never claims a board fact. A drafted unit renders as *held* — it
  leaves the staging panel and appears on its target row, visibly provisional — the same status
  `state/placementStore.ts:20-26`'s `PendingUnit` has, and the same status
  `state/startingForcesStore.ts`'s whole `draft` has. `PlaceStartingForces` is the exact precedent
  at larger N: an entire multi-unit assignment composed client-side and submitted as one command,
  seeded from `legal` and cleared on any step change (`liveReact.ts:645-668`). `PairSkirmish` is
  that pattern at N = 2.
- **Where it lives.** `hud/combat/`, not `state/` — `combatDragStore.ts`'s own precedent
  (`combatStore.ts:43-44`: *"transient interaction state with exactly one consumer subtree stays in
  `hud/combat/`"*). Nothing in `live/**` reads it; the release handler passes both unit ids to the
  matcher directly.
- **Lifecycle, and this is the load-bearing part.** `clear()` on **every** accepted reseed — not on
  a diff, not on a guess about which pairing landed. The reseed is a full overwrite by contract
  (hookup guide §2.4), so a draft that survived one would be the second update path §2.4 forbids.
  Concretely: the same `useEffect` that calls `openCombat` (§E) calls `clear()` immediately before
  it. Also `clear()` on close, on a `step` change, and on a rejection.
- **Submission.** When a row's two halves are both non-null, the release handler calls
  `matchPairSkirmish(legal, index, { attackerUnit, defenderUnit })` — a filter over `legal` for a
  `PairSkirmish` naming exactly those two wire `UnitId`s — and `submitAndReport`s the single
  candidate. **The row index is not sent** (§A.4).
- **Zero candidates is a real outcome, not a bug**: the user aimed two units the server will not
  pair (an Assist unit, a unit already front-line). `reportUnitDropMiss`'s honest-toast precedent
  applies — *never a silent snap-back* (`liveGestures.ts:458`).

> ### ⚠ CORRECTION (B.2, as built) — the draft store gained a `remove(unitId)` method the sketch
> ### above did not name.
>
> The sketch's `CombatPairDraftState` declares only `place`/`clear`. It says nothing about a unit
> being dragged back OUT while its pairing is still purely local — the drag-out half of turn 1's
> bidirectional gesture (doc 09 §3.3's own table has this row for the mock store's `unpairSkirmish`;
> the draft needs the identical affordance for a pairing the server never heard about). Two cases
> land on a `'unpair'` `CombatRelease` in live mode, and only one of them is a server matter:
>
> 1. The unit is on the SERVER's own front line (`live/liveGestures.ts`'s `combatFrontLineRowOf`
>    returns non-`null`) → `submitCombatUnpairSkirmish(row)`, exactly as sketched.
> 2. The unit is drafted LOCALLY ONLY — its own half of a pairing that never became a complete
>    `PairSkirmish` (case 1's `combatFrontLineRowOf` returns `null`) → there is nothing to unpair on
>    the wire, and submitting `UnpairSkirmish` for a row the server never created would be a
>    hand-rolled snap-back-through-rejection, not the honest "the board was never wrong" story README
>    E2 promises. The fix is local: `useCombatPairDraftStore.getState().remove(unitId)`, added as a
>    method on the store this milestone shipped, `src/hud/combat/combatPairDraftStore.ts`. It clears
>    `unitId` from whichever row/side currently holds it (a no-op, with no new `rows` reference, if
>    the unit is not drafted at all — the same no-op-when-unchanged discipline
>    `combatDragStore.setHoveredSlotId` documents) and calls nothing on the wire.
>
> `CombatDragContext.tsx`'s live `'unpair'` branch tries the DRAFT first (a linear scan of
> `draft.rows` for `unitId`) and only falls through to `combatFrontLineRowOf`/
> `submitCombatUnpairSkirmish` if the draft does not hold it — a unit is never simultaneously "on the
> server's front line" and "drafted locally" for the SAME row, since a completed draft submits
> immediately (this section's own "Submission" bullet) rather than sitting half-confirmed, so the two
> branches never race.

> ### ⚠ CORRECTION (iteration 8, live-defect pass) — "leaves the staging panel and appears on its
> ### target row, visibly provisional" (this section's own words, above) was never built.
>
> B.2 shipped the draft store and the release-time wiring exactly as designed; the maintainer-
> reported defect ("we don't want to fire the command on drop but rather on drop when an opposite
> unit is already placed") turned out NOT to be a timing bug here — the release branch already places
> the first half in the draft and submits only once the second lands. The actual defect: **nothing
> ever rendered the draft.** No component subscribed to `useCombatPairDraftStore`, so the first drop
> visibly did nothing — the unit stayed in staging (nothing had ever filtered it out either) and
> nothing appeared at the target row. `src/hud/combat/combatPairDraftStore.ts`'s own header CORRECTION
> has the full writeup; short version: `CombatUnitSlots.tsx` now renders each drafted half at its
> slot-table position, translucent (`PENDING_OPACITY`), skipping a half the CONFIRMED state already
> has (the reseed-race guard); `CombatStagingArea.tsx` now filters a drafted unit out of its own
> panel. Neither file's owning milestone (B.4, doc 02 §4.1) had actually shipped this half of its own
> row before this pass, despite doc 02 §4.7's acceptance line claiming it ("a drafted unit renders
> held, not in the panel").
>
> A second, smaller defect fell out of making the draft visible: `place()` only ever wrote the TARGET
> row/side, never clearing a unit's PRIOR draft entry — invisible before this pass, but a real
> double-render once rendered (re-aiming a drafted unit at a second row left a stale duplicate half
> behind at the first). Fixed in `place()` itself, mirroring `combatStore.pairSkirmish`'s own
> bidirectional-move discipline for the confirmed store.
>
> **What was investigated and NOT changed: dropping onto a row the server has already fully paired.**
> `combatAcceptsUnitDrop`'s frontline arm (`liveGestures.ts`) is row-independent by construction —
> `PairSkirmish` creates the row server-side and carries no `skirmishIndex` to check one against — so
> this is not provably unreachable. It is not a "replacement" and needs no unpair-first: the render
> guard above (a confirmed non-null half suppresses the provisional render at that exact half)
> degrades it to invisible rather than corrupting the view, and no `combatDrop.ts`/`liveGestures.ts`
> change was made or needed — see `CombatUnitSlots.tsx`'s own header for the full argument.

### B.4 In scope, deferred, and already shipped — all 25

| Command | Verdict |
|---|---|
| `PairSkirmish`, `UnpairSkirmish`, `ConfirmArrangement` | **IN** — turn 1 |
| `AssignSupport`, `UnassignSupport`, `ConfirmSupport` | **IN** — turns 2/3 |
| `PlaceStandardCard`, `PlaceReinforcementCard`, `UnplaceCombatCard`, `ConfirmCardPlacement` | **IN** — turns 4/5 |
| `ResolveSkirmish` | **IN** — turn 6, the one net-new gesture |
| `Retreat` | **already shipped**, on the map — `live/hud/RetreatPicker.tsx` (Iteration 6). Building a second surface would be the guide's own named mistake. |
| `PlaceCombatCardFromDeck` | **deferred** — needs a deck affordance in band 5 that has never been designed (doc 05 has no deck). `standardFromDeck` is already mirrored, so it lands later without a shape change. |
| `UseStartOfBattleAbility`, `UseConsume`, `PassStartOfBattleAbilities`, `UseEventCardStartOfBattleAbility`, `UseRetreatEventCard` | **deferred** — all five are step 2 (`START_OF_BATTLE_ABILITIES`), which the viewport does not build at all. `UseStartOfBattleAbility` additionally carries a `payment` (`Command.java:828`) ⇒ `openConfirmFor`, i.e. the console's editor, i.e. the console. |
| `ChooseSkirmishTarget`, `ChooseEndOfDestroyUnitsCasualty`, `WithdrawCloakedUnit`, `DeclineCloakWithdrawal` | **deferred** — all four are gated on `frame.pending`'s `SkirmishResolution` facets, not on `step`. Each needs its own chooser. §C.5 is how the viewport behaves honestly without them. |
| `ChooseSplashCasualty` | **deferred** — step 8. |
| `UseAdaptiveStrategy`, `ChooseAdaptiveStrategyCard` | **deferred** — M11.2 event card; `pendingAdaptiveDraw` is not mirrored. |

**Total: 11 in, 1 elsewhere, 13 deferred.** All 13 remain driveable through the console panel's
generic `DoMenu`, unchanged (doc 01 §6) — the game is never blocked, only less pretty.

### B.5 ⚠ Two commands are legal in a step you would not expect

**Measured, and it changes a gate from "a UI nicety" to "a correctness guard."**

`PlaceStandardCard` (`BattleDecider.java:818`) and `PlaceCombatCardFromDeck` (`:915`) both go
through `currentCardPlacementContext` (`:2661-2697`), which admits **two** contexts:

1. `PLACE_COMBAT_CARDS` with `frame.awaiting` matching — the ordinary path; or
2. **`RESOLVE_SKIRMISHES`** with `frame.resolvingSkirmish().skirmishIndex() == skirmishIndex` and
   `pending.awaitingCancelReplacement().contains(side)` — the Hallucination/Cancel replacement path,
   in which the actor is chosen by `awaitingCancelReplacement`, **not** by `frame.awaiting`.

So a `PlaceStandardCard` **can appear in `legal` during step 7**. `combatDrop.ts:155`'s
`if (state.step !== 'PLACE_COMBAT_CARDS') return []` therefore stops being a presentation choice and
becomes the thing that prevents a step-7 card drag from submitting a *replacement* the user did not
mean to make. It stays, and its comment must say this rather than only citing doc 09 §3.3.

`ChooseAdaptiveStrategyCard` (`:1058-1075`) has **no step guard at all** — only `pendingAdaptiveDraw`
gates it. Deferred anyway; recorded so nobody keys a future UI on `step` for it.

---

## §C — The legality rule

Hookup guide **§3.1**, unchanged and non-negotiable: *"'Can I do this here?' is answered solely by
'does a matching command exist in `liveStore.legal`.' … If you catch yourself writing a boolean
expression that duplicates a rule from `rulesEngine/`, stop."*

### C.1 What the client derives today — every item, with its verdict

| # | Derived thing | Where | Verdict |
|---|---|---|---|
| 1 | `frontLineEligibleCount` / `skirmishCount` | `combatModel.ts:137, 152` | **SURVIVES.** Not legality — the number of rows to draw, and the one quantity `legal` cannot supply (§A.4). Keeps its `BattleQuery.java` citation. |
| 2 | `viewerBattleSide` / `sideOfUnit` / `playerIdForSide` / `screenSideOfOwner` | `combatModel.ts:70, 84, 117, 220` | **SURVIVE.** Pure axis translation (README D3), no rule content. `sideOfUnit` gains a degrade (§A.6). |
| 3 | `supportersBySide` / `combatLayoutInput` | `combatModel.ts:167, 199` | **SURVIVE**, `supportersBySide` gains a degrade (§A.6). |
| 4 | `actingBattleSide` / `actingSide` | `combatModel.ts:256, 275` | **SURVIVE** — doc 09 §4.3's explicit `Keep:`, and §A.7 re-verifies why. A client must be able to *say* whose turn it is; `legal`'s emptiness cannot distinguish "no candidates" from "not your turn". |
| 5 | `canAct` + `COMBAT_HOTSEAT` | `combatModel.ts:290`, `combatTypes.ts:500` | **REWRITTEN**, not deleted, and the flag has a second reader — doc 02 §D.1. |
| 6 | `arrangementComplete` / `supportAssignmentComplete` / `cardPlacementComplete` | `combatModel.ts:302, 312, 325` | **DELETED.** §C.2. |
| 7 | `canDragUnit` / `canDropUnitOn` | `combatModel.ts:347, 382` | **DELETED in live mode**, kept as the mock gate. §C.3. |
| 8 | `candidateSlotsFor` / `resolveCombatRelease` | `combatDrop.ts:149, 194` | **SURVIVE, parameterised.** §C.3. The step gate at `:155` is now load-bearing (§B.5). |
| 9 | `combatCardFace`'s `redactable` regime | `combatCardFace.ts:94` | **SURVIVES**, one branch corrected (§A.10), `redactable` re-sourced (doc 02 §D.1). |
| 10 | `CombatCommands`'s `confirmGate` reason strings | `CombatCommands.tsx:147-186` | **SPLIT.** §C.2. |

### C.2 The three completeness predicates — deleted, and the button reads `legal`

**Measured, and it is exactly clean.** All three engine confirms refuse an incomplete phase:
`decideConfirmArrangement:692` checks `BattleQuery.arrangementComplete` (→
`Rejection.ArrangementIncomplete`, `Rejection.java:659`); `decideConfirmSupport:781` checks
`supportAssignmentComplete` (→ `SupportAssignmentIncomplete`, `:687`);
`decideConfirmCardPlacement:1133` checks `cardPlacementComplete` (→ `CardPlacementIncomplete`,
`:772`). And `LegalCommandGenerator`'s battle generators *"enumerate a small candidate pool and
filter by actually running `Decider.decide(...)`"* — so an incomplete phase means the `Confirm*`
command is **simply absent from `legal`**.

**So the button's `disabled` is a presence check over `legal`, and the three predicates are deleted
outright.** That is doc 09 §4.3 item 2, confirmed by measurement rather than assumed.

**The one thing that must not be deleted with them is the *reason*.** Doc 10 J.1 specified
*"2 of 4 rows still unpaired"*, and it is genuinely useful. Its enablement half is a rule; its text
half is not.

> **Decision: the reason line becomes a plain state description with no boolean attached.**
> "3 of 4 rows unpaired", "2 units still in the staging area", "1 row still needs a card" are
> *counts of what is on screen*, not verdicts about what is allowed. They are computed from
> `CombatState` and rendered **whenever the count is non-zero**, independently of whether Confirm is
> enabled — so if the two ever disagree, the player sees both facts and the client has not lied.
> Precedent: `StartingForcesConfirmInfo` (`liveReact.ts:695-701`) is exactly this split —
> `visible`/`candidate` from `legal`, `placedCount`/`totalCount` for display.

### C.3 The drag gate table — parameterised, not rewritten

`canDragUnit`/`canDropUnitOn` (`combatModel.ts:347, 382`) are doc 09 §3.3's gate table. Under D4 as
amended they were defensible; against a real `legal` they are a client rulebook, and one of their
branches even carries an engine citation (`:335-337`, `BattleDecider.java:729`) — which is the tell.

**Decision: keep `combatDrop.ts`'s two functions pure and give them the gate as a parameter.**

```ts
export type CombatDropGate = (unitId: string, slot: CombatSlot) => boolean
export function candidateSlotsFor(
  payload: CombatDragPayload, table: CombatSlotTable, state: CombatState, gate: CombatDropGate,
): CombatSlot[]
```

- **Mock** passes `(u, s) => canDropUnitOn(state, u, s)` — byte-identical behaviour, every existing
  `combatDrop.test.ts` case survives by passing the same function it implicitly used.
- **Live** passes a `legal`-backed predicate from `src/live/liveGestures.ts` —
  `combatAcceptsUnitDrop(unitId, slot)`, a synchronous `useLiveStore.getState()` read (hookup guide
  §3.4: *"read `useLiveStore.getState()` **synchronously** — never fetch, never `await`, inside
  `accepts`"*), filtering `legal` for an `AssignSupport` naming that unit and row, or — during step 4
  — for any `PairSkirmish` naming that unit on that side.
- The same split feeds the drag *source*: `combatAcceptsUnitDrag(unitId)` replaces `canDragUnit` in
  live mode. `CombatStagingArea.tsx` and `CombatUnitSlots.tsx` call it through a `liveReact.ts` hook
  (`useCombatUnitDraggable`), never `sc-console/core` — `hud/** → live/**` is the allowed arrow
  (`importBoundary.test.ts:108-112`).

This keeps the geometry pure and testable, keeps `hud/**` free of wire types, and puts the legality
read exactly where §3.4 says it belongs: at the gesture entry point.

> ### ⚠ CORRECTION (A.4, as built) — the gate's `slot` parameter, and why the front-line arm is
> ### row-independent.
>
> **1 — `combatAcceptsUnitDrop` cannot name `CombatSlot`.** That type is declared in
> `hud/combat/combatTypes.ts` (P.2 moved only the eight *wire-shaped* declarations to `state/`), and
> `live/**` may not import `hud/**`. `liveGestures.ts` therefore declares the structural shape it
> actually reads:
>
> ```ts
> export interface CombatSlotRef { row: number; kind: string }   // `CombatSlotKind` widened
> export function combatAcceptsUnitDrop(unitId: string, slot: CombatSlotRef): boolean
> ```
>
> A real `CombatSlot` is assignable to this by construction, so B.1's
> `CombatDropGate = (unitId, slot: CombatSlot) => boolean` accepts the function directly — parameter
> contravariance, no cast at the call site, and `importBoundary.test.ts` passes unmodified.
>
> **2 — `slot.side` is deliberately not read, and the front-line arm ignores `slot.row`.** §C.3 says
> the live gate filters *"for any `PairSkirmish` naming that unit **on that side**"*. As built it
> filters for any `PairSkirmish` naming the unit **on either half**, at any row, for two measured
> reasons:
>
> - `PairSkirmish` carries **no `skirmishIndex` at all** (`Command.java:600` — the command *creates*
>   the row), and the viewport's front-line rows are padded presentational buckets whose index the
>   server has never seen (§A.4). "May this unit be paired into row 2" is a question the wire cannot
>   answer; "may this unit be paired at all" is the one it can.
> - Which half of a pairing a unit occupies is decided by its own `owner`, and the offered
>   `PairSkirmish` already names it in whichever slot the server put it. Re-deriving the side here
>   would restate a fact the offered command carries — the exact move §C forbids. The *geometry* (a
>   unit's own half of the board) stays entirely `combatDrop.ts`/`combatSceneLayout.ts`'s, unchanged.
>
> The `support` arm is unaffected and does key on the row: `AssignSupport` carries a real,
> server-known `skirmishIndex`, so `matchAssignSupport(legal, index, {supportingUnit, skirmishIndex})`
> is the whole answer there.
>
> **3 — the drag-source gate needs one presence scan no matcher provides.** `combatAcceptsUnitDrag`
> answers four ways (a `PairSkirmish` naming the unit on either half, an `UnpairSkirmish` for the row
> it currently occupies, an `AssignSupport` naming it, an `UnassignSupport` naming it).
> `matchPairSkirmish` needs *both* units — it answers a completed pairing, not a drag start — so the
> first arm is a direct `@type` scan over `legal`, the same shape `buildableUnitDefIds` and
> `useHasLegalZAxisRoute` already use. The `UnpairSkirmish` arm resolves the row through
> `combatFrontLineRowOf(unitId)`, which reads the **server's own `frame.skirmishes`**, never the
> padded projected mirror — a padded row index is meaningless to the server (§A.4).

**One highlight invariant, carried from `unitDropCandidates` (hookup guide §5.2):** the same
predicate must drive both the hover highlight and the drop resolution, *"so the highlight can never
promise a destination the drop then refuses."* `CombatSlotHighlights.tsx` and
`CombatDragContext.tsx` both call `candidateSlotsFor` today; they must be passed the **same** gate.

> ⚠ **CORRECTION (B.3).** The paragraph above, and `liveGestures.ts`'s `combatAcceptsUnitDrop` doc
> comment which repeats it, both undercount the call sites at two. `combatDrop.ts`'s own B.1 header
> is the correct, complete list — **three** files call `candidateSlotsFor` with this gate:
> `CombatSlotHighlights.tsx`, `CombatDragContext.tsx` (B.2), **and `CombatDragGhost.tsx`** (B.3),
> whose per-frame `useFrame` hit test is what actually computes `hoveredSlotId` —
> `CombatSlotHighlights.tsx` only *reads* that id to decide the hover ring/preview, it never
> recomputes the hit test itself. Omitting the ghost from the invariant would leave a real gap: if
> its hit test used a different gate than the outlines' `candidateSlotsFor` call, an outline could
> mark a slot the ghost's own hit test would never actually report as hovered — the same class of
> promise-then-refuse bug the invariant exists to rule out, just between two client renderers
> instead of client vs. server. As built, all three pass the identical `combatAcceptsUnitDrop`
> reference (never re-wrapped), so the three-way invariant holds; see `CombatDragGhost.tsx`'s and
> `CombatSlotHighlights.tsx`'s own headers ("The highlight invariant") for the full argument.

### C.4 What must be deleted, and whether "nothing to delete" held

**It did not.** README D4's *"No client-side rulebook is written, so the hookup iteration has
nothing to delete"* was true of part one and was already retracted by wave 2's five-item list — and
that list is itself incomplete and wrong in two places. The corrected list is doc 02 **§D**. The
count: **five items become eleven**, two of the original five are wrong as written (items 4 and 5),
and one is factually incorrect about the code (`COMBAT_HOTSEAT`'s reader count).

### C.5 Rejections — and the one place the viewport can stall

**Rejections need no new machinery.** The path is shipped end to end:
`submitDirect(session, cmd)` (`commandBridge.ts:1040-1049`) classifies into
`{kind:'ok'} | {kind:'rejected', rejection} | {kind:'error', message}`; `reportOutcome`
(`liveGestures.ts:171`) pushes `toastLinesForOutcome` (`liveToasts.ts:31`) into `useLiveToastStore`
**and** mirrors it into `consoleStore.pushNotice` so the panel history agrees; `<LiveToasts/>`
renders it. `ok` produces **no** toast — *"the board moving IS the feedback."* Every `Rejection`
variant carries a `RuleId` as its last component (`Rejection.java:28-31`: *"never a bare boolean"*),
so `formatRejection` produces a headline/explanation/rule triple with no per-command work.

The combat viewport must do exactly two things: route every submit through `submitAndReport`
(`liveGestures.ts:186`), and make sure `<LiveToasts/>` is *visible over the modal*. ⚠ It already is,
and by accident: `CombatViewport.tsx:47-50` records that `LiveHud`'s toasts (`z-index: 60`, outside
the pop layer) render **over** the viewport's `--z-pop-raised`. That was noted as a consequence;
it is now a requirement, and needs a test that pins it rather than a comment that observes it.

> ### ⚠⚠ The stall: a pending decision the viewport cannot drive
>
> `decideResolveSkirmish` refuses when `frame.resolvingSkirmish().isPresent()`
> (`BattleDecider.java:1190` → `Rejection.SkirmishResolutionPending`, `Rejection.java:781`). So once
> a resolution needs a choice — a `ChooseSkirmishTarget`, a cloak withdrawal, an end-of-destroy
> casualty — **no further `ResolveSkirmish` is legal until that choice is made**, and all four of
> those commands are deferred (README E6). The viewport would show a board with nothing clickable,
> no Confirm, and no explanation. That is the *"component that never appears"* failure mode
> (doc 08 §8) wearing different clothes, and it is reachable in ordinary play.
>
> **This is a required deliverable, not a nicety.** `projectBattle` mirrors
> `pendingDecision: boolean` (`frame.pending !== null`), and `CombatCommands.tsx` renders, in place
> of the Confirm button: *"A combat decision is pending. Open the console panel to resolve it."*
> The console's `battle` screen already renders the pending footer in full
> (`../ui-console/src/core/format/battle.ts:109-128`) and is auto-selected whenever the top frame is
> a `BattleFrame` (`src/console/screenSelection.ts:33`), so the fallback is one click away and
> already built.
>
> The same message covers `RESOLVE_SPLASH_DAMAGE` and `RESOLVE_RETREATS` (`step` outside the four
> the viewport builds ⇒ `actingBattleSide` returns `null` ⇒ `CombatCommands` currently returns
> `null`, `CombatCommands.tsx:206`). It must return the honest message instead of nothing.
