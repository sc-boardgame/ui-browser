# 07 — Stream 6: five defects found in live play

Reported from real play against a running server, not from tests. All five are independent of the
M10/M11 catch-up (Streams 1–5) and can land in any order relative to it — but **B1 and B4 should
land early**, because they make everything else harder to verify: B1 puts units in the wrong place
on screen, and B4 makes the console look hung.

Each entry below states the **measured root cause** (file + line), not a guess.

---

## B1 — 4-area planets: the UI's area indexing is not the game's

### Symptom
On a 4-area planet, a unit the server says is in area **3** renders in the position the board calls
**a2**, and vice versa.

### Root cause — `src/scene/map/areas.ts`, `CENTROIDS[4]`

```ts
4: [
  { u: -1, v:  1 },   // index 0 — top-left
  { u:  1, v:  1 },   // index 1 — top-right
  { u: -1, v: -1 },   // index 2 — bottom-LEFT   ← wrong
  { u:  1, v: -1 },   // index 3 — bottom-RIGHT  ← wrong
],
```

The file's own doc comment states the assumption explicitly: *"4 areas: quadrants, index 0 =
top-left, 1 = top-right, 2 = bottom-left, 3 = bottom-right"* — i.e. **reading order** (Z-order).
The printed board uses **clockwise**: a0 top-left, a1 top-right, **a2 bottom-right, a3 bottom-left**.

So indices 2 and 3 are transposed. This is a data error in one table, not a transform bug —
`artToLocal`, `planetLocalToWorld` and `worldToPlanetLocal` are all correct and stay untouched.

### Fix

```ts
4: [
  { u: -1, v:  1 },   // 0 — top-left
  { u:  1, v:  1 },   // 1 — top-right
  { u:  1, v: -1 },   // 2 — bottom-right   (clockwise)
  { u: -1, v: -1 },   // 3 — bottom-left
],
```

…and rewrite the doc comment above `CENTROIDS` to say **clockwise from top-left**, since that
comment is what led the original author astray and is what the next reader will trust.

### This is not a render-only fix — it is also a *drop* fix

`AreaMarkers.tsx` builds its per-area `DropTarget`s from the same `areaSnappoints()`, registering
`areaIndex: index` at that snappoint's world anchor. So today, dropping a unit on the visually
bottom-left wedge submits `areaIndex: 2` (the board's bottom-*right*). Every area-targeted command
inherits the transposition: `MoveUnit`/`TransportUnit`'s `destAreaIndex`, `BuildUnit`/`BuildBase`'s
`areaIndex`, Setup's `PlaceBase`, the parking→map placement, and M11's `GainUnitsChoice`
destination. **One table fixes all of them.** Verifying only the render half would leave half the
bug in place.

### Cross-checks before declaring it fixed — each of these may have been built *against* the bug

1. **`src/live/projection/resourceArtManifest.ts`** — a hand-verified per-`(planet, areaIndex)`
   → art table, built by looking at the running app. If it was authored while the transposition was
   live, its a2/a3 rows are themselves transposed and will now be wrong in the opposite direction.
   Re-verify against the physical planet tiles (its own `resourceArtManifest.test.ts` only
   cross-checks that files exist on disk, not that the *index* is right — so the suite will stay
   green either way; this one needs eyes).
2. **`src/engine/fixtures/playerView.ts`** — mock `UnitGroup.areaIndex` values were chosen to look
   right on screen. After the fix they will render mirrored. Adjust the fixtures so mock mode still
   depicts a sensible board, and say in the commit message that the fixture change is cosmetic.
3. **`src/scene/map/areas.test.ts`** — presumably pins the current centroids. Update it to assert
   the clockwise order **by name** (`expect(snap(2).local.x).toBeGreaterThan(0)` — "index 2 is on
   the right"), so the next reader can see the convention in the test rather than four coordinate
   literals.
4. **2- and 3-area planets: verify, do not assume.** The report covers 4-area planets only. The
   3-area comment claims *0 = top, 1 = bottom-left, 2 = bottom-right* — which is **anticlockwise**
   and therefore suspect for exactly the same reason. Check both layouts against the printed tiles
   before closing this out, and fix them in the same commit if they are wrong. The 2-area
   (left/right) case has no clockwise ambiguity.
5. **The engine's own convention is the authority.** `PlanetDef.conquestPointValues` and
   `unitLimitPerArea` are index-aligned to `areaIndex`; the fastest confirmation is to pick a real
   planet whose four areas have *different* printed conquest values, read them off the catalog, and
   compare against the tile. Do that once and record the result in the file comment — it is the
   evidence that stops this being re-broken.

### Done when
Fixture-mode and live-mode both place a unit in the wedge the server named; a drag onto a wedge
submits that wedge's index; the file comment states the convention and cites the evidence.

---

## B2 — Clicking one order stack offers *every* revealable order

### Symptom
Clicking an order token on planet X opens the chooser listing **all** currently-revealable orders,
including those on other planets. Expected: reveal *that* order.

### Root cause — this is an engine contract limit, not a client bug

`src/live/commandBridge.ts`'s `matchRevealOrder` filters `legal` by `@type === 'RevealOrder'` and
nothing else, and its header comment explains why in detail. Verified against the engine:

- `Command.RevealOrder(player, order: OrderId)` names the order by **`OrderId`**, and
  `OrderId(owner, type, special, index)` **bakes in the order's type**.
- A face-down order's type is hidden from **every viewer, including its own owner**
  (`PLAN-BG-060`; `EventRedactor`'s header says so in those words), and
  `RedactedEvent.OrderPlaced` is redacted all the way down to `(owner, planet)` — so even a client
  that watched every event since round 1 cannot rebuild the order↔planet join.
- `PlayerView.orderStacks` carries owner + stack position only.
- This has already been tried twice and reverted: an `OrderId.index`-based reconstruction (wrong —
  the index is minted per `(owner, type, special)`, so a player's first BUILD and first MOBILIZE are
  both `#0`), and rulesEngine PR #4's `orderLocations` view field (rejected — an `OrderId → PlanetId`
  map leaks the type to its owner). `ui-console`'s `labelCommand` was likewise walked back to
  `reveal your face-down order (#N)` in commit `b623d11`.

**So the console literally cannot express "reveal the order on this planet."** Worse than a
cosmetic issue: picking the wrong row reveals a *different planet's* order, irreversibly.

### The real fix is a small engine change — recommend it, don't work around it

Change the command to name only **public** facts:

```java
record RevealOrder(PlayerId player, PlanetId planet) implements Command
```

The engine resolves the top token of that planet's stack itself (`EXEC-BG-020` — it is always the
top one; there is no ambiguity to resolve). Nothing is leaked: the planet, the stack, and its top
token's owner are already public. `LegalCommandGenerator` then offers **one `RevealOrder` per
revealable planet**, which is exactly what the click gesture needs, and the "which of my orders is
this?" memory element the rule protects is untouched — you still don't learn the *type* until it
flips.

Scope, for whoever owns the engine: one `Command` record component swap, the `RevealOrder` branch
in `ExecutionDecider` resolving top-of-stack, `legalRevealOrders` enumerating planets instead of
orders, and the regenerated wire manifest. It rides the *same* drift-alarm/codec catch-up this
iteration is already doing (docs 00 + 01), so the marginal cost to the clients is one changed field
list rather than a separate round trip.

### Console-side, in the meantime — be honest, don't fake it

Until that lands:

- `CommandChooser` must not present the list as if it were planet-scoped. Title the popover
  **"reveal one of your face-down orders"**, and add a one-line explanation: *the game hides which
  planet each face-down order sits on — this list is all of yours.*
- Keep the existing direct-submit when exactly one reveal is legal (already correct — one legal
  reveal means one revealable planet).
- Do **not** add a heuristic that guesses the planet. Two attempts have already shipped and been
  reverted; a third would be the same bug wearing a new hat.
- `ui-console`'s label stays as it is.

Record it in `ui-design/10-known-limitations.md` with a pointer to this section, so the day the
engine changes, whoever removes the warning knows why it was there.

---

## B3 — Retreat offers areas but never asks which planet

### Symptom
After a battle, the retreat menu lists destination **areas** only. A retreat can cross a route to
an *adjacent planet*, and those destinations are indistinguishable from same-planet ones.

### Root cause — `ui-console/src/core/commands/catalogOfCommands.ts:468`

```ts
Retreat: { …, fields: [order, units, route (optional), destAreaIndex], editable: ['unitList'],
           groupBy: ['destAreaIndex'] },
```

`route` is a real command field — `Retreat(player, order, units, route: Optional<RouteId>,
destAreaIndex)`, where an absent `route` means "same planet" and a present one means "across that
route" — but it is **not in `groupBy`**, so the drill-down collapses every destination to a bare
area number and two different planets' area 1 look identical.

### Fix

```ts
groupBy: ['route', 'destAreaIndex'],
```

Route first, area second: the user thinks "which planet, then where on it". `grouping.ts` skips a
level with a single distinct value, so a retreat with no cross-route option still shows only areas —
no regression for the common case.

Then make the level *readable* in `labels.ts`'s `labelFieldValue`:

- `route === null` → **`stay on <battle planet>`** (resolve the planet from the open `BattleFrame`).
- a present `RouteId` → **the destination planet's name**, not `labelRoute`'s
  `r3 (Halcyon ↔ Vyctor V)`. The destination is the endpoint that *isn't* the battle planet; resolve
  it from `view.state.routes` + the `BattleFrame.planet`, and fall back to `labelRoute` when either
  is unavailable. A user retreating does not care about the route's id, only where they end up.

Also fix the leaf label itself (`labelCommand`'s `Retreat` case): it should name both planet and
area — `retreat 3 units to Vyctor V area 1`.

### Watch the interaction with the collapse

`Retreat` carries `editable: ['unitList']`, so `buildMenuTree` collapses its unit-subset space into
a representative editor leaf. Adding a `groupBy` level in front of that is exactly the
`PlaceStartingForces` precedent (`groupBy: ['transportRoute']` kept the route a drill level while
the area assignment collapsed into an editor) — follow it, and extend `grouping.test.ts` with a
retreat fixture that has two route options and asserts two groups each ending in one collapsed leaf.

### Done when
A live retreat with a cross-route option shows a planet-named first level; `grouping.test.ts` and
`labels.test.ts` cover both branches.

---

## B4 — The console does not refresh itself

Two distinct defects reported together; they have different causes and different fixes.

### B4a — "Nothing to do" is a dead end

**Symptom:** when it becomes your turn, the Actions tab does not come alive; you have to click.

**Root cause — `src/console/DoMenu.tsx:141`:**

```ts
useEffect(() => {
  if (screen.kind !== 'menu') return        // ← here
  …
  void refreshStale()
}, [lastSeq, screen.kind, menuState.builtAtSeq])
```

When `legalCommands()` comes back empty, `fetchAndBuild` returns `{ empty: … }` and the component
parks on `screen.kind === 'empty'` (*"Nothing to do — waiting for player2…"*). The auto-refresh
effect **returns immediately for every screen except `'menu'`** — so the one state that most needs
to react to an incoming event is the one state that ignores events entirely. It sits there until
the user clicks.

**Fix:** let the staleness effect run on `'empty'` too, re-running `openMenu()` (a reset-to-root
open, not a path-preserving rebuild — there is no path to preserve). Guard the same way against
re-entry: only when `lastSeq` differs from the seq the empty screen was produced at, which means
`'empty'` must **record its seq** — extend the `Screen` union's `empty` variant with `seq`, or
track it in a ref. Do not simply drop the guard; an ungated effect on `lastSeq` will re-fetch on
every event of every seat.

Leave `'confirm'`, `'editor'` and `'loading'` excluded — yanking the tree out from under a user
mid-confirm is worse than staleness (and `ConfirmSend` already handles a stale command via its
rejection path).

### B4b — after your own command, the menu stays in the submenu

**Symptom:** pass a build step, and the menu stays on the sub-level instead of returning to the top.

**Root cause — `src/console/DoMenu.tsx`'s `onSent`:**

```ts
onSent={() => { …; setScreen({ kind: 'menu' }); setNotice(['✓ command accepted']) }}
```

That returns to whatever level you had drilled into. The `lastSeq` effect then fires — because your
own accepted command advances `lastSeq` too — and runs `refreshStale()`, which dispatches
`{type:'rebuild'}`, and `rebuild` is **deliberately path-preserving** (it re-walks the breadcrumb so
another seat acting doesn't yank you out of your drill-down). Correct for *someone else's* action;
wrong for your own.

**Fix:** distinguish the two. After a successful **menu-sourced** send, call `refreshMenu()` — the
existing reset-to-root path, which dispatches `{type:'open'}` — instead of `setScreen({kind:'menu'})`.
It re-fetches, rebuilds from the root, and updates `builtAtSeq`, which also disarms the staleness
effect from re-firing on the same seq. Keep the `✓ command accepted` notice.

Two details worth getting right:
- `refreshMenu` swallows its error and leaves the old tree in place; after a send that is the wrong
  default (the old tree is definitely stale). On failure, fall back to `openMenu()`.
- The mailbox-sourced branch already resets to `'button'`; leave it alone.

### B4c — while you are in here, check the two refresh gates

Neither is confirmed as a cause, both are cheap to verify and both can produce "stale console":

1. **`sessionWiring.ts`'s `scheduleViewRefresh`** skips the fetch entirely unless
   `state.open && state.screen !== 'status'` **or** the live map wants a view. Note that `screen`
   is the *Overview tab's* screen key, not which tab is showing — so the gate is about the panel
   being open at all. Confirm that **opening the panel** triggers a fetch of its own; if it does
   not, a panel opened after a quiet period shows the last view it happened to hold. One-line fix
   in the open action if so.
2. **Does `lastSeq` advance for every event on every held seat?** `consoleStore.appendEvent` is
   documented to advance it on every event, and the feed accumulates across seats — but hotseat
   with a seat whose stream is not currently subscribed would break the assumption. Check against a
   real two-seat hotseat game; if a seat's events don't arrive, that is a session-level bug and it
   is the true cause of B4a, not the effect guard.

### The reference implementation is the terminal

`ui-console/src/tui/playLoop.ts` gets this right already: it polls with `signal.wait(POLL_MS)`,
redraws immediately on any event, and re-enters `openDoMenu` **from the root** after every action.
The browser panel is the outlier. Where the two disagree about refresh behaviour, the terminal is
the intended semantics.

### Done when
- Sitting on "Nothing to do", the menu opens by itself when your turn arrives — verified live,
  two seats, without touching the mouse.
- Passing a build step lands you back at the root of the Actions menu.
- `DoMenu`'s two new behaviours are covered by tests at whatever level is practical (the seq-guard
  logic is worth extracting into a pure helper next to `menuNav.ts` — `shouldAutoRefresh(screen,
  lastSeq, builtAtSeq)` — so it can be unit-tested without React, per this repo's stated preference).

---

## B5 — Parking Space modal: the close × sits on top of the Clear button

### Symptom
In the Build overlay's **Parking Space** modal, the modal's top-right `×` overlaps the `Clear`
button. They should sit **next to each other**.

### Root cause — an out-of-flow shared control meeting an in-flow local one

Two files, each correct in isolation:

- `src/hud/common/Modal.tsx` renders its close button as the **first child of `.hud-modal`**, and
  `src/hud/common/Modal.css:42` positions it out of flow:
  ```css
  .hud-modal__close { position: absolute; top: 6px; right: 6px; width: 24px; height: 24px; }
  ```
  It is a sibling of `.hud-modal__content`, floating above it — so it reserves **no** space in the
  content's layout.
- `src/hud/build/ParkingSpaceModal.tsx:159` renders its own header inside that content:
  ```tsx
  <div className="parking-modal__header">
    <h2 className="parking-modal__title">Parking Space</h2>
    <button className="parking-modal__clear" …>Clear</button>
  </div>
  ```
  and `BuildOverlay.css:219` makes it `display:flex; justify-content:space-between`, which pushes
  `Clear` **hard against the content's right edge** — precisely where the `×` is floating.

So it is not a z-index or a stray margin: the shared modal chrome claims the top-right corner
without telling its content, and this content puts a control there too.

### Fix — reserve the corner, once, in the shared component

Don't hard-code `36px` of padding into the parking header; the number would be a silent copy of
`Modal.css`'s own geometry and would rot the moment the close button is resized. Instead publish
that geometry from the component that owns it and consume it:

```css
/* Modal.css — on .hud-modal */
--hud-modal-close-size: 24px;
--hud-modal-close-inset: 6px;
.hud-modal__close { top: var(--hud-modal-close-inset); right: var(--hud-modal-close-inset);
                    width: var(--hud-modal-close-size); height: var(--hud-modal-close-size); }
```

```css
/* BuildOverlay.css — .parking-modal__header */
padding-right: calc(var(--hud-modal-close-inset) + var(--hud-modal-close-size) + var(--space-2));
```

`Clear` then ends exactly one gap before the `×`, on the same line — next to each other, not
stacked. This keeps `Modal.tsx` **feature-free** (its documented contract: "ZERO
resource-specific code"), adds no prop, and any future modal that wants a control in its own
header's right end gets the same escape hatch for free.

Check the **vertical** alignment on screen as well as the horizontal: the `×` is pinned 6px from
the modal's top, while `Clear` is centred on the header's own line. If they read as two different
rows, nudge the header's top padding (same custom properties) rather than absolutely positioning
`Clear` — one out-of-flow control per corner is already one too many.

### Rejected alternative
Giving `Modal.tsx` a `headerActions` slot so the `×` and `Clear` share one real flex row. Cleaner
in the abstract, but it changes the shared generic modal's API for one consumer, and every other
`<Modal>` call site (resource summary, resource detail, building) would need review. Revisit only
if a **second** modal wants a header action — at that point the slot earns its keep.

### Scope check
`.parking-modal__header` is currently the **only** header in the build/bottom CSS using
`justify-content: space-between`, so this is the only live collision. Verify the three sibling
modals (Building, Resource summary, Resource detail) still look right after the `Modal.css` change
— the two new custom properties are a pure refactor of existing literals, so they should be
pixel-identical, which is exactly the claim a screenshot comparison can settle.

### Done when
The `×` and `Clear` sit side by side in the Parking Space modal at the overlay's normal size, the
other three modals are unchanged, and a before/after screenshot is committed beside this plan.
This is a CSS-only change with no test hook — the screenshot **is** the verification.

---

## Landing order

```
B1 (areas)  ──► independent, land first (everything visual depends on it)
B4 (refresh) ─► independent, land early (everything live-verifiable depends on it)
B3 (retreat) ─► ui-console core only; touches the same file as doc 02/03's specs — sequence it
B2 (reveal)  ─► console-side warning now; the real fix is an engine task, tracked separately
B5 (modal ×) ─► CSS-only, ui-browser only, file-disjoint from all of the above — land any time
```
