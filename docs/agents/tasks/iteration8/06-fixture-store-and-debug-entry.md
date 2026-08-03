# 06 — `combatStore`, the example battle, and the debug button

The ask: *"The goal of the first prototype is to have a debug button somewhere in the UI that opens
up the combat window. In that combat window we have some example units in both staging areas,
dragging and dropping works, some example combat cards are displayed and so on. It does not need to
be properly hooked up yet to the live game."*

This doc owns the data half of that: where the state lives, what shape it has, what seeds it, and
what opens it.

---

## 1. `state/combatStore.ts` — wire-shaped, client-local (README D1)

This is the decision that determines whether iteration 8 part two is a **projection swap** or a
**rewrite**. Get it right here and part two is:

```ts
// live/projection/projectBattle.ts  — NOT written this iteration
export function projectBattle(frame: BattleFrame, view: PlayerView, viewer: PlayerId): CombatState
combatStore.seed(projectBattle(frame, view, viewer))
```

…and nothing in `src/hud/combat/**` changes. Get it wrong — shape the store around the *screen*
(`leftUnits`, `rightUnits`, `rows[].leftCard`) — and every renderer has to be re-plumbed.

**So: `CombatState` mirrors `ui-console/src/core/model/view.ts`'s `BattleFrame`/`Skirmish`
field-for-field** (doc 01 §2), with three deliberate deviations and no others:

```ts
// src/state/combatStore.ts
export interface CombatState {
  open: boolean                     // (1) client-local: is the viewport showing?

  // --- mirrors BattleFrame, field for field ---
  step: BattleStep
  awaiting: CombatBattleSide | null
  planetId: string
  areaIndex: number                 // 0-based, as the wire has it (display +1 — doc 02 §4)
  attacker: string                  // PlayerId
  defender: string
  skirmishes: CombatSkirmish[]      // mirrors Skirmish: attackerUnit / defenderUnit /
                                    // supportingUnits[] (FLAT, both sides) / attackerCards /
                                    // defenderCards
  // `order`, `pending`, `battleWideDetector`, `triggeredSplash`, `battleWideBonus`,
  // `mustPlayCardsFirstFaceUp` are NOT mirrored — nothing in the prototype reads them, and a field
  // that is carried but never read rots. They are named in doc 01 §2 so part two knows where to
  // find them; adding one is additive.

  // --- (2) the viewer, which BattleFrame does not carry (PlayerView.player does) ---
  viewer: string                    // PlayerId; `viewerSide()` derives 'viewer'|'opponent' from it

  // --- (3) the things not yet on any frame, because they are prototype fixtures ---
  units: Record<string, CombatUnit> // id -> { id, owner, unitDefId, race, assist }
                                    // `assist` is a FIXTURE field here: UnitDef.assist is on the
                                    // wire (sc-console/core) but not yet mapped into this repo's
                                    // projected catalog — doc 01 §4's box. Only skirmishCount()
                                    // reads it, and only in tests.
  staging: Record<CombatSide, string[]>   // unit ids not yet assigned anywhere
  hands: { viewer: number[]; opponentCount: number }   // CardIds / a count (doc 05 §4.2)
  modules: Record<CombatSide, ModuleRef[]>
}
```

Deviation (3) is the one to watch. In part two, `staging` stops being stored and becomes **derived**:
"every unit of mine in the contested area that is neither a front-line unit nor an assigned
supporter" — which is `BattleQuery.unassignedSupportCandidates`'s exact definition (doc 01 §3's
neighbourhood). Write it as a **selector** now, over the stored field, so part two changes the
selector's body and not its callers:

```ts
export function selectStaging(s: CombatState, side: CombatSide): CombatUnit[]
```

Same for `hands`.

> ### ⚠ This selector must not allocate per call
>
> The obvious body — `s.staging[side].map((id) => s.units[id])` — returns a **fresh array on every
> `getSnapshot`**. Iteration 7 shipped exactly that shape and it produced a **blank page on every
> load**, a crash-class defect the entire unit suite could not see.
>
> Either memoize on the id array's identity, or let components subscribe to the raw `string[]` (a
> stable reference — the store replaces it only on a real change) and resolve units in a `useMemo`.
> **A.2 must land a test that calls the selector twice against an unchanged store and asserts
> referential equality.** See doc 08 §5.1.

### 1.1 Actions

Deliberately few. The prototype's only mutation is the drag (doc 04 §6):

> **CORRECTION (Wave-0 skeleton, iteration 8 — the action is `openCombat`, not `open`.)**
> `CombatState` already carries `open: boolean`, and a flat zustand store (this repo's idiom — see
> `state/uiStore.ts`, `confirmStore.ts`) cannot hold both a field and an action under one key. §4's
> own TopBar snippet below already writes `openCombat(EXAMPLE_BATTLE)`, so the shipped name is
> **`openCombat(state: CombatState)`**. `close()` is unambiguous and keeps its name.

| Action | Effect |
|---|---|
| `openCombat(state: CombatState)` | seed + show |
| `close()` | `open = false`. Nothing else is cleared — reopening the debug battle should show it as the player left it, which is also the cheapest way to eyeball that a drag actually mutated the store |
| `assignSupport(unitId, row)` | append to `skirmishes[row].supportingUnits`; remove from `staging` **or** from its previous row — one update, never two (doc 04 §6) |
| `unassignSupport(unitId)` | back to `staging[side of owner]` |

`assignSupport`/`unassignSupport` are named after the **engine commands** they will eventually
submit (`Command.AssignSupport`/`UnassignSupport`, doc 01 §3), not after the gesture. That naming is
free now and is what makes the hookup diff read as "this action now also submits".

**No reducer beyond that.** In particular: no `pairSkirmish`, no `placeCard`, no `resolve`. Those
are part two.

### 1.2 Where it lives, and why `state/` not `hud/combat/`

`src/state/`, beside `placementStore.ts`, `buildStagingStore.ts` and `confirmStore.ts`. The reason is
the repo's established store-in-`state`/component-in-`hud` split (`confirmStore.ts`'s header states
it): a store in `state/` can be opened from anywhere without an import edge into `hud/**`. The debug
trigger (§4) and, later, `live/**`'s frame observer both need exactly that.

`combatDragStore.ts` (doc 04) is different and stays in `hud/combat/`: it is transient gesture state
with exactly one consumer subtree.

---

## 2. `CombatSide` and the two vocabularies

One pure module, `src/state/combatModel.ts` — the **only** place `BattleSide` and `CombatSide` meet
(README D3):

> **CORRECTION (Wave-0 skeleton, iteration 8 — the two `type` lines below live in
> `hud/combat/combatTypes.ts`, not here.)** §5 of this doc already says so
> (*"`hud/combat/combatTypes.ts` … holds `CombatState`, `CombatUnit`, `CombatSide` and the rest of
> this doc's types"*), and doc 08 §2 makes it the Wave-0 rule: **every** shared type lands in that
> one file, which nobody else owns, so no two milestones ever append to the same declaration block.
> `combatModel.ts` and `combatStore.ts` `import type` from it. The **functions** below are
> unchanged and are `combatModel.ts`'s own.
>
> Two consequences worth stating once:
> - This creates a **type-only `state/** → hud/**` import edge**. It is legal (no boundary test
>   covers `state/**`; the enforced rule is `live/** ↛ hud|scene`), it is erased at build time, and
>   it does not weaken doc 06 §1.2's reason for putting the store in `state/` — a `live/**` caller
>   still imports `state/combatStore` and never `hud/**` itself.
> - `CombatState.step`'s type had to be hand-declared too, as **`CombatBattleStep`** (the wire's
>   nine-value `BattleStep`, mirrored), because `src/hud/**` may not import `sc-console/core`
>   (`live/importBoundary.test.ts`'s phase-wide rule). It is the one type in `combatTypes.ts` that
>   doc 08 §2's list does not name.

```ts
// ⚠ These two live in hud/combat/combatTypes.ts — see the CORRECTION above.
export type CombatSide = 'viewer' | 'opponent'
export type CombatBattleSide = 'ATTACKER' | 'DEFENDER'      // mirrors the wire's BattleSide

/** Which battle side the viewer is on — the single bridge between the engine's attacker/defender
 *  axis and the viewport's left/right one. */
export function viewerBattleSide(s: CombatState): CombatBattleSide | null

/** Which SCREEN side a unit belongs to. Right is always the viewer (README D3). */
export function sideOfUnit(s: CombatState, unitId: string): CombatSide

/** CBT-BG-050 / KEY-BG-080 / KEY-BG-100 — ported from BattleQuery (doc 01 §4). */
export function frontLineEligibleCount(units: CombatUnit[]): number
export function skirmishCount(attackerUnits: CombatUnit[], defenderUnits: CombatUnit[]): number

/** Splits Skirmish.supportingUnits (FLAT, both sides — doc 01 §2) by screen side. */
export function supportersBySide(s: CombatState, row: number): Record<CombatSide, CombatUnit[]>
```

`viewerBattleSide` returns `null` for a spectator (a viewer who is neither attacker nor defender —
possible in a >2-player game watching someone else's battle). The prototype's fixture never produces
it, but every consumer must handle it: **a spectator sees the attacker on the right**, which is an
arbitrary-but-stable choice made once, here, rather than crashing or flipping frame to frame.

---

## 3. The fixture

`src/hud/combat/fixtures/exampleBattle.ts` — a hand-authored `CombatState` value.

It lives under `hud/combat/fixtures/` rather than `src/engine/fixtures/` because it is **not** part
of the mock `PlayerView`/`Catalog` contract: `engine/fixtures/` is the shape `MockEngineClient`
serves and `gameStore.seed()` consumes, and adding a battle to it would change mock-mode behaviour
for every existing surface. This fixture is read by exactly one thing: the debug trigger.

### 3.1 What it contains

Sized to exercise the layout's interesting cases, not to look tidy:

| | Viewer (right) | Opponent (left) |
|---|---|---|
| Faction | Arcturus Mengsk / terran (matches the mock local player) | Tassadar / protoss |
| Units in the area | **5** (marine ×2, firebat, siege tank, wraith) | **3** (zealot ×2, dragoon) |
| ⇒ skirmishes | `min(5, 3)` = **3** — computed by `skirmishCount`, **not** hard-coded | |
| Front line | 3 (one per row) | 3 (one per row) |
| Leftover supporters | **2**, both starting in the staging area | **0** |
| Pre-assigned supporters | row 1 has one opponent-side supporter *pre-placed* | |
| Cards placed | rows 0 and 1: standard + reinforcement both sides. Row 2: **standard only** on the viewer's side, **nothing** on the opponent's | |
| Hand | 5 real `CardId`s from the mock catalog's 0–6 combat range | count 4 (backs only) |
| Modules | 1 (`SUPPLY`) | 2 (`AIR_SUPPORT`, `RESEARCH_AND_DEVELOPMENT`) |

Why each choice:

- **5 v 3** is the canonical asymmetric shape — `CBT-BG-050` means the larger side always has the
  leftovers, so this is what the drag gesture is *for*. It also makes the derived skirmish count
  non-obvious enough that a hard-coded `3` would be visibly wrong.
- **The pre-placed opponent supporter** proves two things at once: `supportersBySide` really splits
  the flat list, and the opponent's side renders supporters even though it is not controllable.
- **Row 2's asymmetric card state** is the only way to see all three card states (doc 05 §3) on one
  screen: a face-up viewer card, an empty viewer slot, and an opponent back that is honestly
  ambiguous.
- **Different races per side** exercises `unitModelFor`'s race-keyed model resolution and
  `playerColor()` — and would catch the class of bug that made a dragged unit render its race's
  *default* model (a real defect, recorded in `docs/design/summarization.md`'s post-Iteration-4
  paragraph).
- **The viewer is the defender**, deliberately. The obvious fixture makes the viewer the attacker;
  making them the defender is what actually tests README D3's claim that the screen never changes
  handedness. `exampleBattle.test.ts` asserts the viewer's units land at positive x.

> **CORRECTION (E.1, as-built).** This table's "Leftover supporters" and "Pre-assigned supporters"
> rows describe something impossible to build together: the viewer (5 units) keeping 2 leftover
> units in staging **and** the opponent (3 units) having a pre-placed supporter. This is not an
> authoring slip — it is forced by `skirmishCount`'s own arithmetic (`state/combatModel.ts`, A.1,
> already shipped): `rowCount = min(eligible(attacker), eligible(defender))`, and each side's front
> line always consumes exactly `rowCount` of that side's own units. The side whose eligible count
> **equals** `rowCount` — always the smaller side — is therefore left with **zero** leftover units,
> as a strict consequence of `min`, for any set of fixture numbers. In this table's own 5 v 3 shape
> the opponent (3 units) is that side, unconditionally.
>
> `exampleBattle.ts` keeps the viewer's leftover (doc 07 §7 step 5 — dragging a unit out of the
> right staging area — is the prototype's central affordance and the only one of the two properties
> that live-verification step actually exercises) and instead pre-places the row-1 supporter on the
> **viewer's** side. The opponent has 0 leftover units and 0 supporters throughout. Doc 07 §7 step
> 3's "opponent's pre-placed supporter... on the left" will not be observable against this fixture;
> everything else in that script holds. Note this is **not** part of E.1's acceptance table (doc 07
> §3), which never names an opponent supporter — only this table and doc 07 §7's prose do.

> **CORRECTION (E.1, follow-up — the opponent's identity).** This table's "Faction" row names
> Tassadar as the opponent. `exampleBattle.ts` originally used `'tassadar'` (a real leader slug,
> `state/factions.ts`) as the opponent's `PlayerId`, but that id is **not** seeded in
> `engine/fixtures/playerView.ts`'s mock `players` list — only `arcturusmengsk`, `aldaris`,
> `queenofblades` and `jimraynor` are. B.6 and B.2 found the live consequence: every downstream
> `owner -> gameStore.players.find(...)` resolve (staging-tile colour, header name, C.4's
> module-art leader) silently degrades to its fallback for an unseeded id — correct behaviour, but
> not what this iteration's one demo should exercise by default (doc 07 §9: "real unit models and
> real card art"). The opponent is now **`'aldaris'`** (protoss, `colorIndex: 1`), a real seeded
> `PlayerSummary` — so read every "Tassadar" in this doc as historical; the shipped fixture's
> opponent is Aldaris. Protoss was kept, so no unit id in this table changed.

### 3.2 Two fixtures, not one

A second export, `EXAMPLE_BATTLE_WIDE`, with **four** supporters stacked in one viewer row. Its only
purpose is to make the x-axis pan (doc 03 §5) reachable without hand-editing a fixture mid-review:
`combatPanLimit > 0` for it and `=== 0` for the default. The debug menu offers both (§4).

This is the "rare event" the ask names, and an affordance that can't be demonstrated will be shipped
broken.

---

## 4. The debug entry point

`src/hud/top/TopBar.tsx` already renders a menu button whose popover says, in full:

```
Menu
Not implemented in this prototype.
```

…with a `TODO(future)` comment beside it. **That becomes the debug menu, and this is its first real
item.**

```tsx
<div className="hud-topbar__menu-popover" role="menu">
  <span className="hud-topbar__menu-popover-title">Debug</span>
  <button type="button" role="menuitem" onClick={() => openCombat(EXAMPLE_BATTLE)}>
    Open combat view
  </button>
  <button type="button" role="menuitem" onClick={() => openCombat(EXAMPLE_BATTLE_WIDE)}>
    Open combat view (wide row)
  </button>
</div>
```

Why here rather than the alternatives considered:

| Option | Verdict |
|---|---|
| **TopBar menu popover** | **Chosen.** It exists, it is already a labelled placeholder explicitly waiting to become something, it works in mock mode with no seat, it is discoverable, and it costs one import edge (`hud/top` → `state/combatStore`, both already-legal directions). |
| A button in `live/hud/CommandsArea.tsx` | Rejected: `CommandsArea` renders **nothing** outside live mode, so the button would be invisible in exactly the mode the prototype targets (README D6). |
| A new floating debug button | Rejected: a new always-visible affordance for a debug feature, when a menu already exists. |
| A console-panel tab | Rejected: the console panel is the thing this feature exists to retire (doc 01 §6). |
| A URL query param (`?combat=1`) | Rejected as the *primary* trigger — not discoverable. Worth adding later as a convenience; not this iteration. |

The two menu items are **not** gated on mock-vs-live. In live mode they open the same fixture over
the real map — which is correct for a debug affordance and is also how a reviewer checks that the
viewport's z-layering (doc 02 §5) behaves with the console panel and toasts present.

**The `TODO(future)` comment is replaced, not deleted-and-forgotten:** the popover keeps a note that
this is a debug menu and that save/load/options are still unimplemented, so the original TODO's
information survives.

> **CORRECTION (E.2, as-built) — the reseed-vs-preserve tension.** This section's snippet calls
> `openCombat(EXAMPLE_BATTLE)` on **every** click of "Open combat view", and §1.1 defines
> `openCombat` as a full reseed ("seed + show"). But doc 07 §7 step 11 requires that reopening the
> debug battle after a drag shows the unit where it was left — `close()`'s whole point is to
> preserve state for exactly that reopen. Calling `openCombat` unconditionally on every click would
> reseed every time and silently discard the drag, which A.2 flagged in `combatStore.ts`'s own
> header as a tension for E.2's callsite to resolve, not `openCombat`'s contract to decide.
>
> **Resolution, in `hud/top/TopBar.tsx`:** the debug-menu handler keeps a `ref` (scoped to the one
> `<TopBar>` instance, not the store) recording which fixture *object* — `EXAMPLE_BATTLE` or
> `EXAMPLE_BATTLE_WIDE` — it most recently opened. A click is a **reopen** (no reseed — writes only
> `useCombatStore.setState({ open: true })`, the escape hatch `openCombat`'s own doc comment names)
> when it targets the *same* fixture object already loaded; it is a **reseed** (calls `openCombat`
> for real) when it targets the *other* one. This makes the common case in doc 07 §7 hold — open →
> drag → Escape → reopen the same item → the unit is still there — while switching between the
> narrow and wide fixtures still genuinely switches (fresh `staging`, fresh `skirmishes`, no
> narrow-fixture leftovers merged onto the wide fixture's different unit ids). Pinned both ways in
> `hud/top/TopBar.test.tsx`'s "reseed-vs-preserve" `describe` block. See doc 07 §7 steps 11/12 for
> the matching CORRECTIONs on the live-verification script.

> **CORRECTION (this task) — a third menu item, "Open combat view (as attacker)", because the two
> items above hard-deadlocked mock-mode step 6.** `EXAMPLE_BATTLE` deliberately makes the viewer the
> DEFENDER (this doc's own table, "Faction" row's CORRECTION and README D3) — correct, and load-bearing:
> it is the only fixture proving the screen never changes handedness. But `PLACE_COMBAT_CARDS` always
> opens awaiting `COMBAT_STEP6_FIRST_PLACER` (`'ATTACKER'`, `combatStore.ts:501`), and a separate,
> independently-correct maintainer ruling in this same task made the opponent (screen-left) hand
> cluster **never** a drag source, in any mode or phase — "the current player is always on the right
> side." Compose those two facts and mock-mode step 6 was hard-stalled: nothing was ever draggable at
> the very first card-placement turn, and the maintainer could not test card placement at all.
>
> Neither individual fix was wrong, so neither is reverted. The resolution is additive: a third debug
> item, `EXAMPLE_BATTLE_ATTACKER_VIEW` (`hud/combat/fixtures/exampleBattle.ts`), opens the identical
> battle with the viewer moved to the attacker's seat, so a reviewer picks whichever menu item drives
> the half of step 6 they want to test. It is **derived** from `EXAMPLE_BATTLE` (a spread with the
> screen-keyed fields — `viewer`, `staging`, `modules`, `hands` — overridden) rather than
> hand-authored, so the two fixtures cannot silently drift apart; see that file's own header for the
> full account of what has to flip and why, including the one genuinely new content this task had to
> invent (real `CardId`s for the attacker's hand, which `EXAMPLE_BATTLE` only ever carried as a bare
> count).
>
> The reseed-vs-preserve resolution above needed no change to accommodate the third item: the ref
> compares fixture object identity, which already generalizes to any number of distinct fixtures.
> `TopBar.test.tsx`'s "reseed-vs-preserve" block gained matching cases for the third item (reopen the
> same one preserves; switch to/from it reseeds) rather than a new mechanism.

---

## 5. Files this doc creates or edits

```
NEW  src/state/combatStore.ts            — CombatState + actions + selectors
NEW  src/state/combatStore.test.ts       — assign/unassign, the one-update rule, close-keeps-state
NEW  src/state/combatModel.ts            — PURE: CombatSide bridge, skirmishCount, supportersBySide
NEW  src/state/combatModel.test.ts       — doc 01 §4's five-row table + the spectator case
NEW  src/hud/combat/fixtures/exampleBattle.ts
NEW  src/hud/combat/fixtures/exampleBattle.test.ts  — the fixture is SELF-CONSISTENT:
                                            skirmishes.length === skirmishCount(...), every unit
                                            appears exactly once across staging + front line +
                                            supporters (CBT-BG-070), every CardId resolves in the
                                            mock catalog, viewer units land at positive x
EDIT src/hud/top/TopBar.tsx              — the popover becomes a real debug menu (2 items;
                                            this task adds a 3rd, "Open combat view (as
                                            attacker)" — see the CORRECTION above)
EDIT src/hud/top/TopBar.css              — menu-item styling
```

`src/hud/HudOverlay.tsx`'s mount of `<CombatViewport/>` (doc 02 §5) is **not** listed here: it lands
in the Wave-0 skeleton commit, along with `hud/combat/combatTypes.ts` (which holds `CombatState`,
`CombatUnit`, `CombatSide` and the rest of this doc's types). See doc 08 §2 — `HudOverlay.tsx` is
touched exactly once, by exactly one milestone, and never again.

`exampleBattle.test.ts` is worth more than it looks: a fixture that violates `CBT-BG-070` ("every
unit participates") or whose skirmish count disagrees with `skirmishCount()` will produce a layout
that looks *almost* right and wastes a review cycle. Asserting the invariants the rules impose,
against the fixture, is cheap.
