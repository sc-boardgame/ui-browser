# 08 — Stream F: entity-click actions (destroy a unit, base, or transport)

**Goal.** Clicking a unit, base or transport on the map opens the **same dropdown** that clicking a
planet or an order stack already opens, listing the legal commands that target that entity. Today
that is exactly one: *Destroy*. Picking it opens the red confirmation modal (doc 09), and
confirming submits.

> **Design revised after maintainer review.** An earlier draft of this doc specified a *targeting
> mode*: press a "Destroy a unit" button in the Commands area, then everything destroyable
> highlights red until you click one. That is **dropped**. The map already has an
> entity-click-opens-a-dropdown idiom (planet click → `PlaceOrder` types; order-stack click →
> reveal / execute / take-event-card), and destroy is the same shape. Consequences:
> **there are no destroy buttons in the Commands area** (doc 07), there is no targeting mode, no
> mode store, and no red hover state. The confirmation modal stays.

**Depends on:** doc 09 (the confirmation) and **doc 02 §2 (A1)** — without per-unit drag identity
there is no way to say *which* marine in a stack of three was clicked.

---

## 1. The three commands

| Command | Wire fields | Rejections |
|---|---|---|
| `DestroyUnit` | `player, unit` | `CannotDestroyDuringBattle` |
| `DestroyBase` | `player, base` | `BaseNotOwnedByPlayer`, `CannotDestroyDuringBattle` |
| `DestroyTransport` | `player, transport` | `TransportNotOwnedByPlayer`, `CannotDestroyDuringBattle` |

Source: `rulesEngine/docs/data/wire-manifest.json`; rejections `api-reference.md:504-505,584-585`.
All three: no `editable` aspect, exactly one field beyond `player`.

### 1.1 The legality window, exactly

`Decider.java:573-588`'s `destroyPrecondition`: an `ExecutionFrame` must exist with
`current === me`, and **no `BattleFrame` may sit anywhere on the flow stack**. Two subtleties:

- **`phase: 'destroy'` in `COMMAND_SPECS` is a catalog-only pseudo-phase.** The wire `Phase` enum
  has no `DESTROY`. Do not key anything on it (doc 07 §3.4 makes the same point generally).
- **It looks *past* an open `BuildFrame`.** Destroy is legal *simultaneously with* Build / Research
  / Mobilize sub-step commands — unlike every other Execution-phase command it does not require the
  `ExecutionFrame` to be on top of the stack. So a destroy row can appear while the Build overlay
  is open. Correct, not a bug.

### 1.2 One command per entity — which is why the board is the list

`LegalCommandGenerator`'s `legalDestroyUnits`/`legalDestroyBases`/`legalDestroyTransports` each try
**every** unit / base / transport the player owns, in deterministic id order, each filtered through
`Decider.decide`. Mid-game that is easily **20–40 destroy commands** in the legal set.

A flat list of thirty "Destroy Marine #7" buttons was never viable — which is precisely why the
entity-click design is the right one. Clicking one entity narrows those 30 candidates to the single
one naming it.

### 1.3 Purely voluntary — never forced, never prompted

Rule `UNIT_BG_070`; `Command.java:348` reads *"`player` **voluntarily** destroys his own `unit`"*.
There is **no** over-unit-limit forced-destruction path here: build limits are enforced by refusal
(`UnitBuildLimitExceeded`, `AreaUnitLimitExceeded`), the tech-required destroy cost rides on
`BuildUnit.destroys`, and forced combat casualties use different commands entirely
(`ChooseSkirmishTarget`, `ChooseEndOfDestroyUnitsCasualty`, `ChooseSplashCasualty`).

Nothing in the game ever asks the player to do this — which is exactly why an accidental click has
no in-fiction justification to fall back on, and why doc 09's confirmation is not optional.

---

## 2. Which entities offer the action — a presence check, never an ownership check

The original brief said highlight *"units, bases, transports (that we own)"*. **Do not implement
the parenthesis.** Write no `ownerId === localPlayerId` comparison anywhere.

An entity offers a destroy **iff a legal command names it**:

```ts
export function matchDestroyUnit(legal: readonly Command[], unit: UnitId): GestureMatch
export function matchDestroyBase(legal: readonly Command[], base: BaseId): GestureMatch
export function matchDestroyTransport(legal: readonly Command[], transport: TransportId): GestureMatch
```

Each an `idKey` equality filter over `legal`. This is strictly *more* correct than an ownership
test: it also excludes your own entities during a battle (`CannotDestroyDuringBattle`) and anything
else the engine decides, with no rule restated client-side.

> **Correction to an earlier draft of this doc.** It argued the rule partly on the grounds that
> *"a `UnitId` carries no owner at all, so an ownership check would need a second lookup"*. That
> is true of today's stale client mirror but **not** of the engine, which now has
> `UnitId(owner, type, index)` ([doc 13](./13-upstream-and-mirror-work.md) §1). Once the mirror
> catches up, an ownership check becomes *easy* — and it is still **wrong**, because ownership is
> not the question: `legal` additionally encodes `CannotDestroyDuringBattle` and anything else the
> engine decides. The rule stands; only the supporting argument changes, and it is now the stronger
> one (a presence check is correct, not merely convenient).

---

## 3. The identity gap — two `ProjectionIndex` fields are missing

To submit `DestroyBase`/`DestroyTransport` the client must turn a clicked marker into the wire id
the command names. **Units are already covered; bases and transports are not.**

| Entity | Wire id shape | Available today? |
|---|---|---|
| Unit | `UnitId` — ⚠️ gaining a permanent `owner`, doc 13 §1 | **Yes** — `ProjectionIndex.unitsByGroup.get(groupId)![memberIndex]` (doc 02 §2) |
| Base | `BaseId = {owner, index}` | **No.** `projectView.ts:376-378` emits `base: { ownerId, areaIndex }` — the id is read (`baseEntry.value.id.owner`) then discarded |
| Transport | `TransportId = {owner, index}` | **No.** `projectView.ts:418` emits `` id: `tr-${t.id.owner}-${t.id.index}` `` — the parts are stringified and the id discarded |

Add two reverse-lookup fields, populated **in the loops that already exist** — no new traversal:

```ts
/** [Iter. 6] ui planet id → the wire BaseId of the base on it, when there is one. */
baseIdByUiPlanet: ReadonlyMap<string, BaseId>
/** [Iter. 6] ui route-marker id (`tr-<owner>-<index>`) → the wire TransportId it was projected
 *  from. Mirrors `resourceCardIdByUiId`: the ui id ENCODES the parts but is not delimiter-safe
 *  (a PlayerId may contain a `-`), so it is never parsed back — same reasoning as
 *  `commandBridge.ts`'s `sourceUiPlanetOf`. */
transportIdByUiMarker: ReadonlyMap<string, TransportId>
```

Exactly what `ProjectionIndex` is for (hookup guide §2.2), with `resourceCardIdByUiId`
(Iteration 4) as the worked precedent. **Do not** parse `tr-<owner>-<index>` back apart.

---

## 4. The gesture

### 4.1 Units: distinguishing a click from a drag

A unit token's pointer-down already starts a **drag** (`UnitGroupTokens.tsx:129-133`). A click must
not become a zero-distance move, and a drag must not open a dropdown. Reuse the discriminator the
repo already has — `isClickNotDrag(dx, dy)` (`hud/build/placementDrag.ts:136-138`, a pure
`Math.hypot(dx, dy) <= DRAG_THRESHOLD_PX`).

**It cannot be imported from `scene/**` as it stands** (it lives in `hud/**`, and a `scene → hud`
edge does not exist). Extract the predicate + its threshold constant into a small pure module both
can import — `scene/dnd/` or `scene/lib/` — and have `placementDrag.ts` re-use it, so there is one
threshold, not two that drift.

**This composes with doc 02 §3.2's drop-miss branch, and the two must be designed together.**
`useDragToken`'s pointer-up currently has two outcomes; after this stream it has three:

```
pointer-up
 ├─ a valid drop target accepted    → commit the move          (doc 02, unchanged)
 ├─ no target, release ≈ press point → ENTITY CLICK → open the chooser   (this stream)
 └─ no target, release moved away    → drag miss → honest toast (doc 02 §3.2's A2)
```

Without this, doc 02's A2 would fire *"no legal move for this unit into …"* every time the player
merely clicked a unit — a false error on the most innocuous gesture on the board. Whichever stream
lands second owns making the three-way split correct; say so in its commit message.

The existing drop-in-place guard (doc 02 §3.2.1's `fromAreaIndex`) stays: a click is a release at
the press point, so it would otherwise also look like a drop onto the source area.

### 4.2 Bases and transports: a plain click

Neither is interactive today. `BaseMarker.tsx` has no pointer handlers at all;
`RouteMarkerToken.tsx` documents the wrapping idiom in its header (*"wraps it in a positioned
`<group>` with its own `onPointerDown`"*) and is already draggable in mock mode via
`RouteMarkers.tsx`.

Add an `onClick` on each, live mode only, with `e.stopPropagation()` so it never also reaches the
planet-click `PlaceOrder` handler or the camera. Note `routeMarkerDraggable()`
(`liveGestures.ts:188`) already returns `false` in live mode, so a transport marker has no
competing drag gesture there — only the mock path does, and it is untouched.

### 4.3 The dropdown, then the confirmation

```
click an entity
  → resolve its wire id (§3)
  → match the legal Destroy command naming it   (select, never construct)
  → 0 candidates ⇒ do nothing at all (no chooser, no toast — the entity simply has no actions)
  → ≥1          ⇒ useChooserStore.open({ candidates, screenX, screenY })
  → row picked  ⇒ await requestConfirm({ title: 'Destroy this unit?', detail: <display name> })
      false ⇒ nothing sent
      true  ⇒ submitDirect + reportOutcome
```

Reuse `useChooserStore` / `CommandChooser` **unchanged** — it already renders one `labelCommand`
row per candidate at a clamped screen anchor, and it is the same popover the planet and order-stack
clicks use. That consistency is the whole point of the revision.

**A "no actions here" click is silent.** Unlike a drag (doc 02 §3), there is nothing to explain: the
player clicked a thing and it had no menu, exactly like clicking empty space.

### 4.4 Where the confirmation sits — and the one wrinkle

`submitAndReport` routes on `commandTypeNeedsConfirm`, which is `false` for all three destroys (no
`editable` aspect). So the destroy path must **not** go through it blindly, or it would
direct-submit with no confirmation. The confirmation here is **ours** — a UI safety gate for an
irreversible voluntary action — not the console's editor mailbox. Say that in the code, or a reader
will wonder why a non-editable command has a confirm step.

Practically: give the chooser row an `onPick` that awaits `requestConfirm` before submitting, rather
than letting `submitChosen` fire directly. That may need `ChooserExtraRow`-style per-row callbacks
for command rows too — check `CommandChooser.tsx`'s row handler before assuming it is free.

### 4.5 Optional polish, not required

A subtle hover affordance on entities that *have* a menu (a soft outline, a cursor change) would
help discoverability, since nothing currently signals that a unit is clickable. **Not** the bright
red of the dropped targeting mode — red now belongs exclusively to the confirmation modal
(doc 09 §4), and using it for mere hover would spend the alarm colour on a no-op. Ship without it if
time is short; note it in the write-up either way.

---

## 5. The "open in console ▸" row

`CommandChooser` renders a persistent last row that opens the console panel. The maintainer's
stated direction is that **the console should not be required in a finished game** — so this row is
a legacy escape hatch, not part of the intended flow.

Leave it as-is for this iteration (removing it is a change to every existing chooser call site, and
it is still genuinely useful while the map is incomplete), but **record it as a known limitation**
with the end-goal attached, so it is retired deliberately rather than forgotten. See doc 07 §1 and
doc 03 §1.1 for the two other places this same direction bites.

---

## 6. Test bar

| Test | File | Kind |
|---|---|---|
| The three `matchDestroy*` select by `idKey` and return `needsConfirm: false` | `commandBridge.test.ts` | pure, new |
| A destroy for an entity with no legal command returns 0 candidates | `commandBridge.test.ts` | pure — pins §4.3's silent case |
| `baseIdByUiPlanet` / `transportIdByUiMarker` populated for a view with a base and a transport | `projectView.test.ts` | extend |
| **The three-way pointer-up split**: valid target ⇒ commit; click ⇒ chooser; moved-and-missed ⇒ toast | pure extraction of the split | new — pins §4.1, the highest-risk interaction in the stream |
| A denied confirmation sends nothing; a confirmed one sends exactly once | `liveGestures.test.ts` | new |
| Mock mode: clicking a unit opens no chooser; existing `UnitGroupTokens`/`BaseMarker` tests unmodified | — | regression proof |
| No `ownerId ===` / `localPlayerId` comparison anywhere in the diff | review check | pins §2 |
