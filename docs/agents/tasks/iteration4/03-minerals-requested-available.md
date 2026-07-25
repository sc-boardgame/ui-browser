# 03 — Stream C: Minerals, and Requested vs. Available

**Item 4.** Replace the parking modal's single `Crystal N Gas N` cost strip with two labelled
areas — **Requested** (what the cart costs) and **Available** (what the player has staged by
dragging workers onto resource cards) — and rename Crystal to **Minerals** throughout.

This stream is where the *payment* for a build gets composed. Stream D consumes its output.

## 1. What exists to build on

```
rulesEngine: BuildUnit(player, order, unit, areaIndex, payment: Map<ResourceCardId,Integer>, destroys)
             — "payment" IS a worker → resource-card assignment, atomic with the build.
```

The resource modal's worker drag-and-drop already *is* that assignment, built as a mock-only
prototype in Iteration 3 (`ResourceModal.tsx` + `gameStore.placeWorkerOnResource`). Iteration 4
turns it into the real thing. Two pieces already do most of the work:

- `sc-console/core`'s **pure** payment editor — `buildPaymentOptions`, `createPaymentState`,
  `inc`/`dec`, `toWire`, `tallyLine`, `buildCostOf` — with the load-bearing property that one
  worker assigned to a card yields **one** resource of that card's type (`tallyLine` sums amounts
  per `option.type`). This is the arithmetic behind "Available".
- `core`'s `withPayment(cmd, paymentWire)` — replaces a legal command's canonical payment with a
  composed one, without reconstructing the command. Stream D uses it.

## 2. The terminology rename: Crystal → Minerals

The wire already calls it `MINERAL` (`ResourceType = 'MINERAL' | 'GAS'`); only this repo's UI
layer says "crystal" (`ResourceType = 'crystal' | 'gas'`, `engine/types.ts:241`).

**Do now — every user-visible string.** Add one source of truth, in the spirit of the existing
"conquest, never siege" guardrail:

```ts
// src/hud/common/resourceLabels.ts
/** THE display name of each resource type. Terminology (Iteration 4): the blue resource is
 *  called **Minerals**, never "Crystal" — matching the engine's own `MINERAL`. The internal
 *  `ResourceType` id stays `'crystal'` for now (see docs .../iteration4/03 §2); this module is
 *  the one place the two spellings meet. */
export const RESOURCE_LABEL: Record<ResourceType, string> = { crystal: 'Minerals', gas: 'Gas' }
```

with `resourceLabels.test.ts` pinning both values (a terminology guardrail, exactly like
`buildTrackIcons.test.ts` pins the track→file contract). Then route every user-facing string
through it. Known sites:

| File | Today |
|---|---|
| `hud/build/ParkingSpaceModal.tsx:75` | `Crystal <strong>{cost.crystal}</strong>` |
| `hud/bottom/ResourceModal.tsx:212` | `` alt={`${card.type === 'crystal' ? 'Crystal' : 'Gas'} resource`} `` |
| `hud/bottom/ResourceModal.tsx:342,353` | `alt="Crystal (default resource)"` / `alt="Gas (default resource)"` |
| `hud/bottom/ResourceModal.tsx:168` | `` label={`Return a worker from ${cardType} …`} `` (aria) |
| `hud/bottom/ResourceSummaryPanel.tsx` | `aria-label`s / any visible copy |

Also add a bullet to `docs/design/summarization.md`'s **Conventions & guardrails** section, next
to the existing "conquest, never siege" line.

**Defer — the internal identifier rename.** `crystal` appears **297 times across 29 files**
(`src/`, `scripts/`), including CSS class names (`resource-modal__card--crystal`), asset public
paths (`/assets/resources/crystal-blank.png`, `resources/header-crystal.png`), the frozen
`ResourceType` in `engine/types.ts`, the mock fixtures, and eight test files. Recommendation:
**don't** do it in Iteration 4 — it is a pure-churn mechanical rename with no visible effect, it
would collide with every other stream's diff, and `resourceLabels.ts` makes the user-visible
spelling correct today. Re-open it as its own small mechanical pass afterwards, where a single
commit can rename type + fixtures + assets + tests together and be reviewed as one thing.

> If you want the full rename now instead, say so — it's ~1 focused commit but it must land
> *before* Streams B/C/D, not alongside them.

## 3. The staging store

The staged assignment is client-local, uncommitted, and lives only while a build is being
composed. It must **not** touch `gameStore` in live mode (server-owned snapshot — hookup guide
§3.4 / `12-live-map.md` §12.4.2's no-optimism decision).

```ts
// src/state/buildStagingStore.ts   (precedent: src/live/buildDragStore.ts — one small slice)
export interface BuildStagingStore {
  /** ui resource-card id (`res-<planet>-<n>` | `default-crystal` | `default-gas`) → staged
   *  worker count. Entries are UNCOMMITTED: they exist only between "player dragged a worker
   *  onto a card" and "a BuildUnit carrying them was accepted (or the overlay closed)". */
  staged: Readonly<Record<string, number>>
  place: (cardId: string, delta: 1 | -1) => void   // clamped at 0, no upper clamp (see below)
  clear: () => void
}
```

**No upper clamp.** `core`'s own `inc` documents why: *"No upper clamp — the server validates."*
The UI shows the numbers; `IllegalResourcePayment` / `InsufficientWorkers` /
`IncorrectResourcePayment` are the authority. Writing "you can't stage more than
`workers.available`" here would be a client-side rule (hookup guide §3.1) — don't.

`place` is a two-line pure reducer; extract it as `stageWorker(staged, cardId, delta)` in
`src/state/buildStaging.ts` with a colocated test, mirroring the `buildComposition.ts` /
`buildStore.ts` split the build cart already uses.

## 4. The resource modal gains a third mode

`resourceModalPolicy.ts` today is a boolean:

```ts
export function resourceModalDndDisabled(isLive: boolean): boolean { return isLive }
```

with the hint *"workers are assigned when paying for builds — see the console's payment step"*.
That was correct when the map had no payment surface. Now it does. Replace with a three-way
mode (pure, tested, the component only reads the result):

```ts
export type ResourceModalMode = 'mock' | 'staging' | 'readonly'

/** mock  — no live session: the Iteration-3 optimistic gameStore DnD, byte-identical to before.
 *  staging — live AND the build overlay is open: drags mutate buildStagingStore, never gameStore.
 *  readonly — live, no build overlay: no drag source, no snap registration (today's behaviour). */
export function resourceModalMode(isLive: boolean, buildOpen: boolean): ResourceModalMode
```

| `isLive` | `buildOpen` | mode |
|---|---|---|
| false | any | `'mock'` |
| true | false | `'readonly'` |
| true | true | `'staging'` |

Keep `RESOURCE_MODAL_LIVE_HINT` for `'readonly'`; add a `'staging'` hint
(*"drag workers onto resources to pay for this build"*).

### 4.1 What renders in `staging` mode

Two visually distinct worker badges per card, because the brief's hard requirement is
*"workers that are already fixed on resource cards by gamestate need to stay fixed there"*:

| badge | source | draggable? |
|---|---|---|
| **fixed** | `card.workersPlaced` (projected from `workerPool.working`) | **no** — same as today's `readonly` |
| **staged** | `buildStagingStore.staged[card.id]` | yes — drag back to the pool to unstage |

Give the staged badge its own class (`resource-modal__card-workers--staged`) and a different
accent so the distinction is unmistakable at a glance. `CardSnapOverlay` already factors the
anchor + badge markup out of `DetailCard`/`HeaderCard` — extend it once, both get it.

The pool's own count shows `workers.available − Σ staged` (a display subtraction, not a rule),
so dragging out of the pool visibly decrements it.

`gameStore.placeWorkerOnResource` is **not** called in `staging` mode. It stays exactly as-is for
`mock` mode — that's the regression guarantee every existing `gameStore.test.ts` case relies on.

## 5. Requested + Available in the parking modal

Replace `ParkingSpaceModal.tsx`'s `parking-modal__cost` block with two labelled areas below the
drop area:

```
┌──────────────── REQUESTED ────────────────┬──────────────── AVAILABLE ────────────────┐
│  [mineral icon]  5      [gas icon]  3     │  [mineral icon]  2      [gas icon]  1     │
└───────────────────────────────────────────┴───────────────────────────────────────────┘
```

- **Requested** — unchanged arithmetic: `totalCost(placedItemsToBuildItems(items), tracks, raceCosts)`
  (`buildCost.ts`, already pure + tested). Only the labels change.
- **Available** — a new pure function, its own module + test:

```ts
// src/hud/build/buildResources.ts
/** Resources yielded by the current STAGED worker assignment: one worker on a card yields one
 *  resource of that card's type (the same arithmetic sc-console/core's `tallyLine` uses).
 *  Pure — takes the staged map and the projected resource cards, computes nothing about
 *  legality or capacity (the server validates the payment). */
export function availableFromStaging(
  staged: Readonly<Record<string, number>>,
  cards: readonly ResourceCardState[],
): ResourceCost
```

Colour the numbers by type as today (`--crystal`/`--gas` modifiers), and add a **shortfall
affordance**: when `available.crystal < requested.crystal` (or gas), tint that Available number.
That is a display comparison, not a legality check — the server still decides.

Drop `RESOURCE_COST_MARKERS_ART` from this block if the two-icon strip doesn't read well at the
new layout; the shared `resourcemarkers.jpg` is a printed crystal/gas price strip, not a pair of
separable icons. Prefer the same blank-card icons the compact panel already uses
(`/assets/resources/{crystal,gas}-blank.png`) so all three surfaces agree visually.

## 6. Requested (whole cart) vs. what one drop actually pays

The engine builds **one unit per `BuildUnit` command**. The cart can hold several. So:

- **Requested** = the whole cart's cost. That is what the brief asks for and it's the right
  planning number ("this composition will cost me 5 minerals and 3 gas in total").
- The **payment sent on a single drop** = the staged assignment *at the moment of that drop*
  (Stream D). If the player stages the whole cart's worth and then places one unit, the server
  answers `IncorrectResourcePayment` and the drop rolls back — honest, and free of any
  client-side partitioning rule.

To make that legible rather than surprising, show a **per-item cost** on the parking piece the
pointer is over / dragging (a small `2◆ 1▲` chip). One extra readout, no new arithmetic —
`itemCost(item, tracks, raceCosts)` already exists in `buildCost.ts`.

Document the choice in `ParkingSpaceModal.tsx`'s header: *Requested is the cart total; a placement
pays what is staged now.*

## 7. The wire mapping — one new `ProjectionIndex` field

Composing a payment needs `ui resource-card id → wire ResourceCardId | PermanentResourceId`. No
such reverse lookup exists. Per hookup guide §2.2 ("add a field to this index rather than
re-deriving the mapping ad hoc"):

```ts
// src/live/projection/projectView.ts — ProjectionIndex
/** ui resource-card id (`res-<planet>-<n>`, `default-crystal`, `default-gas`) → the wire id it
 *  was projected from — an `AreaResourceCardId` for a planet card, a `PermanentResourceId` for
 *  a default header. The reverse lookup a composed BuildUnit payment needs. */
resourceCardIdByUiId: ReadonlyMap<string, ResourceCardId>
```

Populate it in the same two loops that already build `resourceCards` (the per-planet push and the
two synthetic default pushes) — zero new traversal. Extend `projectView.test.ts` with a case
asserting round-trip agreement between `view.localPlayer.resourceCards[i].id` and the index.

Conversion to `PaymentWire` lives in `src/live/buildPayment.ts` (**not** in `hud/`, which may not
import `sc-console/core`):

```ts
/** staged ui-card counts → the wire `PaymentWire` a construction command carries. Drops entries
 *  with a non-positive amount and entries whose ui id isn't in the index (a stale id after a
 *  re-seed) rather than emitting a broken payment. Pure; tested against a hand-built index. */
export function stagedToPaymentWire(
  staged: Readonly<Record<string, number>>,
  index: ProjectionIndex,
): PaymentWire
```

## 8. Files touched

| File | Change |
|---|---|
| `src/hud/common/resourceLabels.ts` + `.test.ts` *(new)* | the display-name guardrail |
| `src/state/buildStaging.ts` + `.test.ts` *(new)* | pure `stageWorker` reducer |
| `src/state/buildStagingStore.ts` *(new)* | the zustand wrapper |
| `src/hud/bottom/resourceModalPolicy.ts` + `.test.ts` | boolean → 3-way `resourceModalMode` |
| `src/hud/bottom/ResourceModal.tsx` + `.css` | staging mode, staged-vs-fixed badges, pool count, labels |
| `src/hud/bottom/ResourceSummaryPanel.tsx` | labels only |
| `src/hud/build/buildResources.ts` + `.test.ts` *(new)* | `availableFromStaging` |
| `src/hud/build/ParkingSpaceModal.tsx` + `BuildOverlay.css` | Requested/Available areas, per-item cost chip |
| `src/live/projection/projectView.ts` + `.test.ts` | `+ resourceCardIdByUiId` |
| `src/live/buildPayment.ts` + `.test.ts` *(new)* | `stagedToPaymentWire` |

## 9. Acceptance

- No user-visible "Crystal" anywhere; `grep -rn "Crystal" src/` returns only `resourceLabels.ts`'s
  own comment.
- With the build overlay open in live mode, dragging a pool worker onto a resource card:
  increments that card's **staged** badge, decrements the pool count, and increases **Available**
  for that card's type by 1. Dragging it back reverses all three.
- Workers already fixed by gamestate render their own badge and **cannot** be picked up.
- Closing and reopening the build overlay does not resurrect stale staged workers (`clear()` on
  overlay close).
- With the build overlay closed, the resource modal behaves exactly as it does today (readonly in
  live, optimistic DnD in mock) — no existing test changes.
