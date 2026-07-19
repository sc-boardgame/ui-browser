# Stream C — Resources, worker pool & reusable modal

The largest stream. It replaces the current read-only per-planet resource-strip panel
(`ResourceCards.tsx` + `resourceLayout.ts`, Iteration 2) with:

1. a **compact summary panel** next to the module placeholder — four fields: *Unavailable Workers*,
   *Worker Pool* (available), *Crystal*, *Gas* — driven by **server-provided numbers**
   ([`resource-overview.png`](./resource-overview.png) is the target);
2. a **reusable modal system** that opens when the panel is clicked (≈80% viewport height × 25%
   width, anchored far-left/far-top);
3. inside the modal, the resource cards **in detail** with **worker drag-and-drop onto snappoints** —
   a reusable DOM drag-and-drop-with-snappoints mechanism.

> **Cardinal rule:** the UI never computes resource/worker totals. Every number shown (unavailable
> workers, worker-pool count, per-resource value, workers-placed-per-resource) is a field the server
> sends. The modal's DnD is an *optimistic local move* (drag a worker token, drop it on a resource
> snappoint) with a `// TODO: reconcile with server events` marker — exactly like the scene's
> unit-group drops.

Internal order: **§1 assets → §2 data contract + fixtures → §3 compact panel → §4 modal + DnD.**
§3 and §4 both depend on §2; do §2 first.

---

## §1 — Assets

Add four source assets to `scripts/prep-assets.mjs` (new `WORKER_RESOURCE_FILES` section) and to
`scripts/assetDimensions.test.ts`. **Measure each file's real pixel size first** (`sharp(...).
metadata()` or an image viewer) and hard-code the measured values in the test — do not assume.

| Source (repo-root `assets/`) | Public dest | Used for |
|---|---|---|
| `main/shared/cards/workerpools-processed.png` | `resources/workerpool.png` | background of the Unavailable-Workers + Worker-Pool strip (one image, two labelled halves) |
| `main/shared/cards/Resources/resource-crystal-default-blank.png` | `resources/crystal-blank.png` | blank crystal card (blue/white) — value + worker overlay drawn on top |
| `main/shared/cards/Resources/resource-gas-default-blank.png` | `resources/gas-blank.png` | blank gas card (green) |
| `main/terran/arcturusmengsk/marker/special/worker-processed.png` | `markers/special/worker.png` | the worker symbol (compact panel + draggable token in the modal) |

- Follow the existing `copyOne(...)` pattern; put the new logs after the "Resources" section.
- The worker symbol is race-generic enough for the prototype (Arcturus's is fine); note in a comment
  that per-race worker art is a later concern.
- Extend `assetDimensions.test.ts` with a `describe('worker/resource blanks', …)` block asserting the
  four measured sizes (and alpha where relevant — the blanks and worker symbol are almost certainly
  RGBA).

---

## §2 — Data contract + fixtures

Extend `src/engine/types.ts` (the ONLY contract touch in Iteration 3). Keep every field
"server-provided number" per the cardinal rule.

```ts
// NEW — the worker pool (top strip). Server-provided; UI never computes these.
export interface WorkerPoolState {
  available: number    // "Worker Pool" — workers free to be placed
  unavailable: number  // "Unavailable Workers" — spent/committed workers
}

// NEW — one aggregate per resource type for the COMPACT summary panel (server aggregates;
// the UI shows them verbatim and does NOT sum the resourceCards array itself).
export interface ResourceSummary {
  value: number    // total shown on the compact crystal/gas field (right side)
  workers: number  // workers currently placed on this resource type (left side, next to the worker symbol)
}

// EXTEND ResourceCardState — how many workers sit on THIS specific card (for the modal detail).
export interface ResourceCardState {
  // …existing fields (id, planetId, areaIndex, type, value, art, depleted?)…
  workersPlaced: number // server-provided; 0 when none
}

// EXTEND LocalPlayerState:
export interface LocalPlayerState {
  // …existing…
  workers: WorkerPoolState
  resourceSummary: { crystal: ResourceSummary; gas: ResourceSummary }
}
```

**Fixtures (`src/engine/fixtures/playerView.ts`):**
- Add `workers: { available: 3, unavailable: 2 }` (matches [`resource-overview.png`](./resource-overview.png)).
- Add `resourceSummary: { crystal: { value: 5, workers: 1 }, gas: { value: 6, workers: 3 } }`
  (matches the overview image).
- Add `workersPlaced` to each of the six existing `resourceCards` entries (spread a few nonzero so the
  modal has something to show — e.g. give one bhekarro crystal card `workersPlaced: 1`, one tarsonis
  gas card `workersPlaced: 2`, the rest `0`). The compact summary numbers are independent aggregates,
  **not** derived from these — that is intentional (the "UI does not compute" rule); note it in a
  fixture comment.
- Update `fixtures.test.ts` if it snapshots or shape-checks `localPlayer` (it will need the new
  required fields to typecheck; add minimal assertions that `workers` and `resourceSummary` exist).

**`gameStore` (`src/state/gameStore.ts`):** `seed()` just stores `localPlayer` wholesale, so the new
fields flow through automatically. Add one optimistic mutator for the modal DnD (§4.4):
```ts
placeWorkerOnResource(resourceId: string, delta: number): void
  // moves `delta` workers between the pool and a resource card, optimistically.
  // Adjusts localPlayer.resourceCards[…].workersPlaced, localPlayer.workers.available/unavailable,
  // and the matching resourceSummary.workers. TODO: reconcile with server events.
```
Model it narrowly and guard against going below 0 / above the pool — but do **not** build a rulebook;
it is a display convenience for the prototype (mark with the standard TODO).

---

## §3 — The compact summary panel

Replace `src/hud/bottom/ResourceCards.tsx`'s current grouped-strip rendering with a compact
four-field panel that sits **next to the module placeholder**. Per the prompt the four fields are:
**1 Unavailable Workers · 2 Worker Pool (available) · 3 Crystal · 4 Gas.**

**Placement:** the prompt says "next to the module placeholder". Today `ResourceCards` is a fixed
top-of-play-area overlay (a `HudOverlay` sibling) and `ModuleSlots` lives in `BottomBar`'s left
cluster. Keep the resource panel where the mockup puts it (top-left of the play area) but lay its
four fields out as a compact horizontal (or 2×2) group adjacent to a **module placeholder** stub —
i.e. render a small module-slot placeholder as the panel's leading element so the panel reads as
"[modules] | [4 fields]" per the prompt. (Do not move the real `ModuleSlots` out of `BottomBar`;
the panel's leading element is a compact placeholder mirroring it — flag `[PLACEHOLDER]`.)

**Field rendering:**
- **Fields 1 & 2 (worker pool):** one `resources/workerpool.png` background image (the single asset
  contains both labelled halves — "Unavailable Workers" left, "Worker Pool" right). Overlay two
  numbers, **centered in each half**, "slightly transparent but well readable" (e.g. `opacity: 0.8`,
  bold, high-contrast text-shadow). Left number = `workers.unavailable`, right = `workers.available`.
  Derive the two half-centers from the measured asset width (§1) — don't hard-code pixel centers;
  compute `left = 25%`, `right = 75%` of the rendered width, adjusting to the art's actual label
  positions after a screenshot.
- **Field 3 (crystal):** `resources/crystal-blank.png` as the card background. Overlay, per the
  prompt / overview image:
  - **right side:** the value number (`resourceSummary.crystal.value`), styled to fit the crystal art
    (blue/white — light text with a dark outline reads on the icy art).
  - **left side:** the worker symbol (`markers/special/worker.png`) with the placed-worker count
    (`resourceSummary.crystal.workers`) beside/over it.
- **Field 4 (gas):** identical to field 3 with `gas-blank.png` and green-styled value text
  (`resourceSummary.gas.value`, `resourceSummary.gas.workers`).

**Interaction:** the whole panel is a single click target — clicking **anywhere** in it opens the
resource modal (§4). Give it `role="button"`, `tabIndex=0`, keyboard `Enter`/`Space` to open, and an
`aria-label` like "Resources — open detail". `pointer-events: auto` (it already is).

**Layout helper:** the compact number/overlay positions (per-field, derived from measured asset
aspect ratios) go in a small pure module `resourceLayout.ts` (repurpose the existing file — its
`groupResources`/`stackOffset` are now used only inside the modal, §4.2; keep them, add the compact
field-geometry helpers). Unit-test any non-trivial geometry (e.g. "worker-pool half centers", "field
overlay anchor points") the same way `STRIP_HEIGHT_PX` is derived-and-tested today.

**CSS:** rework `ResourceCards.css` (or add `ResourceSummary.css`) — the four fields, the two
worker-pool number overlays, and the crystal/gas value + worker overlays. Numbers use CSS custom
properties for the two accent colors (crystal blue, gas green) rather than inline literals.

---

## §4 — The reusable modal system + worker drag-and-drop

### §4.1 — A reusable modal component

Build a **generic** modal, not a resource-specific one (the prompt: "This type of modal should be a
reusable system"). Add `src/hud/common/Modal.tsx` + `Modal.css`:
- Props: `open: boolean`, `onClose: () => void`, `children`, and a `placement`/size config
  (default = the resource placement below; keep it a prop so other callers can reposition).
- Renders via a **portal into the shared pop layer** (`usePopLayer()` — same node `<Card>` uses) so
  it sits above the HUD; `pointer-events: auto` on the panel.
- **Default resource placement:** ≈`80vh` tall × `25vw` wide, anchored **far left / far top** (e.g.
  `top: var(--modal-inset)`, `left: var(--modal-inset)`), per the prompt. Add `--modal-inset` and the
  size fractions as CSS custom properties in `index.css`.
- Dismissal: a click-away (pointerdown outside the panel), an `Escape` key, and an explicit close
  affordance (a small `×`). Reuse the click-away pattern already in `CardHand.tsx` (guard against
  clicks inside the panel and inside any nested portaled element).
- Focus handling: move focus into the modal on open, restore to the opener on close (basic a11y; keep
  it small — a `useEffect` that focuses the panel is enough for the prototype).
- **Reusability check:** the resource modal must consume `Modal` with *zero* resource-specific code
  in `Modal.tsx`. Document the component so the next feature (e.g. a card-detail or planet-detail
  modal) can reuse it. This satisfies the prompt's "reusable system" requirement — call it out in
  `05`'s acceptance list.

### §4.2 — Resource detail content

Add `src/hud/bottom/ResourceModal.tsx` — the content rendered inside `<Modal>`:
- Shows the resource cards **in detail** (the full per-planet cards that used to live in the play-area
  panel — reuse `groupResources`/`stackOffset` from `resourceLayout.ts` to lay them out, now here
  instead of in the compact panel). Cards are large/readable here (this is the "in detail" view).
- A **worker pool region** (source of draggable worker tokens) showing `workers.available` worker
  tokens (or a count + a single draggable token that decrements the pool — pick the simpler token
  model; see §4.3).
- Each resource card is a **drop target** with a **snappoint** (or a small row of snappoints for
  multiple worker slots). Dropping a worker token on a card calls
  `gameStore.placeWorkerOnResource(cardId, +1)`; dragging one off (back to the pool) calls it with
  `-1`. Show each card's current `workersPlaced` (worker symbol + number, matching the compact art).

### §4.3 — A reusable DOM drag-and-drop-with-snappoints mechanism

The scene DnD (`scene/dnd/*`, `useDragToken`) is **THREE/world-space** and cannot be reused for DOM.
Build a small, self-contained **DOM** DnD, kept generic so it is reusable (mirror the scene system's
*shape*: a drag payload, a snap-target registry, a nearest-within-radius hit test):

- `src/hud/common/dnd/useDomDrag.ts` — a pointer-drag hook: `pointerdown` on a token captures the
  pointer, tracks the live position in a **ref** (no per-frame `setState` — update a CSS transform via
  `ref.style.transform` in the pointermove handler, matching the repo's "continuous values in refs"
  rule), and on `pointerup` resolves the nearest registered snap target within a radius and fires its
  `onDrop`.
- `src/hud/common/dnd/snapRegistry.ts` — register/unregister snap targets by id with a screen-space
  rect/center (`getBoundingClientRect`); a pure `nearestSnap(point, targets, radius)` helper
  (**unit-tested** — this is the reusable, testable core: nearest-center-within-radius, ties broken
  deterministically, `null` when none in range).
- Keep the payload generic (`{ kind: 'worker'; … }`) so a future DOM drag (e.g. dragging a hand card
  onto a play-area DOM target) can reuse the same hook + registry. Document it as the DOM sibling of
  `scene/dnd`.

Interaction detail: while dragging, render a floating worker-token copy (a portal or an absolutely
positioned element following the pointer via the ref); highlight the snap target under the pointer
(nearest-within-radius) the way `DragLayer` highlights the scene drop target.

### §4.4 — Wiring

- The compact panel (§3) `onClick`/`onKeyDown` sets local `open` state (or a `uiStore` field —
  `resourceModalOpen`, if you prefer central state; a component-local `useState` in the panel is fine
  since nothing else needs to know) and renders `<Modal open><ResourceModal/></Modal>`.
- Worker drops mutate via `gameStore.placeWorkerOnResource` (§2), optimistic + TODO-marked.
- **Nothing in the modal computes totals** — it moves whole worker tokens between pool and card and
  lets the (mock) store adjust the already-server-provided numbers. When the real transport lands,
  the drop dispatches a command and the numbers come back from an event (the existing reconciliation
  seam).

---

## Files touched (Stream C)

| File | Change |
|---|---|
| `scripts/prep-assets.mjs` + `scripts/assetDimensions.test.ts` | copy + dimension-test 4 new assets (§1) |
| `src/engine/types.ts` | `WorkerPoolState`, `ResourceSummary`, `ResourceCardState.workersPlaced`, `LocalPlayerState.workers`/`resourceSummary` (§2) |
| `src/engine/fixtures/playerView.ts` + `fixtures.test.ts` | seed workers/summary/workersPlaced (§2) |
| `src/state/gameStore.ts` | `placeWorkerOnResource` optimistic mutator (§2/§4.4) |
| `src/hud/bottom/ResourceCards.tsx` → rework (rename to `ResourceSummaryPanel.tsx` if clearer) | compact 4-field panel + click-to-open (§3) |
| `src/hud/bottom/resourceLayout.ts` (+ test) | add compact field-geometry helpers; keep grouping for the modal (§3/§4.2) |
| `src/hud/bottom/ResourceCards.css` → `ResourceSummary.css` | compact panel styling (§3) |
| `src/hud/common/Modal.tsx` + `Modal.css` | **new** reusable modal (§4.1) |
| `src/hud/bottom/ResourceModal.tsx` (+ CSS) | **new** resource detail + worker DnD content (§4.2/§4.4) |
| `src/hud/common/dnd/useDomDrag.ts`, `snapRegistry.ts` (+ test) | **new** reusable DOM DnD-with-snappoints (§4.3) |
| `src/index.css` | `--modal-inset` + modal size / accent-color custom properties |
| `src/hud/HudOverlay.tsx` | mount unchanged (panel + its modal live where `ResourceCards` did) |
