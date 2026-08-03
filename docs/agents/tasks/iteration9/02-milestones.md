# 02 — Removing the hot seat, opening for real, and how the team runs this

**Read [`01-projection-and-commands.md`](./01-projection-and-commands.md) first** — §D below assumes
its measurements. §4 is the execution guide and follows
[`../iteration8/08-execution-guide.md`](../iteration8/08-execution-guide.md)'s format exactly.

---

## §D — Removing the hot seat

### D.1 The delete list, corrected against the code

Doc 09 §4.3 wrote a five-item part-two delete list. **Every item was checked against the source.
Two are wrong as written, one is factually incorrect about the code, and at least six things are
missing.** The corrected list — eleven items:

| # | Item | Doc 09 §4.3 said | Measured | Owner |
|---|---|---|---|---|
| 1 | `COMBAT_HOTSEAT` | *"`canAct` is its only reader"* (`combatTypes.ts:487`) | ❌ **WRONG — two readers.** `combatModel.ts:50, 292` (`canAct`) **and `CombatCardSlots.tsx:197, 414`** (`const redactable = !COMBAT_HOTSEAT`). See D.2. | X.1 / B.6 |
| 2 | `canAct`'s `\|\| side === 'viewer'` branch | delete, gate on the local seat | ✅ but **`canAct` is not deleted** — it is rewritten. See D.3. | X.2 |
| 3 | `arrangementComplete` / `supportAssignmentComplete` / `cardPlacementComplete` | delete; enablement from `legal` | ✅ **confirmed by measurement** — an incomplete phase means the `Confirm*` command is absent from `legal` (doc 01 §C.2). The *reason strings* survive as state descriptions. | X.2 / B.7 |
| 4 | `COMBAT_STEP6_FIRST_PLACER` | mirror `mustPlayCardsFirstFaceUp` | ✅ one line, one reader (`combatStore.ts:82, 499, 505, 508`). Note the mirror is needed **only for the mock path** — live gets `awaiting` from the server. | X.1 / X.3 |
| 5 | `CombatState.resolvedRows` | delete; the frame carries it | ❌ **WRONG.** `isSkirmishResolved` is client-derivable (doc 01 §A.5), so the field is **kept and re-sourced** in `projectBattle`. Deleting it would force rewrites of `CombatSkirmishClickTargets.tsx:126` and `CombatCommands.tsx:218` for nothing. | A.1 |
| 6 | `CombatSkirmish.attackerUnit`/`.defenderUnit`'s `\| null` | delete; *"a projected frame never produces it"* | ❌ **WRONG.** A projected frame **does** produce it — a destroyed front-line unit (doc 01 §A.6). The widening stays. | — (no change) |
| 7 | `hands.opponent` + `selectOpponentHand` + `NO_HANDS.opponent` + `CombatHands.tsx`'s opponent-drag branch | **missing from §4.3** (named only in deviations §1.7 and in `combatTypes.ts:308`, which cites §4.3 for an item §4.3 does not contain) | **DELETED — ahead of schedule, by a maintainer requirement, not by X.1.** See the CORRECTION immediately below this table. | ~~X.1 / X.3 / B.5~~ **done** |

> **CORRECTION (a later, cross-cutting task — maintainer requirement, not any numbered milestone
> above): item 7 is already deleted.** The maintainer ruled directly on the UI: *"the current player
> is always on the right side — therefore we only need to be able to drag and drop cards from the
> right hand."* That removes item 7's entire premise (the hot seat needing something to drag during
> the opponent's turn) regardless of whether a real server exists yet, so it was done immediately
> rather than waiting for X.1/X.3/B.5. `hands.opponent`, `selectOpponentHand`, `NO_HANDS.opponent`,
> and `CombatHands.tsx`'s opponent-drag branch are all gone — `grep -rn
> 'hands\.opponent\|selectOpponentHand'` in `src/` now finds only comments/doc references, no live
> code. **Items 1–6 and 8–11 in the table above are unaffected — X.1 (and X.2–X.4) still own
> everything else on this list**, including `COMBAT_HOTSEAT` and `COMBAT_STEP6_FIRST_PLACER`, which
> this task deliberately left alone (see `state/combatTypes.ts`'s own header for why those two still
> need X.1's part-two flip rather than an early delete).
| 8 | `combatStore`'s eight mutating actions, **in live mode** | **missing** | **NOT deleted — gated.** They are the mock path (README E2). The live branch is additive at the gesture entry point. | B.2 / B.7 / B.8 |
| 9 | `canDragUnit` / `canDropUnitOn` | **missing** | **DELETED after the consumers move to the `legal`-backed gate** (doc 01 §C.3). One branch even carries an engine citation (`combatModel.ts:335-337`) — the tell that it is a rulebook. | X.2 |
| 10 | `resolveSkirmish`'s `faceUp = true` flip | **missing** | **Wrong semantics** (doc 01 §A.5/§A.10) — resolution removes cards, it does not reveal them. Kept for mock, never runs live. Its doc comment must stop claiming engine semantics. | X.3 |
| 11 | `combatCardFace`'s opponent-with-an-id branch | **missing** | **One line changed** (doc 01 §A.10) — against a redacted frame, `faceUp ? 'faceUp' : 'back'` hides information the server chose to give us. | A.3 |

**Verdict on README D4's *"the hookup iteration has nothing to delete."*** It does not hold, and it
did not hold from wave 2 onward — wave 2 itself replaced it with the five-item list. What is
genuinely true, and worth keeping, is the **narrow** claim: *no client-side rulebook decides whether
a particular drop is allowed*. A third supporter, a lone reinforcement card, any attacker/defender
pairing — none was ever checked, so none has to be unwound. What has to go is a different category:
**four ported predicates and one gate table that decide whether a gesture is *offered*.** They were
correct while there was no server to ask; they are exactly what `legal` replaces.

### D.2 What replaces `COMBAT_HOTSEAT` — two seams, not one

The flag does two jobs. Deleting it as one thing deletes the honesty rule by accident.

**Job 1 — who may act.** `canAct(s, side)` (`combatModel.ts:290`):

```ts
// TODAY
export function canAct(s: CombatState, side: CombatSide): boolean {
  if (actingSide(s) !== side) return false
  return COMBAT_HOTSEAT || side === 'viewer'
}
```

Doc 09 §2.4 says *"flip `COMBAT_HOTSEAT` to `false` and delete the `|| side === 'viewer'` branch;
gate on the local seat instead."* Follow it literally and you get `return side === 'viewer'` — which
is *already what the flag's `false` arm does*, because `CombatState.viewer` **is** the local seat
(`wire.player`, doc 01 §A.2). So the whole body collapses:

```ts
// PART TWO — mock and live both, one body, no flag
export function canAct(s: CombatState, side: CombatSide): boolean {
  return actingSide(s) === side && side === 'viewer'
}
```

⚠ **And that makes `canAct` mock-hostile**, which is the thing to notice. Under mock the fixture
makes the viewer the DEFENDER on purpose (doc 06 §3, so D3's handedness invariant is genuinely
tested), so four of the six turns become undriveable and `EXAMPLE_BATTLE` stops being a usable demo.
Two honest options:

| Option | Verdict |
|---|---|
| **(a)** Keep the flag, rename it `COMBAT_LOCAL_DRIVES_BOTH_SIDES`, and make it **mock-only**: `return actingSide(s) === side && (side === 'viewer' \|\| !liveModeActive())`. | **RECOMMENDED.** The hot seat is exactly what mock mode needs and exactly what live mode must not have. `combatModel.ts` is `state/**` and may import `live/liveGestures`'s `liveModeActive()` (the same allowed direction `state/startingForcesStore.ts` already uses for `sc-console/core`). Mock demos keep working; live is strictly the seated player. |
| **(b)** Delete the flag, flip `EXAMPLE_BATTLE` to make the viewer the attacker. | Rejected: it throws away the one thing the fixture was built to test (doc 09 §2.2 option (c), rejected there for the same reason), and it would silently weaken ~40 existing assertions. |

**Job 2 — is this state redactable.** `CombatCardSlots.tsx:414`'s `const redactable = !COMBAT_HOTSEAT`
decides whether an opponent's `null` card slot renders as an empty outline (complete local state) or
a card back (a redacted frame). This is **not** about who may act; it is about *where the state came
from*. Replace it with the honest question:

```ts
const redactable = useIsLiveMode()   // liveReact.ts:73
```

A wire-sourced `CombatState` is redactable; a fixture-sourced one is not. `combatCardFace.ts`'s
`describe('THE HONESTY RULE — redactable state', …)` block already pins both regimes, so this is a
one-line re-source with existing coverage, **not** a new decision. ⚠ It is also a **visible
behaviour change in live mode**: every unplaced opponent card slot becomes a card back. That is
correct and it is the point — but a live-run reviewer who has only ever seen the prototype will read
it as "the opponent already placed everything," so it belongs in the live script's expectations
(§4.5, step 9).

### D.3 What the "seated player" actually is

`CombatState.viewer = wire.player`. That is the seat this browser holds, and it is the same value
`liveStore.legalSeat` is keyed on (`liveStore.ts:42, 59-64`). No new concept, no new store field, no
seat picker.

**A spectator** (viewer is neither attacker nor defender) is now genuinely reachable in a >2-player
game, where the prototype's fixture could never produce one. Everything already handles it:
`viewerBattleSide` returns `null`, the `?? 'ATTACKER'` fallback puts the attacker on the right
(`combatModel.ts:100, 118, 221, 278`), `canAct` returns `false` for both sides, and `legal` is empty
for a non-participant (`Rejection.NotABattleParticipant`, `Rejection.java:667`). `resolvedRows` is
empty for a spectator (doc 01 §A.5). **The one thing to add is a label**: `CombatCommands.tsx` says
*"Watching"* rather than *"Attacker (X): pair front-line units"* when `canAct` is false for both
sides. Without it, a spectator sees a status line addressed to somebody else and a dead Confirm
button.

> **CORRECTION (interaction-gating pass, pre-iteration9).** This paragraph's claim that "`canAct`
> returns `false` for both sides" for a spectator was **not true when written** — measured, not
> assumed. `actingSide` folds a spectator's screen side through the same `viewerBattleSide(s) ??
> 'ATTACKER'` fallback `sideOfUnit` uses, so `actingSide(s)` still resolves to a real `CombatSide`
> (`'viewer'` whenever the ATTACKER is acting, since the spectator rule seats the ATTACKER on the
> right) rather than `null`. `canAct`'s old body was `if (actingSide(s) !== side) return false;
> return COMBAT_HOTSEAT || side === 'viewer'` — the `side === 'viewer'` shortcut assumed `'viewer'`
> always meant "the real local viewer's own seat," which is only true for a genuine participant. For
> a spectator it returned `true` whenever the ATTACKER was acting, hot seat or not: a spectator could
> drag units and click-resolve skirmishes. Fixed (interaction-gating pass, `src/state/combatModel.ts`)
> by adding `isSpectator(s)` (`viewerBattleSide(s) === null`, a named export) and refusing outright
> before the hot-seat/viewer shortcut: `if (isSpectator(s)) return false`. This makes the paragraph's
> claim true GOING FORWARD; A.1/B.7 (below) can rely on it as stated. The "Watching" label and the
> `legal`-driven Confirm gate are still iteration9's own scope (this wave has no server, no `legal`
> array) — `CombatCommands.tsx`'s interaction-gating pass instead suppresses the whole Confirm
> affordance for `isSpectator(state)`, leaving the existing status line (which already names the real
> actor, never the spectator) as the only visible cue; B.7 replaces that with the "Watching" copy once
> `legal` exists.

### D.4 The fixtures and the debug menu — kept, gated

**Kept** (README E8): `EXAMPLE_BATTLE`, `EXAMPLE_BATTLE_WIDE`, `exampleBattle.test.ts`, and every
hand-authored `CombatState` literal across the suite. They are the reason the viewport is testable
without a Java server, and with X.2 option (a) they still drive all six turns.

**Gated:** `TopBar.tsx`'s two debug items render only when `!useIsLiveMode()`. Two reasons, and the
second is the real one:

1. Honesty — with a live session connected there is a real battle to show, and the button would
   replace it with a fiction.
2. **Correctness** — §E's observer calls `openCombat(projectBattle(...))` on every accepted reseed.
   A debug fixture opened alongside it would be silently overwritten on the next frame, which reads
   as "the debug button doesn't work" and costs somebody an afternoon.

⚠ One fixture change is required: `EXAMPLE_BATTLE` gains `pendingDecision: false` and
`mustPlayCardsFirstFaceUp: null` (the two new `CombatState` fields, doc 01 §A.11). `EXAMPLE_BATTLE`
keeps its deliberately-stale `awaiting: 'DEFENDER'` at `ESTABLISH_SKIRMISHES` — that negative
control is more valuable now, not less, because §A.7 confirms real frames carry exactly that.

---

## §E — Opening and closing for real

### E.1 The trigger

**Open when `topFrame(wireView)['@kind'] === 'BattleFrame'`. Close when it isn't.** That is the
engine's own definition of "a battle is in progress" — there is no battle id and no nullable battle
object; the frame's presence at stack position 0 *is* the state
(`BattleDecider.currentBattleFrame`, `BattleDecider.java:2599-2603`;
`LegalCommandGenerator.openBattleFrame`, `:1669-1675`). Push: `applyOrderTokenPlacedInBattle`
(`BattleApplier.java:43-51`) at `stack.plus(0, …)`. Pop: `applyBattleConcluded` (`:94-98`) at
`stack.minus(0)`.

`projectBattle` returning non-`null` **is** the predicate (doc 01 §A.1) — no second "is there a
battle" function to drift out of agreement with it.

### E.2 Where it is observed

`liveReact.ts` gains `useCombatLifecycle(): void`, modelled line-for-line on
`useStartingForcesLifecycle()` (`liveReact.ts:641-668`) — the repo's own precedent for *"a hook that
exists purely for its effects"*:

```ts
export function useCombatLifecycle(): void {
  const live = useIsLiveMode()
  const wireView = useLiveStore((s) => s.wireView)
  const catalog = useGameStore((s) => s.catalog)
  const projection = live && wireView ? projectBattle(wireView, catalog) : null

  useEffect(() => {
    if (projection) {
      useCombatPairDraftStore.getState().clear()   // §B.3's lifecycle rule
      useCombatStore.getState().openCombat({ ...projection.state, open: true })
    } else if (useCombatStore.getState().open && live) {
      useCombatStore.getState().close()
    }
  }, [projection, live])
}
```

Three properties, each deliberate:

- **It reseeds on every accepted frame, not only on the transition.** That is the whole point:
  hookup guide §2.4's reseed loop is the only update path, and `openCombat` is *"a full reseed, not
  a merge"* by contract (`combatStore.ts:146-152`) — which is exactly the right semantics here and
  the wrong one for the debug button (`TopBar.tsx:39-50` already documents that asymmetry).
- **`else if (… && live)`** — the close branch never fires in mock mode, so a debug-opened viewport
  is not closed by a hook that has no opinion about it.
- **No `prevRef`.** `BuildOverlay`'s and `useStartingForcesLifecycle`'s `prevRef` exist to detect a
  *change*; this hook wants the *current* state on every frame. A `prevRef` here would be the
  optimization that reintroduces the second update path.

**Mounted from `<CombatViewport/>`**, which `HudOverlay.tsx` already mounts **unconditionally**
(`CombatViewport.tsx:36-42`). This is the discipline the brief names and this repo states three
times in identical words — *"a component that must OBSERVE a step transition cannot be mounted
behind that step"* (`FactionPicker.tsx:1-6`, `SetupStaging.tsx:1-7`, `BuildOverlay.tsx:52-58`).
`CombatViewport.tsx:38-42` already notes that its own unconditional mount was *"consistency"* rather
than necessity, since the debug button needed no observation. **That is no longer true**: the mount
is now load-bearing, and its header must say so.

> ### ⚠⚠ CORRECTION (A.4/E.1, as built) — the sketch above does not compile, and would not
> ### terminate. Two changes; the behaviour it specifies is unchanged.
>
> **1 — `[projection, live]` as the effect's deps is an infinite render loop.** `projectBattle`
> allocates a fresh object on every render, so the deps differ every render. The effect calls
> `openCombat`, which `set()`s a brand-new `combatStore` state; `CombatViewport` subscribes to that
> store **wholesale** (its own header says why); it therefore re-renders; the hook re-runs, allocates
> another projection, and the effect fires again — forever. Nothing about this is subtle once the
> two facts are put side by side, and no existing test would have caught it (the loop only closes
> once the hook is mounted *inside the component that subscribes to what it writes*, i.e. only in
> E.1's real wiring).
>
> **As built, the projection is computed INSIDE the effect**, keyed on the three inputs that
> actually move when a frame lands:
>
> ```ts
> export function useCombatLifecycle(): void {
>   const live = useIsLiveMode()
>   const wireView = useLiveStore((s) => s.wireView)
>   const catalog = useGameStore((s) => s.catalog)
>
>   useEffect(() => {
>     const projection = live && wireView?.state?.flow ? projectBattle(wireView, catalog) : null
>     if (projection) {
>       noteCombatReseed()
>       useCombatStore.getState().openCombat({ ...projection.state, open: true })
>       return
>     }
>     if (live && useCombatStore.getState().open) useCombatStore.getState().close()
>   }, [live, wireView, catalog])
> }
> ```
>
> **The reseed-on-every-frame property is untouched**, and this is emphatically *not* the `prevRef`
> §E.2 forbids: no dep is compared against a previous value, and every run reseeds
> unconditionally. A new accepted frame **is** a new `wireView` identity (`liveStore.setProjection`
> replaces the object on every seed), so "once per frame" and "once per `wireView` change" are the
> same statement. `liveReact.test.tsx` pins it directly: three identical frames produce three
> `openCombat` calls, and `close` is never called across a reseed.
>
> (`wireView?.state?.flow` is the `safeTopFrame` degrade — `projectBattle` → `topFrame` indexes
> straight into `view.state.flow.stack` with no guard of its own, and an incomplete view must read
> as "no battle", never throw inside an effect.)
>
> **2 — `useCombatPairDraftStore.getState().clear()` cannot live in this hook.** The draft store is
> `hud/combat/combatPairDraftStore.ts` by §4.1's own ownership row, and `live/**` may not import
> `hud/**` (`importBoundary.test.ts`, which must pass unmodified). The rule the line expresses —
> *"`clear()` on EVERY accepted reseed, not on a diff, not on a guess about which pairing landed"* —
> is kept, with the clearing moved to the store's own owner:
>
> - `liveGestures.ts` holds a module-scope **reseed epoch** (`noteCombatReseed()` /
>   `combatReseedEpoch()` / `subscribeCombatReseed()`), the same bookkeeping-for-one-call-site shape
>   as that file's `lastPointer` / `lastObservedSetupStep`.
> - `useCombatLifecycle` bumps it **immediately before** `openCombat`, so the signal fires at exactly
>   the instant §B.3 specified.
> - `liveReact.ts` exposes `useCombatReseedEpoch(): number` (a `useSyncExternalStore` subscription).
>   **B.2 clears the draft on every change of that number.** It is also the mid-drag reseed signal
>   §E.4 describes, for any consumer that needs one without diffing `CombatState`.

### E.3 A frame arriving while the viewport is closed

**It opens it.** The observer is mounted whether or not the viewport is showing, so there is no such
thing as "a frame the viewport missed." The user is dropped into combat the moment the server says
a battle started, which is the correct behaviour — combat is not optional and the player has
mandatory turns in it.

**Closing.** The `×`/Escape/back button calls `combatStore.close()` (`CombatHeader.tsx:165`), which
sets `open: false` and nothing else. In live mode the next accepted frame **reopens it**, because
the observer's open branch is unconditional. That is deliberate and must be stated in the UI:

> **Decision: in live mode the back button reads "Minimize", not "← Back", and reopens on the next
> frame.** A battle you can permanently dismiss is a battle you can get stuck outside of — the
> defender's `ConfirmSupport` is *mandatory* (`Command.java:653-663`: the defender must confirm even
> with nothing to assign), so a dismissed viewport is a hung game. Minimizing to peek at the map for
> one frame is a legitimate need; dismissing is not. `close()` itself is unchanged.

If the maintainer prefers a persistent dismiss, the smallest honest form is a `dismissedUntilFrame`
scalar in the observer — **not** a change to `close()`. Recorded, not built.

### E.4 The frame arriving *while a drag is in flight*

Combat's gestures are dense and each submit takes ~1 RTT, so a reseed landing mid-drag is routine
rather than exotic. `openCombat` replaces `skirmishes`, `units` and `staging` wholesale under a drag
that is holding a `unitId`.

Nothing breaks, for one measured reason: **the drag payload carries an id, not an object**
(`CombatUnitDragPayload.unitId`, `combatTypes.ts:395`), and `projectView.ts:1-15`'s stability
contract (*"stable ids … so React keys and **in-flight drags** stay coherent across re-seeds"*) is
why doc 01 §A.9 derives `CombatUnit.id` from the wire `UnitId`'s own components rather than from an
array position. The drag resolves against whatever the current state says.

Two cases the release must handle, and both already degrade correctly:
- The unit **moved** (someone else's command placed it): the release's matcher finds no candidate,
  `reportUnitDropMiss`'s honest toast fires. Not a silent snap-back.
- The unit **vanished** (destroyed): `candidateSlotsFor`'s gate returns `[]` for an unknown id
  (`combatDrop.ts:146-147` already contracts this), and doc 01 §A.6's degrades keep the render alive.

**Acceptance line, because this is the class the prototype cannot have:** a test that starts a drag,
applies a full `openCombat` reseed mid-drag, and asserts the release resolves against the *new*
state without throwing.

---

## §F — Execution

### 4. Milestones, waves, ownership

#### 4.1 File ownership — the collision map

**Every file has exactly one owning milestone. No file appears twice.**

| File | Owner | Notes |
|---|---|---|
| `../ui-console/src/core/model/view.ts` + `format/fixtures.ts` | **P.1** | The ONLY change in the sibling checkout, ever. Own PR to `ui-console` `main`. |
| `src/state/combatTypes.ts` **(new)** | **P.2**, amended by **X.1** | The eight wire-shaped declarations, moved verbatim. **The one file with two owners, deliberately** — iteration 8's `combatTypes.ts` row has the same exception (*"amendable later by whoever finds a type wrong"*), for the same reason: types must land before anything is exercised and be correctable after. P.2 moves; X.1 adds `pendingDecision`/`mustPlayCardsFirstFaceUp` and deletes `hands.opponent`/`COMBAT_HOTSEAT`/`COMBAT_STEP6_FIRST_PLACER`. **No third milestone touches it.** |
| `src/hud/combat/combatTypes.ts` | **P.2** | Becomes a re-export + the presentational types. **P.2 is a pure move; no field changes.** |
| `src/engine/types.ts` | **P.3** | One optional field on `UnitDef`. Nothing else — this file is shared with everything. |
| `src/live/projection/projectCatalog.ts` (+test) | **P.3** | One line at `:490`. |
| `src/live/projection/projectBattle.ts` (+test) **(new)** | **A.1** | |
| `src/live/projection/projectView.ts` (+test) | **A.1** | Only the `ProjectionIndex` field (doc 01 §A.9). Additive. |
| `src/live/commandBridge.ts` (+test) | **A.2** | Append-only headed section, six matchers. |
| `src/hud/combat/combatCardFace.ts` (+test) | **A.3** | One branch (doc 01 §A.10). |
| `src/live/liveGestures.ts` (+test) | **A.4** | Append-only headed section: the two gate predicates + the submit functions. |
| `src/live/liveReact.ts` (+test) | **A.4** | Append-only headed section: `useCombatLifecycle`, `useCombatUnitDraggable`. |
| `src/hud/combat/combatDrop.ts` (+test) | **B.1** | The `gate` parameter. ⚠ Breaks 3 call sites until B.2/B.3. |
| `src/hud/combat/CombatViewport.tsx` | **E.1** | Mounts `useCombatLifecycle()`; header updated (§E.2). |
| `src/hud/combat/CombatDragContext.tsx` | **B.2** | Live release branch. |
| `src/hud/combat/combatPairDraftStore.ts` (+test) **(new)** | **B.2** | Doc 01 §B.3. |
| `src/hud/combat/CombatDragGhost.tsx` | **B.3** | Pass the gate. |
| `src/hud/combat/CombatSlotHighlights.tsx` | **B.3** | Pass the **same** gate (doc 01 §C.3's invariant). |
| `src/hud/combat/CombatStagingArea.tsx` | **B.4** | Drag source via the hook; render the draft's held units. |
| `src/hud/combat/CombatUnitSlots.tsx` | **B.4** | Drag source via the hook. |
| `src/hud/combat/CombatHands.tsx` (+css) | **B.5** | Delete the opponent-drag branch. |
| `src/hud/combat/CombatCardSlots.tsx` | **B.6** | `redactable` re-source; no slots on a resolved row. |
| `src/hud/combat/CombatCommands.tsx` (+css) | **B.7** | Confirm from `legal`; reason split; pending/spectator messages. |
| `src/hud/combat/CombatSkirmishClickTargets.tsx` | **B.8** | Submit `ResolveSkirmish`. |
| `src/state/combatModel.ts` (+test) | **X.2** | Degrades + the deletions. **Lands after every consumer has moved.** |
| `src/state/combatStore.ts` (+test) | **X.3** | `hands.opponent` removal, `mustPlayCardsFirstFaceUp`, comment corrections. |
| `src/hud/combat/fixtures/exampleBattle.ts` (+test) | **X.4** | Two new fields. |
| `src/hud/top/TopBar.tsx` (+css) | **X.4** | Mock-only gate on the two debug items. |
| `src/live/projection/__fixtures__/battleView.*.json` **(new)** | **V.1** | The captured golden frames (§4.5). |

> **⚠ CORRECTION (A.2) to this table's own `src/live/commandBridge.ts` row and to §4.4's
> acceptance row below.** Both say "six matchers." Doc 01 §B.2's own table — the more detailed,
> more authoritative spec this milestone was pointed at — names **eight** distinct matcher
> functions for the eleven in-scope commands, and gives two of them (`matchPlaceCombatCard`,
> `matchBattleConfirm`) the SAME name across multiple table rows specifically to signal "these
> rows share one function"; the other six rows (`matchPairSkirmish`, `matchUnpairSkirmish`,
> `matchAssignSupport`, `matchUnassignSupport`, `matchUnplaceCombatCard`, `matchResolveSkirmish`)
> each get their OWN distinct name, which is doc 01's own signal that they do NOT combine further.
> Counting: `PairSkirmish`(1) + `UnpairSkirmish`(1) + `AssignSupport`(1) + `UnassignSupport`(1) +
> `PlaceStandardCard`+`PlaceReinforcementCard`(1, `matchPlaceCombatCard`) + `UnplaceCombatCard`(1) +
> `ConfirmArrangement`+`ConfirmSupport`+`ConfirmCardPlacement`(1, `matchBattleConfirm`) +
> `ResolveSkirmish`(1) = **8 functions, 11 commands**. Shipped exactly that way, in
> `src/live/commandBridge.ts`'s new headed section: `matchPairSkirmish`, `matchUnpairSkirmish`,
> `matchAssignSupport`, `matchUnassignSupport`, `matchPlaceCombatCard`, `matchUnplaceCombatCard`,
> `matchBattleConfirm`, `matchResolveSkirmish`. "Six" was this doc's undercount of doc 01's own
> table, not a design decision anyone made on purpose — nothing here combines `AssignSupport`/
> `UnassignSupport` or `PlaceStandardCard`/`UnplaceCombatCard`-family commands the way
> `matchUnitDrop` combines `MoveUnit`/`TransportUnit`, because doc 01 never asked for that and the
> gestures (a drop vs. a drag-back) are not the same physical mechanic the way a same-vs-different
> planet drop is.

> ### AS BUILT (A.4) — the exact surface B.1–B.8 and MK.6 code against.
>
> `src/live/liveGestures.ts`, new headed section (all synchronous, all gated on `liveModeActive()`,
> all no-ops in mock mode):
>
> ```ts
> export interface CombatSlotRef { row: number; kind: string }
> export type CombatCardSlotName = 'standard' | 'reinforcement'
>
> // gates (doc 01 §C.3 — `canDragUnit`/`canDropUnitOn`'s live replacements)
> export function combatAcceptsUnitDrag(unitId: string): boolean
> export function combatAcceptsUnitDrop(unitId: string, slot: CombatSlotRef): boolean
> export function combatFrontLineRowOf(unitId: string): number | null   // the SERVER's row index
>
> // presence checks (B.7's `disabled`, B.8's click target)
> export function combatConfirmCandidate(step: CombatBattleStep): Command | null
> export function combatAcceptsResolveSkirmish(skirmishIndex: number): boolean
>
> // submits — one per matcher, 0 -> honest toast (pair) or silent no-op, 1 -> submitAndReport
> //           verbatim, >1 -> the shared chooser
> export function submitCombatPairSkirmish(attackerUnitId: string, defenderUnitId: string): void
> export function submitCombatUnpairSkirmish(skirmishIndex: number): void
> export function submitCombatAssignSupport(unitId: string, skirmishIndex: number): void
> export function submitCombatUnassignSupport(unitId: string): void
> export function submitCombatPlaceCard(skirmishIndex: number, card: CardId, slot: CombatCardSlotName): void
> export function submitCombatUnplaceCard(skirmishIndex: number, slot: CombatCardSlotName): void
> export function submitCombatConfirm(step: CombatBattleStep): void
> export function submitCombatResolveSkirmish(skirmishIndex: number): void
>
> // the reseed epoch — see §E.2's CORRECTION
> export function noteCombatReseed(): void
> export function combatReseedEpoch(): number
> export function subscribeCombatReseed(listener: () => void): () => void
> ```
>
> `src/live/liveReact.ts`, new headed section:
>
> ```ts
> export function useCombatLifecycle(): void        // mounted by CombatViewport (E.1)
> export function useCombatUnitDraggable(unitId: string): boolean   // live: legal; mock: canDragUnit
> export function useCombatReseedEpoch(): number    // B.2's draft-clear signal
> ```
>
> Two notes for the B-wave:
> - **`useCombatUnitDraggable` owns the mock/live branch**, so `CombatStagingArea.tsx` and
>   `CombatUnitSlots.tsx` (B.4) call it and nothing else — no `useIsLiveMode()` of their own, no
>   `canDragUnit` import.
> - **In live mode the release handler must call a `submitCombat*` function and mutate nothing.**
>   `liveGestures.test.ts` asserts referential identity of `useCombatStore.getState()` across every
>   one of the eight submits; B.2's own "no `combatStore` action runs" assertion is the other half of
>   the same guarantee. There is no rollback path anywhere, because the §E reseed is the only writer.
>
> **CORRECTION (B.4, as built) — "call it and nothing else" undercounts what calling a HOOK per unit
> actually requires.** `useCombatUnitDraggable` is a React hook (it calls `useIsLiveMode`,
> `useCombatStore`, `useLiveLegalSeq` internally). Both consumers render a *variable-length* list of
> units — a side's `staging` array, a battle's placed front-line/support units — so calling the hook
> once per unit **inline inside the parent's own `.map()`** would call a different number of hooks on
> different renders of the SAME component instance, which the Rules of Hooks forbid outright (React
> throws "Rendered fewer/more hooks than during the previous render" the moment the count changes).
> **As built**, both files extract a real per-unit CHILD component — `CombatStagingUnitTile`
> (`CombatStagingArea.tsx`) and `PlacedUnitGroup` (`CombatUnitSlots.tsx`) — keyed on `unit.id`, and
> call `useCombatUnitDraggable(unit.id)` exactly once inside each. This is not a new pattern:
> `scene/map/AreaMarkers.tsx`'s `AreaDropTarget` already calls `useUnitDropHighlight` (and three
> siblings) once per mapped area for the identical reason. The parent component still calls `combat =
> useCombatStore()` once for its own list-building `useMemo`s (`selectStaging`/`placedUnits`), so
> `useCombatUnitDraggable`'s own internal `useCombatStore()` subscription is a second, independent
> read of the same global store from each child — harmless (zustand subscriptions are cheap;
> H3 is about a *selector allocating*, not about a whole-store read existing twice), not a violation
> of anything this doc names.

Not on this list, and therefore not to be touched: everything under `src/scene/**`,
`src/console/**`, `src/hud/build/**`, `src/hud/common/**`, and
`src/hud/combat/combatSceneLayout.ts` / `combatLayout.ts` / `combatPan.ts` /
`combatCardGeometry.ts` / `combatCardPreview*` / `CombatScene.tsx` / `CombatChrome.tsx` /
`CombatSkirmishRows.tsx` / `CombatHeader.tsx` / `CombatCameraRig.tsx` / `CombatBackdrop.tsx` /
`CombatPanRail.tsx` / `CombatModulesStrip.tsx`. **If a milestone finds itself editing one, stop** —
either the plan is wrong (write a `CORRECTION`) or the milestone has grown.

#### 4.2 Waves and the dependency graph

```
W0  P.1  ui-console: CardPlacement.faceUp  ──────────────────►  (1 agent, blocks A.1)
     ├─► P.2  state/combatTypes.ts move + re-export   ┐  (P.2 ∥ P.3, neither needs P.1)
     └─► P.3  UnitDef.assist + projectCatalog         ┘
              │
W1            ├─► A.1  projectBattle + ProjectionIndex   ┐
              ├─► A.2  commandBridge matchers            │  3 agents, fully parallel
              └─► A.3  combatCardFace branch             ┘
                      │
W2                    └─► A.4  liveGestures + liveReact  ─────►  (1 agent; needs A.1 + A.2)
                              │
W3                            ├─► B.1  combatDrop gate parameter   ┐  2 agents
                              └─► E.1  CombatViewport mounts the   ┘
                                       lifecycle hook
                                      │
W4    ┌───────────────────────────────┴────────────────────────────────┐
      │ B.2 drag context + pair draft   B.3 ghost + highlights          │
      │ B.4 staging + unit slots        B.5 hands                       │  7 agents,
      │ B.6 card slots                  B.7 commands bar                │  one file each
      │ B.8 click targets                                               │
      └───────────────────────────────┬────────────────────────────────┘
                                      │
                            ⚑ LIVE SMOKE RUN (§4.5) — here, not at the end
                                      │
W5                            ├─► X.1  type edits (combatTypes) ─┐ serial-ish:
                              │                                   │ X.1 first, then
                              ├─► X.2  combatModel deletions      │ X.2 ∥ X.3 ∥ X.4
                              ├─► X.3  combatStore                │
                              └─► X.4  fixtures + TopBar gate    ─┘
                                      │
W6                            └─► V.1 golden frames ─► closing phase (§4.6)
```

**Practical sizing.** W1's A.1 is the largest single piece in the iteration (~40% of its new tests).
W4 is where the wall-clock goes but it is the widest parallelism. W5 is small and mechanical *only
if* W4 actually finished — an `X.2` that finds a surviving `canDragUnit` caller has caught a W4
milestone that did not do its job, and should say so rather than patch around it.

**W3's deliberate breakage.** B.1 changes `candidateSlotsFor`/`resolveCombatRelease`'s signature and
`npx tsc` will show 3-arg-call errors in `CombatDragContext.tsx`, `CombatDragGhost.tsx` and
`CombatSlotHighlights.tsx` until B.2/B.3 land. **This is the documented shape of the dependency
graph, not a defect in that commit** — the identical convention iteration 8's F.4 used
(`combatDrop.ts:24-31`). The orchestrator holds the green bar at the wave boundary, not at every
commit inside W3→W4.

> ⚠ **A required parameter, never an optional one with a default.** Making `gate` optional and
> defaulting it to `canDropUnitOn` would keep the build green and silently run **mock legality in
> live mode** at any call site that forgot to pass it. A compile error is the cheapest possible
> version of that bug.

#### 4.3 Hazards

Carried forward from [`../iteration8/08-execution-guide.md`](../iteration8/08-execution-guide.md)
§0 with their original numbers, plus new ones from **H9** (iteration 8 used H1–H8).

| # | Hazard | The rule |
|---|---|---|
| **H1** | **The sibling `ui-console` checkout.** `package.json` resolves `sc-console` as `file:../ui-console` with a `prebuild` rebuild. Any agent leaving it on a feature branch breaks **every other agent's build** with confusing `TS2741`s. Cost iteration 6 two rounds of phantom failures. | ⚠ **UPGRADED: this iteration deliberately changes `ui-console` (P.1).** It is therefore the one iteration where "`../ui-console` is not on `main`" might be legitimate. The rule: **P.1 is a single-owner, hard-sequenced milestone that merges to `ui-console`'s `main` before any other agent branches.** Nobody else touches that checkout at any point. Before reporting a build failure: `git -C ../ui-console status` — if it is on a branch, P.1 is in flight; wait, do not "fix" it. |
| **H3** | **A zustand selector that allocates.** Iteration 7 shipped one and got a **blank page on every load** — crash-class, invisible to the whole unit suite. | Live. `useCombatLifecycle` computes `projectBattle(...)` **in the hook body**, not in a selector — it allocates a whole `CombatState` per call. The subscriptions are `useLiveStore((s) => s.wireView)` (a field read) and `useGameStore((s) => s.catalog)` (a field read); the projection happens after. `combatPairDraftStore`'s `rows` must be replaced, never mutated, and hoisted-empty on clear — `combatStore.ts:86-102`'s discipline, applied from line one. |
| **H4** | **"Reuse X" read as "reuse the outermost shell".** Iteration 7 reimplemented a staging area with text labels where real 3D renderers existed; the owner found it in live play. | Every reuse in this plan names the specific function: `submitAndReport`, `submitDirect`, `toastLinesForOutcome`, `reportUnitDropMiss`, `openConfirmFor`, `resolveSceneDropTarget`, `engineToUiPlanetId`, `unitOwner`, `topFrame`. **A hand-rolled `fetch`, a bespoke toast, or a second rejection formatter is a failed milestone**, however green. State in the commit message which of them the milestone routes through. |
| **H5** | **Plan-doc geometry is itself wrong sometimes.** Iteration 7's ghost pre-rotation: a negative control measured 192/256 cases disagreeing; the 64 that agreed were the identity case. | This iteration writes almost no geometry — but it writes a **projection**, which is the same class of thing: arithmetic over a shape nobody has seen. **Every `projectBattle` field mapping needs a non-identity case**: ≥2 skirmishes, asymmetric supporter counts, a padded row, a dangling unit id, a resolved row, a spectator viewer, an engine planet id that differs from its ui id. A test suite whose only fixture is a 1-row symmetric battle proves almost nothing. |
| **H7** | **The camera fit vs. band 4.** `combatSceneLayout.ts`'s five camera constants were numerically re-solved twice against a live-measured band-3 window, and are **frozen** (deviations §1.2, §15.9). | Unchanged and still frozen. ⚠ **New pressure:** real battles have row counts the prototype never rendered. `COMBAT_CAMERA_DISTANCE_MAX = 21` *"still binds at 6 rows"* — a 7-row battle is out of the fit's solved range. **Do not retune here.** Record the row count and the symptom in `live-verification.md` and file it; a retune inside a hookup iteration is how a projection bug gets blamed on a camera. |
| **H9** | ⚠⚠ **Asynchronous frames vs. optimistic local state — the class the prototype cannot have.** `combatStore`'s eight actions are local, synchronous, and unconditional. Against a real server every one of them is a client-side claim about the board that an authoritative frame may contradict ~1 RTT later. | **§4.4 in full.** In one line: **there is no optimistic state and therefore no reconciliation.** Live mode submits and waits; the reseed is the only writer. The one client-local artifact — `combatPairDraftStore` — is a *gesture buffer*, not a board claim, and is cleared unconditionally on every reseed. A milestone that adds a `viewSeq` subscription, a diff, or a "did my command land" check has built hookup guide §2.4's forbidden second update path. |
| **H10** | **The no-optimism decision has never been stress-tested at combat's gesture density.** The map's precedent is one drag per turn; combat is up to a dozen drops across six turns, each with a ~1-RTT snap-back-then-appear. | Ship it as-is and **measure it in the live run** (§4.5 step 12). The named fallback if it reads badly is **not** optimism: it is a *provisional ghost* on the `placementStore.pending` model (`state/placementStore.ts:20-26`) — additive-only, created at release, removed unconditionally when its own `await` resolves, never reconciled against a frame. That is a follow-up milestone with its own plan, not a W4 improvisation. |
| **H11** | **`actingBattleSide` looks like it could be simplified, and cannot.** Its two hard-coded `'ATTACKER'` arms read like redundancy. | They are the correction for `awaiting`'s staleness (doc 01 §A.7). **Any diff that turns `actingBattleSide` into `return s.awaiting` is rejected at review**, including one justified by an upstream fix — the function returns the same answer either way, so a "fix" is never a reason to change it. `combatModel.ts:241-252`'s header already says this; X.2 must not shorten it. |
| **H12** | **Dangling unit ids crash the render.** A resolved skirmish names destroyed units; `supportersBySide`/`sideOfUnit` throw, from inside `CombatViewport`'s `useMemo`. Blank page, invisible to a suite whose fixtures are internally consistent. | Two independent guards (doc 01 §A.6): A.1's projection never emits one, X.2's degrades never throw on one. **Both are required.** A.1's test must include a `Skirmish` naming a unit absent from `state.units`; X.2's must call `supportersBySide` with one directly. |
| **H13** | **The projection is validated only against hand-authored types — which is exactly how `faceUp` was missed for a whole iteration.** `../ui-console`'s `CardPlacement` has been wrong since it was written, and nothing in three repos could see it: the ui-console drift alarm (`wireManifest.test.ts:59-92`) covers commands/events/rejections with **no `PlayerView` shape coverage**, and the server's `CodecContractTest` asserts sealed-subtype *counts*, not field names. | **V.1 is a required deliverable, not a nice-to-have**: capture a real `/api/view` JSON at each of the four battle steps and commit it under `src/live/projection/__fixtures__/` (`galaxySetup.json` is the precedent for a committed captured artifact), with a test that runs `projectBattle` over it. It is the only artifact in this plan that can catch the *next* `faceUp`. |

#### 4.4 The answer to H9, in full

**The question.** The prototype's store is only ever mutated locally and synchronously. Introduce a
server and you get a state space the prototype cannot reach: a local write, an authoritative frame
that arrives later, and a window in between where they disagree.

**The answer: do not enter that state space.** This repo already decided, twice, in writing:

> *"As-built: unit drags skip optimism entirely in live mode — submit and let the ~1-RTT re-seed move
> the token; the drag layer's own snap-back is the interim feedback."*
> — [`12-live-map.md`](../../../design/ui-design/12-live-map.md) §12.4.2
>
> *"`wireLive` is the **only** re-seed mechanism … a full overwrite, not a patch. **Do not build a
> second update path for your new element.**"* — hookup guide §2.4

Concretely, four rules:

1. **The live release handler mutates nothing.** `CombatDragContext.tsx`'s `finish(release)` branches
   on `liveModeActive()` (hookup guide §3.4, at the gesture entry point, never inside the store).
   Live: `submitCombatRelease(release)`. Mock: today's eight actions, byte-identical. No store
   action is deleted, so the existing 4184-test suite passes unmodified — which is the strongest
   regression guarantee available and the reason §3.4 mandates this shape.
2. **There is nothing to roll back, so there is no rollback code.** `placementDrag.ts`'s
   restore-on-rejection rolls back a *client-local cart*, not game state. Combat has no cart. On a
   rejection the board was never wrong; the toast explains why (doc 01 §C.5).
3. **The one client-local artifact is a gesture buffer, and its lifecycle is one line.**
   `combatPairDraftStore` holds the first half of an atomic `PairSkirmish` (doc 01 §B.3). It never
   claims a board fact — a drafted unit renders as *held*, the status `startingForcesStore.draft`
   already has for `PlaceStartingForces`. **`clear()` runs unconditionally on every accepted reseed**,
   in the same effect that calls `openCombat` and immediately before it. Not on a diff, not on "did
   my pairing land" — an unconditional clear cannot desynchronize, and a conditional one is the
   second update path.
4. **A frame mid-drag is routine, not exceptional**, and resolves against the new state because the
   payload carries an id (§E.4).

**What is deliberately *not* built**, so no milestone reaches for one: a `viewSeq` subscription
inside the combat tree; a "pending command" set; a diff of the previous `CombatState`; a
per-event animation from a "before" state the reseed has already overwritten (guide §2.4 forbids
this repo-wide); a retry.

**Acceptance, and it must be a real test, not a comment** (§4.7's A-lines): submit-then-reseed with a
*contradicting* frame (the server placed the unit in a different row than the user aimed at) and
assert the rendered board matches the **frame**, with no residue of the local aim anywhere in
`CombatState` or the draft store.

#### 4.5 The live-verification script — and the two-seat problem, confronted

**The repo's record is unambiguous, and it is the reason this section is long.** Iteration 7's early
live run *"caught two crash-class defects the whole unit suite could not see."* Iteration 8 shipped a
defect a 4175-test suite missed, found by the maintainer looking at the running app. And:

> *"**No Java server was started and no two-seat game was driven.** … Acceptance box 41 (\"A live
> two-seat run completed…\") remains open."* — `../iteration6/live-verification.md:6, 23`
>
> *"it does not and cannot satisfy 'a live two-seat run completed,' because no such run happened."*
> — `../iteration6/live-verification.md:172`

**A two-seat live run has never happened in this repository. Combat is 1v1 by rule (`CBT-BG-010`).
So this is the first feature that cannot be honestly verified by the means this repo has ever
actually used.** Pretending otherwise is how box 41 stayed open for three iterations.

Three tiers, in ascending cost. **Tier 1 is mandatory and blocks the closing phase; tiers 2 and 3 are
attempted in order and whatever happens is written down, including failure.**

**Tier 1 — the golden frame (milestone V.1). Mandatory.**
Start the Java server, drive one game to a battle by whatever route is cheapest (the console panel's
`DoMenu` can drive every one of the 25 battle commands today — that is the whole reason doc 01 §6
keeps the console screen), and `curl` `/api/view` at each of `ESTABLISH_SKIRMISHES`, `ASSIGN_SUPPORT`,
`PLACE_COMBAT_CARDS`, `RESOLVE_SKIRMISHES`. Commit the four JSONs under
`src/live/projection/__fixtures__/` and run `projectBattle` over each in a test. **Capture from both
seats at one of the steps** — that single pair of files is what proves redaction is handled, and it
costs one extra `curl`. This is the only artifact that validates the projection against real server
output rather than against a hand-written type, and H13 is why that distinction is not academic.

**Tier 2 — one browser, two seats, seat-switching. The realistic primary run.**
`consoleStore.activeSeat` already supports switching, and `resetView` (`consoleStore.ts:302`) clears
the view on a seat change, so the projection re-runs for the new seat. One tab plays the attacker's
four turns and the defender's two, switching between them. **This exercises everything a two-tab run
does except concurrency**: real commands, real rejections, real per-seat redaction, the real
`legal` set, and the real ~1-RTT feel. Fourteen steps:

| # | Step | Expected |
|---|---|---|
| 1 | Connect, take both seats, drive to a Mobilize into an enemy-held area | The viewport **opens by itself**. Nobody clicked anything. (§E.1) |
| 2 | Read the header | `"Combat — {planet} Area {n}"` with a **resolved planet name**, not bare `"Combat"` (doc 01 §A.3 — the failure is silent). |
| 3 | Read the status bar | Names the **attacker**, at `ESTABLISH_SKIRMISHES`, despite `awaiting` reading `DEFENDER` on the frame. (doc 01 §A.7) |
| 4 | Count the rows | `min(eligible(attacker), eligible(defender))` empty rows exist and are drop targets, though `frame.skirmishes` is empty. (doc 01 §A.4 — the padding) |
| 5 | Drag one front-line unit | It renders as *held*, no command is sent, no toast. |
| 6 | Drag its opposite number onto the same row | One `PairSkirmish` submits; ~1 RTT later both units are in the row **from the frame**; the draft is empty. |
| 7 | Try an illegal pairing (two units of the same side, or an Assist unit) | An **honest toast**, never a silent snap-back. (doc 01 §B.3) |
| 8 | Confirm with a row still unpaired | Button **disabled**, reason line visible, `ConfirmArrangement` absent from `legal`. (doc 01 §C.2) |
| 9 | Reach `PLACE_COMBAT_CARDS`, look at the opponent's card slots | **Card backs**, not empty outlines. This is D.2's intended behaviour change and it will look wrong to anyone who only knows the prototype. |
| 10 | Place a card, switch seats, place the other side's | Each seat sees only its own hand; the opponent's is N backs. |
| 11 | Reach `RESOLVE_SKIRMISHES`, click a row | `ResolveSkirmish` submits; the returned frame shows the row **with no cards**, dimmed — not with face-up cards. (doc 01 §A.5) |
| 12 | ⚑ **Judge the feel** | Count the perceptible pauses across all six turns. This is **H10**'s measurement and the whole reason step 12 exists. Write the number down. |
| 13 | Let a resolution need a target choice | The commands bar says *"A combat decision is pending. Open the console panel."* — not a blank bar. (doc 01 §C.5) |
| 14 | Let the battle conclude | The viewport **closes by itself**; the map is exactly where it was. |

**Tier 3 — two browsers, two real seats, concurrently.** The only thing tier 2 cannot show:
seat A acting while seat B's tab is open, and B's viewport updating from A's commands with nobody
touching B. **Attempt it. If it does not happen, say so in `live-verification.md` in those words** —
iteration 6's honesty is the standard, and a third consecutive silently-skipped two-seat run is
worse than a fourth honest failure.

**⚠ Do not stop at tier 1.** A golden fixture proves the projection and nothing about the gestures,
the rejections, the reopen behaviour, or the feel. Tier 1 is the floor, not the run.

#### 4.6 The closing phase

Against `iteration9`, three passes, each its own agent and commit — iteration 8's shape, unchanged:

1. **Test audit** — is every §4.7 acceptance line actually asserted, or merely claimed? Iteration 6's
   audit found milestones whose tests tested a neighbouring thing; iteration 8's found
   `COMBAT_UNIT_FACING` asserted **against itself**.
2. **`live-verification.md`** — §4.5 run for real, written up **including what didn't work**.
3. **Docs sync** — as-built detail into
   [`../../../design/ui-design/15-combat-viewport.md`](../../../design/ui-design/15-combat-viewport.md)
   (§15.3 the flow, §15.6 fixtures, §15.7 the file map, §15.9 verification status), a new
   `08-deviations.md` in this directory, a paragraph into `docs/design/summarization.md` with the
   **re-measured** test count, and **`docs/ui-element-hookup-guide.md`** — this is the first hookup
   of a *whole surface* rather than a gesture, and §5 should gain a third worked checklist or at
   minimum a pointer.

#### 4.7 Acceptance criteria, per milestone

Doc 07 §3's style: one testable line each, asserted against behaviour, never against a literal.

| # | Milestone | Acceptance |
|---|---|---|
| **P.1** | `../ui-console` `CardPlacement.faceUp` | `ui-console`'s own suite passes unmodified; `sampleBattleView()`'s placements carry the fourth field; **merged to `ui-console` `main`** before any W1 branch is cut. |
| **P.2** | `state/combatTypes.ts` move | **Zero behaviour change.** Every `src/hud/combat/**` file is unmodified except `combatTypes.ts`; the full suite passes with **no test edited**; `importBoundary.test.ts` passes unmodified; a new test asserts a `live/**` file can import `CombatState` from `state/`. |
| **P.3** | `UnitDef.assist?` | `projectCatalog.test.ts` asserts `assist` for a known Assist unit (Queen/Defiler/Science Vessel/High Templar/Arbiter) **and** `false` for a Marine, read from the served catalog — not from a literal. No existing `UnitDef` literal in the suite is edited (proving optionality did its job). |
| **A.1** | `projectBattle` | H5's seven non-identity cases (§4.3) each have a test. Specifically: a battle with `frame.skirmishes.length < skirmishCount` produces exactly `skirmishCount` rows; a `Skirmish` naming a unit absent from `state.units` produces **no throw** and a `null`/omitted id; an engine planet id whose ui spelling differs resolves to a **non-null** `planetsMeta` name; a resolved row (both `standard`s empty) appears in `resolvedRows` and an unresolved one does not; a spectator view yields empty `resolvedRows` and no throw. |
| **A.2** | The eight matchers (⚠ CORRECTED from "six" — see §4.1's CORRECTION block; doc 01 §B.2's own table names eight) | Each has a colocated `commandBridge.test.ts` case against a hand-built `legal` (+ index, for the three unit-identity matchers) fixture proving it **only ever selects, never constructs** — pinned by referential identity (`toBe` against an entry in `legal`), not `toEqual`. One test asserts `commandTypeNeedsConfirm(t) === false` for all eleven in-scope types (doc 01 §B.2) — so a future `editable` aspect upstream fails loudly instead of silently skipping the confirm mailbox. |
| **A.3** | `combatCardFace` | `combatCardFace('opponent', someId, false, true) === 'faceUp'` (was `'back'`). Both existing `describe` regimes still pass; the `null` branch is untouched in both. |
| **A.4** | `liveGestures` + `liveReact` | `combatAcceptsUnitDrop` reads `useLiveStore.getState()` **synchronously** (asserted: no `await`, callable from a hot path). `useCombatLifecycle` opens on a `BattleFrame` top frame, **reseeds on a second frame without closing**, closes when the frame leaves, and is a **no-op in mock mode** (asserted: a mock-mode render never calls `openCombat`). |
| **B.1** | `combatDrop` gate parameter | Every pre-existing `combatDrop.test.ts` case passes by explicitly passing `canDropUnitOn` — proving the extraction is faithful, the way `buildDrop.test.ts` passing unmodified proved `sceneDrop`'s. One new case proves a gate returning `false` yields `[]` regardless of geometry. |
| **B.2** | Drag context + pair draft | In live mode a release calls **no** `combatStore` action (asserted by spying on all eight). A one-sided draft submits nothing; the second half submits exactly one `PairSkirmish`. **§E.4's line:** a full reseed mid-drag leaves the release resolving against the new state without throwing. **§4.4's line:** a contradicting frame leaves no residue of the local aim in `CombatState` or the draft. |
| **B.3** | Ghost + highlights | The highlight set and the drop resolver are computed from the **same** gate instance — asserted structurally, so a highlight can never promise a destination the drop refuses (guide §5.2's invariant). |
| **B.4** | Staging + unit slots | With an empty `legal`, no tile on **either** panel attaches an `onPress` (`StagingTile`'s "no handler at all" contract). A drafted unit renders held, not in the panel. ⚠ **CORRECTION (iteration 8, live-defect pass): "a drafted unit renders held, not in the panel" was not actually true until this pass.** The drag-source half of B.4 (`useCombatUnitDraggable` in both files) shipped as described; the RENDER half of this row never did — nothing subscribed to `useCombatPairDraftStore` anywhere, in either file. Closed by `CombatUnitSlots.tsx` (renders the draft at its target row, translucent) and `CombatStagingArea.tsx` (filters a drafted unit out of its panel) — see `combatPairDraftStore.ts`'s own header CORRECTION and doc 01 §B.3's CORRECTION for the full writeup. This acceptance line is retroactively true as of that pass, not as of B.4's original landing. |
| **B.5** | Hands | `hands.opponent` is gone from the type and the store; the opponent cluster still renders exactly `opponentCount` `<CardBack>`s (the existing regression guard passes unmodified). No opponent-side card drag exists at any step. |
| **B.6** | Card slots | With `useIsLiveMode()` true, an opponent slot with `standard === null` renders a **back**; with it false, an **empty outline**. A row in `resolvedRows` renders **no card slot of either kind** on either side. |
| **B.7** | Commands bar | Confirm's `disabled` is driven **only** by the absence of a `Confirm*` in `legal` (asserted: a complete phase with an empty `legal` is still disabled). The reason line renders on a non-zero count **independently** of `disabled`. `pendingDecision` renders the console-fallback message. A spectator sees *"Watching"* and no Confirm. |
| **B.8** | Click targets | In live mode a row click submits exactly one `ResolveSkirmish` and calls **no** store action. A row in `resolvedRows` has no target. |
| **E.1** | Viewport mounts the lifecycle | `HudOverlay` renders byte-identically with no session connected (snapshot). The hook runs while `open === false` — asserted by opening the viewport from a frame with the store closed, which is the whole point of the unconditional mount (doc 08 §8's second crash class). |
| **X.1–X.4** | The delete pass | `grep -rn 'COMBAT_HOTSEAT\|arrangementComplete\|supportAssignmentComplete\|cardPlacementComplete\|canDragUnit\|canDropUnitOn\|hands.opponent\|selectOpponentHand\|COMBAT_STEP6_FIRST_PLACER' src/` returns **only** the intended survivors (X.2 option (a)'s renamed mock flag, and `canDropUnitOn` as B.1's mock gate). `npm run build`/`lint`/`test` green with **no test deleted to make it so** — a deleted test is a deleted acceptance line. **CORRECTION (a later, cross-cutting task): `hands.opponent`/`selectOpponentHand` are already gone (see D.1 item 7's own CORRECTION) — the grep above now returns zero hits for those two terms specifically, not merely "intended survivors," and X.1's remaining scope for THIS row is the other terms only.** |
| **V.1** | Golden frames | `projectBattle` runs over four committed real-server JSONs, one per battle step, plus a second-seat capture of one of them, and the two seats' projections **differ exactly in the redacted fields and nowhere else**. |

#### 4.8 Definition of done, per milestone

- [ ] `npm run build` exits 0, `npm run lint` prints nothing, `npm test` all passing
- [ ] `git -C ../ui-console status` clean and on `main` — **except P.1, which owns it** (**H1**)
- [ ] Only files this milestone **owns** (§4.1) are modified
- [ ] Every new pure module has a colocated test; every new matcher has a `commandBridge.test.ts` case
- [ ] **Reuse check (H4):** state in the commit message which of `submitAndReport` / `submitDirect` /
      `toastLinesForOutcome` / `reportUnitDropMiss` / `openConfirmFor` / `resolveSceneDropTarget` /
      `engineToUiPlanetId` / `unitOwner` / `topFrame` this milestone routes through. A hand-rolled
      equivalent is a failed milestone.
- [ ] **No-optimism check (H9):** the live path calls no `combatStore` mutating action, and no new
      code subscribes to `viewSeq` or diffs a previous `CombatState`
- [ ] `src/live/importBoundary.test.ts` and `src/console/importBoundary.test.ts` pass **unmodified**
- [ ] Any disagreement found between this plan and the code is written back as a `CORRECTION` block
      **in the same commit** (**H6**, iteration 7's convention)

#### 4.9 If you are the first agent on this

1. Read [`README`](./README.md), then [`01`](./01-projection-and-commands.md), then this §4.
2. **Run the verify list.** Ten minutes; it is how you find out whether the plan still describes
   three repos:

   | Claim | Check |
   |---|---|
   | `live/**` cannot import `hud/**` (E1) | `grep -n "not.toBe('hud')" src/live/importBoundary.test.ts` |
   | `CardPlacement` is 3 fields upstream (E4/P.1) | `sed -n '135,139p' ../ui-console/src/core/model/view.ts` |
   | …and 4 in the engine | `grep -n "record CardPlacement" ../rulesEngine/src/main/java/engine/state/Skirmish.java` |
   | `UnitDef` has no `assist` here (E3) | `grep -n assist src/engine/types.ts src/live/projection/projectCatalog.ts` — expected: **nothing** |
   | `COMBAT_HOTSEAT` has two readers (D.1) | `grep -rn COMBAT_HOTSEAT src --include="*.ts" --include="*.tsx" \| grep -v '\*'` |
   | `awaiting` is never cleared (§A.7) | `grep -rn "withAwaiting(" ../rulesEngine/src/main/java/` — expected: **exactly 2 hits** |
   | The 25 battle commands | `grep -c "BattleFrame — " src/live/commandsArea.ts` — expected: **25** |
   | Baseline 205 files / 4184 tests | `npm test` |
3. Re-measure the baseline and record it. Do **not** trust §README's number blind — iteration 6's
   plan recorded a baseline that was already stale when written.
4. Create `iteration9` off `main` (or off `iteration8` if it has not merged). Do **P.1 yourself,
   alone**, and merge it to `ui-console`'s `main` before fanning out.
