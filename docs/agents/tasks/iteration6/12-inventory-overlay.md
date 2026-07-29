# 12 — Stream J: the unified Inventory overlay

**This doc supersedes the overlay's layout and page structure** as described in Iteration 5's
`09-build-overlay-step-flow.md` and in this iteration's docs 06 §2, 10 §2–§3 and 11 §3. Those
remain correct about *behaviour* (auto-open, page derivation, payment, submit); this doc replaces
what the three panels look like and what the right-hand one contains.

Three panels, renamed and re-tiled:

| Was | Now | Change |
|---|---|---|
| Resources modal (left, 27vw) | **Resources** | Narrower — it only ever needs two cards' width |
| Staging (centre-top, 38vw × 42vh) | **Staging** | Renamed, shorter, moved left against Resources |
| Building modal (right, 26vw) | **Inventory** | Widened, and completely restructured into 3 fixed pages |

---

## 1. The governing principle — and the two documented reversals it requires

The new Inventory is a **browsable catalogue of everything the player could ever buy**, annotated
with what they currently have and what they can act on right now. That is a different thing from
what the modal is today (a list of exactly what is purchasable this instant), and it forces two
reversals of decisions taken in Iteration 5. **Both are deliberate. Neither weakens the
no-client-rulebook rule.** State them in the code comments, or the next reader will "fix" them back.

### 1.1 The roster comes from the catalog; the affordance comes from `legal`

Iteration 5 doc 09 §3.1 established, for the Buildings/Modules page: *"the tile list is `legal`'s
currently-offered `PurchaseBuildingOrModule`s, **NEVER** the catalog — a track already at its own
max level … simply never appears here, because the server never offered it."*

The new design needs maxed buildings to appear (labelled *"Max Level"*), every module type to
appear (with a count), and every unit of the race to appear (greyed when unavailable). So the
roster **must** come from the catalog. The split becomes:

| Question | Answered by |
|---|---|
| **Which tiles exist at all?** | The catalog — a static per-race roster |
| **Which tiles may be *dragged into Staging*?** | Everything **except structurally locked ones** (§3.3). *Not* `legal` — see §1.1.1 |
| **Which drags can actually be *paid and submitted*?** | **`legal`**, always, at submit time. Unchanged |
| **What descriptive state does a tile show?** (`3/6`, "Max Level", "requires Barracks 2") | Real server-provided facts — `buildingLevels`, unit counts, catalog maxima — aggregated for display |

### 1.1.1 Dragging is for pre-calculation, so it is *not* gated on `legal`

**Maintainer decision:** *"the tiles should actually still be draggable even outside of a building
command (allowing the player to pre-calculate during the round) — they just can't actually pay
because the rulesEngine will reject."*

So a player mid-Planning can drag three Marines and a Siege Tank into Staging purely to read the
total cost against their resources. This is a genuinely useful planning tool and it costs nothing
to allow.

This **extends** the Iteration-4 follow-up's *"always allow, but show it's illegal"* reversal
(`10-known-limitations.md`, the staging row) from "always allow the drag start" to "always allow the
drag start **and** the staging". The submit boundary is unchanged and is where legality has always
actually lived:

- **Drag into Staging** — allowed for any unlocked tile, any time. Mutates only client-local
  `buildStore`. Sends nothing.
- **Drag out of Staging (the submit gesture)** — resolves against `legal`. No match ⇒ the existing
  honest toast (*"no legal build order accepts it"* — `liveGestures.ts:362`'s established wording),
  the item returns to the cart, nothing reaches the wire.

Nothing new is required to make this safe: `submitBuildPlacement` and its siblings **already**
handle the zero-candidate case, because Iteration 4's follow-up already made parked units always
draggable. That path stops being a rarely-hit branch and becomes a common one — which is an
argument for testing it properly, not for re-adding a gate.

**This is not a return to the bug it replaced.** The live defect
`buildAvailability.ts`'s header records was *"the available units are not correct, it always shows
ALL units and all buildings at level 3"* — the complaint was that the player **could not tell what
they could build**. Showing the full roster *with* an explicit unavailable state answers that
complaint directly; the fix's own data (`Player.buildingLevels`) is exactly what now powers the
label instead of the filter. `buildAvailability.ts` changes from **filtering** to **classifying**,
which is squarely within the charter its header already claims: *"never a client-side rule about
resources/legality — purely a display filter over real server-provided facts, the same category of
thing as `resourceSummary`'s aggregation."*

> **The line that must not be crossed:** a tile being *visible*, or even *stageable*, is never a
> claim that it is legal. **Every submit** still resolves against `legal` alone. If a diff contains
> a boolean that decides whether a command may be *sent* based on catalog data, it is wrong.
> (Draggability deliberately does **not** consult `legal` — see §1.1.1.)

### 1.2 Page navigation is local; the engine step stays authoritative

Iteration 5 doc 09's central decision was that the overlay's page is **derived** from
`BuildFrame.step`, never a local counter. The new design has three fixed pages and manual navigator
arrows — free browsing.

Reconcile, don't choose:

- **Navigation is component-local state** (`useState`), like `CardHand`'s hover and `menuNav`'s
  tree — one reader, no other consumer.
- **The engine step still auto-selects a page when it changes.** That preserves the original
  intent: when the order advances to `UPGRADES`, the player is *shown* Buildings & Modules. After
  that they may navigate away. This is the same "seed then let the user deviate" shape
  `useScreenAutoSelect` already uses for the console's Overview tabs — reuse that policy's
  structure, including its "stop auto-selecting once the user picks" behaviour.
- **The Next Step button acts on the engine's step, never on the page being viewed** (§6).
- **Free browsing cannot cause a wrong-step action**, because a tile on a non-active step has no
  matching `legal` command and is therefore not draggable. The safety property that motivated the
  original decision is preserved by §1.1's affordance rule, not by restricting navigation.

---

## 2. Layout

### 2.1 Resources — narrower

The modal renders **two columns** (Minerals, Gas) × **N rows** (one per planet)
(`ResourceModal.tsx:437,528-529`; `.resource-modal__row` / `.resource-modal__column`). Its width is
therefore driven entirely by *two* card widths — the planet dimension grows downward, not sideways.
27vw is far more than that needs.

Set the width from the two columns plus gaps rather than a guessed vw: derive it from
`resourceLayout.ts`'s existing per-type strip geometry, the same way `handLayout`'s
`handContainerWidth` derives the hand's fixed slot. Keep `top: 2.5vh` and the doc 06 §2.2
bar-aware bottom.

### 2.2 Staging — renamed, shorter, moved left

**A rename with real reach.** `ParkingSpaceModal.tsx` → `StagingModal.tsx`, `ParkingCanvas.tsx` → `StagingCanvas.tsx`, `parkingDropTarget.ts` → `stagingDropTarget.ts`,
`parkingDraggability.ts` → `stagingDraggability.ts`, function/variable names (`getParkingDropRect` → `getStagingDropRect`, `PARKING_PLACEMENT` → `STAGING_PLACEMENT`, etc.), every `parking-modal__*` CSS
class → `staging-modal__*`, and the `'toParking'` drag-target discriminator → `'toStaging'`. Rename completed as **one
mechanical commit with no behaviour change** — a rename tangled into a
redesign would be unreviewable.

Then: reduce the height (42vh today) and move it left so it sits against Resources.

**Check the map band before committing the numbers.** `buildLayout.ts`'s header documents that the
three panels tile *"leaving a contiguous free MAP BAND across the centre-bottom (roughly
`x ∈ [30vw, 68vw] × y ∈ [45vh, 100vh]`)"* — that band is the drop surface for the two gestures that
*do* have a map target (unit placement, `BuildBase`). Widening the Inventory eats into it from the
right. Re-derive the band, and if it is squeezed, prefer trimming the Inventory's width over
restoring Staging's. Verify against a real screenshot at 16:9 **and** a narrow window, exactly as
the original tiling was.

### 2.3 Inventory — bigger

Takes the remaining width and full bar-aware height. It is now the primary surface.

---

## 3. Page 1 — Units

### 3.1 Area A: Workers & Transports

As today, plus the two new annotations (§5):

```
        3/12                    1/4
   ┌────────────┐         ┌────────────┐
   │  [worker]  │         │ [transport]│
   └────────────┘         └────────────┘
    ◆1 | ▲0                ◆1 | ▲1
```

### 3.2 Area B: Units — all of them, grouped by building

**Remove the track-tab system entirely**: `TrackTab` (`BuildingModal.tsx:64`),
`buildStore.selectedTrackIndex`, and `selectTrack`. Replace with a vertical list of **all three
tracks**, each a labelled section:

```
── Barracks ──────────────────────────
   [Marine]   [Firebat]   [Ghost*]        * greyed
── Factory ───────────────────────────
   [Vulture]  [Siege Tank*] …
── Starport ──────────────────────────
   …
```

Everything this needs already exists in the projected catalog:

- **All units, grouped by building**: `catalog.buildTracks[race]` — a `BuildingTrack[]`, each with
  `buildingName` ('Barracks') and `units: BuildableUnitDef[]` *"ordered by the unlocking building's
  level"*.
- **Which building a unit needs**: the track it sits in, plus `BuildableUnitDef.level` — *"The
  building LEVEL that unlocks this unit (1-based, matches the wire `BuildingDef.level`) … NOT a
  UI-computed guess: carried straight through from the catalog."*
- **What the player has**: `LocalPlayerState.buildingLevels` (real wire data,
  `Player.buildingLevels`).

So a unit's **unlocked** state is `buildingLevels[track.track] >= unit.level` — the exact comparison
`availableBuildTracks` already performs. Change that function from returning a filtered roster to
returning the full roster with a per-unit `unlocked` flag. Same inputs, same comparison, same
tested module; only the shape of the answer changes.

### 3.3 The two greys are different, and both are needed

| State | Source | Draggable? | Rendering |
|---|---|---|---|
| **Locked** — you have not built the required building | `buildingLevels` vs `unit.level` (§3.2) | **No** | Greyed, with a *"requires Barracks 2"* hint — **printed catalog information**, not a legality verdict |
| **Unlocked** — you own the building | same | **Yes, always** (§1.1.1) | Normal. Whether a submit will succeed is decided at drop-out time, by `legal` |

Only the locked state gets an explanatory hint, and only because that hint is a fact printed on the
card. **Never write a hint derived from `legal`'s absence** — "you can't afford this" / "it isn't
your turn" are rules the server declined to explain, so neither do we (hookup guide §3.1).

There is deliberately **no third "unlocked but not right now" grey**. The tile looks normal and the
player may stage it; the honest message arrives only if they try to submit. That is what makes the
Inventory usable as a planning surface between turns.

> **Two units have no unlocking building at all.** Zerg **Guardian** and Protoss **Archon** appear
> in no `BuildingDef.unlocksUnit` — they are unlocked by a technology in the play area
> (`TechnologyOutcome.PermanentPlayAreaEffect.unlock`; the engine's own
> `ConstructionQuery.unitTypeUnlocked` falls through to exactly that check). A lock rule that only
> compares building levels marks them **permanently locked**, which is wrong and would look like a
> bug in every Zerg and Protoss game. `playAreaTechnologies` is already public and carries what is
> needed — see [doc 13](./13-upstream-and-mirror-work.md) §4.

---

## 4. Page 2 — Buildings, Modules, Base

Three areas, all now catalog-rostered per §1.1.

- **Buildings** — one tile per building type showing the **next** purchasable level, cost below.
  A maxed track shows **"Max Level"** in small text *instead of* the cost. `Catalog.buildings`
  already carries `{id, race, printedName, level, cost}` per level, so both "next level" and "maxed"
  fall out of grouping that roster by `printedName` and comparing against `buildingLevels` — the
  max level is the highest `level` present for that building, not a hard-coded 3.
- **Modules** — one tile per module type, `<inPlay>/<total>` above each, cost below.
  `Catalog.modules` is keyed by `moduleCatalogKey(race, type)` and carries `{race, type, cost}` —
  **no count or cap**, so the race-wide `Modules <inPlay>/<max>` headline needs a maximum from
  somewhere (§5.2's open risk). Zerg's absent Supply module (`MOD-BG-020`) must fall out of the
  roster being race-scoped, never a client-side special case.
- **Base** — a single tile, same annotations. Cost from `raceBuildCosts.base`.

Draggability follows **§1.1.1**, the same as page 1: all three areas are draggable into Staging at
any time, and `legal` decides only at drop-out. `useBuildingsOnOffer` / `useModulesOnOffer` stop
being the *roster* — the catalog is — and they stop being the *drag gate* too; what remains of their
role is supplying the `legal` set the submit resolves against.

The one structural non-draggable case here is a **maxed** building track: there is no next level to
buy, so there is nothing to stage. That is the page-2 equivalent of page 1's "locked", and it is
why the tile shows *"Max Level"* instead of a cost.

---

## 5. The two annotations — `<inPlay>/<total>` and the cost readout

### 5.1 Cost readout

`<mineralIcon><cost> | <gasIcon><cost>`, minerals in blue, gas in green.

Everything needed exists and must be reused rather than reinvented:

- Icons: `StagingModal.tsx:66-67`'s `/assets/resources/crystal-blank.png` and
  `gas-blank.png` — the "small resource icons from the Staging area".
- Colours: `--resource-crystal-accent` (`#35c7e6`) and `--resource-gas-accent` (`#3fbf5a`)
  (`index.css`). Not new literals.
- Wording: the blue resource is **Minerals**, never "Crystal", via `RESOURCE_LABEL`
  (`hud/common/resourceLabels.ts`) — a pinned guardrail with its own test.

**Promote `CostReadout` out of `BuildingModal.tsx`** (`:188`, currently private and glyph-based
`◆/▲`) into a shared component used by all three pages, switched to the icon images. One
implementation, one place to change.

### 5.2 `<inPlay>/<total>`

**Every maximum this page needs exists in the catalog. None is hard-coded, none is missing.**
The research pass confirmed each one:

| Tile | `total` — the maximum | `inPlay` |
|---|---|---|
| Unit | **`UnitDef.componentCount`** — *"the total number of physical unit tokens a faction of that race has"* (`UNIT-BG-050`). Per unit type, per player, **not** race-pooled. Zergling 9, Hydralisk 6, Marine 6, Zealot 6, rest 3 | count `state.units` where `id.owner === me && id.type === X` |
| Module (per type) | **`ModuleDef.componentCount`** — R&D 3, Air Support 1, Supply Terran 4 / Protoss 3. So yes, several of one type are legal | `Player.moduleCounts` |
| Modules (race headline) | **`Catalog.moduleSpaceLimit`** — Protoss 5, Terran 5, **Zerg 3** (`MOD-BG-010`) | Σ `moduleCounts` |
| Worker / Transport / Base | **`WorkerDef`/`TransportDef`/`BaseDef.componentCount`** — 15 / 7 / 6, identical across races | worker pool sum / `state.transports` / `state.bases`, by `id.owner` |

> **The right field is `componentCount`, not the thing behind `UnitBuildLimitExceeded`.** Those are
> two different rules and conflating them would put a wrong number on every unit tile:
> `UNIT-BG-030`'s `UnitBuildLimitExceeded` is **how many units you may build in one Build order**
> (`2 + supplyModules`, or `2 × buildingTracks` for Zerg, `+1` on a special order) — a per-order
> allowance. `UNIT-BG-050`'s `componentCount` is **how many figures exist in the box** — the stock
> cap, and the one `<inPlay>/<total>` is about. The per-order allowance is separately derivable and
> might be worth showing somewhere, but it is not this number.

**`inPlay` is summed in the projection**, beside `resourceSummary` — the established precedent for
a UI-shaped aggregate (hookup guide §2.5 option 1, documented deviation). Never in a component.
There is no pre-aggregated count anywhere on the wire.

**Two prerequisites** (both in [doc 13](./13-upstream-and-mirror-work.md)):

1. Our projection currently **drops every one of those `componentCount` fields** and does not
   project `moduleSpaceLimit` at all; `moduleCounts` is collapsed to a boolean. Doc 13 §4.
2. Counting units by owner needs the **`UnitId.owner` mirror fix** — doc 13 §1. Writing the count
   against today's `Unit.controller` means writing it twice.

---

## 6. Page navigation and the Next Step button

At the bottom of every page: **← page arrows →**, and **below them**, conditionally, **Next Step**.

- The arrows cycle the three fixed pages (§1.2). Always present — the Inventory always has three
  pages, whatever the game state.
- **Next Step renders only when there is an active order** whose step the button can advance —
  a `BuildFrame` (→ `PassBuildStep`) or a `ResearchFrame` (→ `PassResearchStep`, doc 10 §7), or a
  card-driven purchase scenario. Its `disabled`/presence is a **presence check over `legal`**
  (`useCanPassBuildStep` and its research sibling), never a frame inspection.
- It acts on the **engine's** current step, not the page being viewed. Label it for what it does
  on that step — on Research's `TECHNOLOGY` step, passing *ends the order* rather than advancing a
  page (doc 10 §7), so "Next step" would mislead.

**The Inventory is browsable with no order open.** That is what makes the conditional Next Step
meaningful, and it is a change from today's overlay, which only exists during a Build order. It
needs an explicit open affordance — the existing bottom-bar Build button (`BuildableUnits.tsx:104`)
becomes an **Inventory** button. Doc 06 §1's auto-open still applies on top: an order opening the
overlay by itself is additive to being able to open it yourself.

---

## 7. Page 3 — Technology

**Specified in the brief as two areas: "In Deck" (technologies in the deck or play area) and
"Available" (all obtainable technology cards).**

### 7.1 It depends on an engine PR — which is the decided path

**Updated during Stream J6/M23, which built this page.** The `rulesEngine` PR is **MERGED**
(`sc-boardgame/rulesEngine#13`, commit `270457c`) — but `server/.engine-ref` still pins an ancestor
commit that predates it, so `Player.technologyDeck` is **still redacted to empty on today's live
wire**, for every viewer including its own owner (`PlayerView.java`), leaving only the opaque
`technologyDeckSizes`. See [doc 13](./13-upstream-and-mirror-work.md) §2 for the exact commits and
the un-redact/re-pin distinction.

**Maintainer decision:** *"`Player.technologyDeck` should NEVER be redacted — actually for no
player. Every player should always be able to see the technology deck of every player."* That
decision is now shipped upstream; **this page is built fully against the un-redacted shape and
degrades honestly** (§7.1's own honest-absence copy, `hud/build/technologyInventory.ts`) for as
long as `server/.engine-ref` keeps predating `270457c` — it is no longer blocked in the sense of
"cannot be built," only in the sense of "cannot show real deck contents until the server re-pins."

### 7.2 Costs come from the catalog — and the PR is what makes that correct

**Maintainer decision:** *"Technology costs should be retrievable from the Catalog (all costs for
units, modules and similar are retrievable from the catalog)."* They are:
`CardDef.TechnologyCard.cost` is a real field (`ui-console/src/core/model/catalog.ts:83-91`), the
same shape as every other cost on the Inventory.

The subtlety worth knowing — and the reason the two decisions reinforce each other: a technology
**name** does not determine a price. The shipped catalog has two `Cloaking Field` designs at
different costs, and the engine prices from the **lowest-`CardId` copy in the player's own deck**
(`ResearchDecider.classifyTechnologyPurchase`). Pricing by name is therefore ambiguous — but with
the deck un-redacted the client holds real `CardId`s, and `CardId → cost` is exact.

**So doc 10 §5's "take the cost from the offered command's payment" rule is superseded for display
purposes** once the PR lands: price the tile from the catalog by `CardId`. Keep taking the *payment*
from the offered command at submit time — that is unchanged, and it is what the server validates.

### 7.3 The two areas

| Area | Contents | Source |
|---|---|---|
| **In Deck** | Technologies still in your technology deck, plus those in your play area | `Player.technologyDeck` (post-PR) + `Player.playAreaTechnologies` (already public) |
| **Available** | The rest of your faction's printed technology roster | `Catalog.factionCardPool[myFaction]`, filtered to `kind === 'TechnologyCard'` |

`factionCardPool` is the right roster and is exact, not a guess: the starting technology deck **is**
the `TechnologyCard` subset of that pool, split deterministically with no RNG
(`SetupDecider.java:319-336`). `CatalogIndex` loads it but exposes no accessor — doc 13 §3.

Both areas carry the same `<inPlay>/<total>` and cost annotations as every other page.

### 7.4 One residual gap, worth knowing but not blocking

A technology whose outcome is `JoinsCombatDeckAsStandard`/`AsReinforcement` moves into
`Player.combatCardDrawPile` when bought — and **that** pile stays blanked for all viewers by the
same code path (a separate concern: draw-order secrecy). So after the §7.1 PR, a purchased
combat-deck technology leaves "In Deck" and appears nowhere.

Options, in order: leave it (the deck count still moves, and the purchase was publicly announced);
or fold `RedactedEvent.TechnologyPurchased.cardsGained`, which carries the acquired card ids
**publicly to every viewer** by design (`RCH-BG-060` requires the purchase be announced). The fold
is a client-side accumulator over the event tail and is *not* snapshot-recoverable on a cold start
beyond the SSE retention window — so it is best-effort by construction. **Do not build it unless
the gap is actually noticed in play**; it is a second update path of the kind hookup guide §2.4
warns about.

Raise it in the §7.1 PR as a question rather than deciding it here.

---

## 8. What does not change

- **Payment.** Worker staging → `stagedToPaymentWire` → `withPayment` → submit. Untouched.
- **The drag/cart machinery.** `buildDragApi`, `buildStore`, `PlacedItem`, `isSubmitRelease`.
  Renamed (§2.2), not redesigned.
- **Every submit path and matcher** in docs 10 and 11.
- **Mock mode is explicitly not a design constraint here.** Maintainer decision: *"Ignore mock
  mode, it will become more and more obsolete."* `Catalog.buildings` / `Catalog.modules` are empty
  in mock and technology data is absent, so Inventory pages 2 and 3 render empty there. Leave them
  empty; **do not** hand-author a fake roster to fill them (that is the "shows everything at level
  3" defect in a new costume), and do not spend the iteration extending mock fixtures.
  The one rule that still holds: **mock must not crash or regress**. Existing mock-mode tests keep
  passing, and an empty page renders as an empty page.

## 9. Test bar

| Test | File | Kind |
|---|---|---|
| `availableBuildTracks` returns the **full** roster with per-unit `unlocked` flags; no unit is dropped | `buildAvailability.test.ts` | pure, rewrite — the core of §3.2 |
| A unit with `level` above the player's `buildingLevels` is `unlocked: false`, and one at or below is `true` | same | pure |
| Locked tiles are **non**-draggable; unlocked tiles are draggable **with an empty `legal`** | pure predicate extraction | pins §1.1.1 + §3.3 — the decision most likely to be "fixed" back into a `legal` gate |
| Guardian / Archon are **unlocked** by a play-area technology despite no building unlocking them | `buildAvailability.test.ts` | pure — pins §3.3's trap |
| Staging a tile with no active order submits nothing and toasts honestly on drop-out | `liveGestures.test.ts` | pins §1.1.1's submit boundary |
| The roster renders with an empty `legal` (nothing hidden) | pure | pins §1.1 |
| `total` for a unit is `componentCount`, **not** the per-order build limit | pure | pins §5.2's conflation trap |
| Page navigation is local: changing pages issues no command and does not touch `buildStore` | pure nav reducer test | pins §1.2 |
| The engine step auto-selects a page on change, and stops overriding once the user navigates | pure policy test, mirroring `screenSelection.test.ts` | pins §1.2 |
| Next Step is absent with no active order; present and `legal`-gated with one | pure | pins §6 |
| `<inPlay>/<total>` renders as a bare count when no maximum is available | pure | pins §5.2's honesty rule |
| The rename commit changes no behaviour: every existing build/parking test passes **unmodified** | — | pins §2.2 |
