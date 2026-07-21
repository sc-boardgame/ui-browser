# Stream C — Map command affordances (gesture → command bridge)

**Goal:** the *existing* map/HUD interactions execute real commands in live mode, gated by the
server's legal-command set, submitted through the shared `GameSession` — while every mock-mode
behavior stays byte-for-byte intact.

**The one non-negotiable:** no client-side rulebook. "Can I drop here?" is answered by "does a
matching legal command exist in `liveStore.legal`", nothing else. The bridge translates gestures
to commands; it never evaluates a rule.

## 3.1 The command bridge (`src/live/commandBridge.ts`)

Pure matching + one submit path. Matching functions are pure `(legal, index, gestureArgs) →
Command[]` (unit-testable with hand-built legal sets); submission wraps `session.submit()`:

```ts
export interface GestureMatch {
  /** All legal commands this gesture could mean (0 = inert, 1 = direct, >1 = chooser). */
  candidates: Command[]
  /** True when the command has editable aspects (payment/cardSet/…) or needs confirmation —
   *  route through the console confirm flow (Stream D) instead of direct submit. */
  needsConfirm: boolean
}

// Matchers (all pure):
matchUnitDrop(legal, index, { groupId, toUiPlanet, toAreaIndex }): GestureMatch
   // MoveUnit: unit ∈ index.unitsByGroup[groupId], destAreaIndex === toAreaIndex,
   //           same-planet (unit.planet === active planet === toUiPlanet's wire id)
   // TransportUnit: unit ∈ group, cross-planet, any route the legal set offers for it;
   //           several routes ⇒ candidates for the chooser, labeled via core's labelCommand
matchPlaceOrder(legal, index, { uiPlanetId }): GestureMatch          // the ≤3 order types
matchRevealOrder(legal, index, view, { uiPlanetId }): GestureMatch   // see 3.4
matchRevealedFollowUp(legal, { orderId }): GestureMatch              // ExecuteOrder | TakeEventCardOption
matchBuildUnitDrop(legal, index, { unitDefId, toUiPlanet, toAreaIndex }): GestureMatch
matchPlaceBase(legal, index, { uiPlanetId, areaIndex }): GestureMatch // Setup base decision

export async function submitDirect(session, cmd): Promise<SubmitOutcome>
   // wraps session.submit(); ok → nothing else to do (events drive the re-seed);
   // rejection → surface via Stream D's rejection toast; transport error → notice.
```

Matching is by **structural comparison against the server-offered command objects** (the legal
set is fully-formed, ready-to-POST — we select, we never construct field values the server didn't
offer, except where a spec's `editable` aspects say the client may edit; those go through the
console editors). `idKey` (core export) is the equality workhorse for composite ids.

## 3.2 Legality-driven drop targets (highlight before drop)

Extend the scene DnD `accepts` path, not the components: today
`AreaMarkers`' per-area `DropTarget.accepts = (p) => p.kind === 'unitGroup'`. In live mode the
target additionally asks the bridge: `matchUnitDrop(...).candidates.length > 0` for the dragging
group and this area. Because `accepts` runs during hover hit-tests, the check must be cheap: it
reads the cached `liveStore.legal` synchronously (no fetch in the hot path — the cache is
maintained by `liveWiring`, Stream B §2.5).

Effect: while dragging a unit token, only genuinely-legal areas highlight — the existing
highlight visuals (`highlightId`) do the rest. In mock mode `accepts` is unchanged.

Implementation shape: `DropTarget` registration sites receive an optional
`acceptsLive?: (p: DragPayload) => boolean` via a tiny `useLiveAccepts()` hook from `src/live/`
(keeping `scene/**` free of direct `sc-console/core` imports per the boundary rules — the hook
returns a closure over `liveStore`).

## 3.3 Unit-group drag → `MoveUnit` / `TransportUnit`

**Decided semantics: one drag moves one unit.** The engine moves one unit per command; a drag of
a group token submits **one** `MoveUnit`/`TransportUnit` for one unit of that group (the first
member whose command is legal for the target area). The group count decrements when the re-seeded
view arrives; moving five units = five drags (exactly like the physical game moves stacks piece
by piece under the area limit). This is the honest baseline; batching ("drag with modifier =
repeat until illegal") is a marked stretch, not built now.

Drop handling (`AreaMarkers.AreaDropTarget.onDrop`, `useDragToken` unchanged):

- **Mock mode:** existing optimistic `gameStore.moveUnitGroup` — untouched.
- **Live mode:** `matchUnitDrop` →
  - 0 candidates: no-op (the target wouldn't have highlighted/accepted anyway — belt and braces).
  - 1 candidate: **optimistic visual + submit.** Apply the existing `moveUnitGroup`
    (count-1 semantics: the projection's stable group ids make this a small extension —
    optimistically decrement/append rather than move the whole group; acceptable to instead skip
    optimism entirely in v1 and let the ~1-RTT re-seed move the token — implementer's choice,
    but **pick one and test it**; on rejection the next re-seed restores truth and the rejection
    toast explains).
  - >1 candidates (several legal routes for a `TransportUnit`): the chooser popover (3.7) lists
    them via `labelCommand`.
- Route-marker (transport) tokens: **not draggable in live mode** (no move-transport command
  exists). The `'routeMarker'` drag start is gated off when live; mock keeps it.

## 3.4 Order stack click → `RevealOrder` → follow-up

Planning-phase placement made orders; Execution reveals them. Gestures on the **existing**
`OrderSlots` stack:

- Clicking the **top** order token of a planet's stack while a legal `RevealOrder` targets it →
  submit directly (reveal is mandatory-first, unambiguous, no editable aspects).
  Matching a planet to a `RevealOrder`'s `OrderId` uses the same orderStacks-flattening
  convention `core`'s `labels.ts` already relies on (candidates are ordered like the owner's
  stack entries). Preferred: export a small `resolveRevealOrderPlanet(cmd, orderStacks)` helper
  from the core barrel (the logic exists inside `labels.ts`; the Phase-2 rule is *add to the
  barrel, never bypass*) — fallback is a local reimplementation in the bridge, tested against
  the same fixtures.
- After a reveal, the **same planet's** stack shows the revealed state and the two legal
  follow-ups (`ExecuteOrder` / `TakeEventCardOption`) appear as a small chooser (3.7) anchored to
  the planet — labeled via `labelCommand`, honest about what each does. `ExecuteOrder` on a Build/
  Mobilize order opens the sub-step world where 3.3/3.5 gestures (and the console) operate;
  `PassBuildStep`/`PassMobilizeStep` remain console actions (there is no map affordance for
  "pass" — deliberately out of scope; the chooser's "open console" row covers it, Stream D).

## 3.5 Planning click → `PlaceOrder`; Build drags; Setup base click

- **`PlaceOrder`:** in live mode, during my Planning turn, clicking a planet (the existing
  planet-click currently focuses the camera; live mode adds an affordance, it must not steal
  focus-click — use the chooser popover pattern: click planet → popover shows the legal order
  types for that planet from `matchPlaceOrder`, plus "focus" as the default row so the old
  behavior stays one click away; alternatively a modifier/long-press — implementer picks ONE,
  documents it in the component header). Each row submits directly (no editable aspects).
- **`BuildUnit`:** dragging a tile from the existing `BuildableUnits` strip onto a planet area
  (the DOM→Canvas drop the codebase has documented-but-not-implemented seams for:
  `scene/dnd/types.ts`, `scene/lib/ground.ts`, `CardHand`'s `DragKind 'card'` precedent).
  This stream implements the **minimal** DOM→scene drop for build tiles only: reuse
  `common/dnd/useDomDrag` for the DOM part and `CameraController.groundHitFromClient` (already
  the designated reusable path, see `useDragToken`'s header) for the release hit-test against
  area targets. Match via `matchBuildUnitDrop`; a `BuildUnit` **always** carries a payment ⇒
  `needsConfirm` — route to the console confirm/editor flow (Stream D) pre-loaded with the
  server's canonical payment. `BuildBase`/`PurchaseBuildingOrModule` stay console-only (no
  existing gesture surface; the ModuleSlots strip is display).
- **`PlaceBase` (Setup):** when `SetupFrame.pendingBaseDecision` names me, clicking an area of
  the pending planet submits the matching legal `PlaceBase` (plus the chooser offers
  `DeclineBasePlacement` where legal). Small, high-value: it makes Setup on the map feel real
  while planet placement itself stays in the console.

## 3.6 Gating the mock-only optimistic paths

Every `TODO: reconcile with server events` mutation gets a live-mode policy, not a deletion:

| Mutation | Live mode |
|---|---|
| `gameStore.moveUnitGroup` | Only as the optimistic visual inside 3.3's submit path (or unused if v1 skips optimism). Never as the committed truth. |
| `gameStore.moveRouteMarker` | Unreachable (transport markers not draggable live). |
| `gameStore.placeWorkerOnResource` | Unreachable (modal DnD disabled live — Stream D §4.3). |

The mode check lives at the **gesture entry points** (drop handlers / drag starts), not inside
`gameStore` — the store stays a dumb snapshot.

## 3.7 The chooser popover (`src/live/hud/CommandChooser.tsx`)

One tiny shared UI for "this gesture means one of N commands": an anchored popover (reuse
`common/Modal.tsx` conventions/pop layer; closes on outside click — fine here, unlike the
console panel) listing `labelCommand(...)` rows + a persistent last row **"open in console ▸"**
(Stream D's handoff) so the full drill-down/editor power is always one click away — the literal
"console as the same interface" affordance. Row click → `submitDirect` or confirm-handoff per
`needsConfirm`.

## 3.8 Tests

| Test | Proves |
|---|---|
| `commandBridge.test.ts` | Every matcher against hand-built legal sets + a `ProjectionIndex` fixture: unit in group ⇒ match, wrong area ⇒ empty, multi-route transport ⇒ N candidates, reveal-order planet resolution, build ⇒ `needsConfirm`. |
| `submitOutcome.test.ts` | `submitDirect` against a fake session: ok / rejection / transport error → the three outcome shapes (mirrors `submit.ts`'s classifier discipline; reuse it if it fits). |
| `liveAccepts.test.ts` | The `accepts` extension: mock mode unchanged; live mode consults the cache; no fetch in the hot path (fake store). |
| Existing scene/DnD tests | **Unchanged and green** — the strongest regression net for mock mode. |

**Definition of done:** on a live two-seat dev game, an entire Planning round (4 orders each) and
a Mobilize move-units step can be played **entirely by map gestures**, a Build order's unit build
completes via map-drag + console payment confirm, and at every point the identical action was
also available in the console — with both surfaces agreeing within one refetch of every accepted
command.
