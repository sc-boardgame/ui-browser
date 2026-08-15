# 03 — The resource overview (item 3)

> Remove the workerpool bg entirely. Make the gas field appear BELOW the crystal field. Above the
> crystal field (relatively small): left: partly greyed out worker icon with a number over it (not
> available worker pool), right: worker icon with number over it (worker pool). Show "Available
> workers" and "Unavailable workers" when hovering over the respective area. Move the entire
> resource overview section further to the left.

Owned by **M3**. Files: `hud/bottom/ResourceSummaryPanel.tsx`, `hud/bottom/ResourceSummary.css`,
`hud/bottom/resourceLayout.ts` (+ its test), `src/index.css` (one new token).

---

## 1. What it is today

Two rows. Top: one wide `workerpool.png` image (1415×501) with two numbers absolutely positioned at
its quarter-centres, the left one nudged down 15% of the strip height because the art's two labelled
halves are not at the same height. Bottom: crystal and gas fields **side by side**, each blank card
art with a value on the right and a worker icon + count on the left.

Both rows are visible in [`bottombar_current.png`](./bottombar_current.png).

## 2. What it becomes

```
┌─ .resource-summary ──────────────┐
│ ┌ __workers ────────────────────┐│   row 1 — NEW. No background art.
│ │  [dim worker] 0   [worker] 8  ││   two hoverable halves, "relatively small"
│ └───────────────────────────────┘│
│ ┌ __field--crystal ─────────────┐│   row 2 — the crystal blank card, unchanged art
│ │  [worker] 0            8      ││
│ └───────────────────────────────┘│
│ ┌ __field--gas ─────────────────┐│   row 3 — the gas blank card, now BELOW crystal
│ │  [worker] 0            4      ││
│ └───────────────────────────────┘│
└──────────────────────────────────┘
```

`.resource-summary` is already `flex-direction: column`. The change is: delete
`.resource-summary__workerpool` and its image, add `.resource-summary__workers`, and turn
`.resource-summary__resources-row` (a `flex-direction: row`) into
`.resource-summary__resources-column` (`column`), crystal first.

---

## 3. Deletions

| Symbol | File | Note |
|---|---|---|
| `WORKERPOOL_IMG` const + the `<img class="…__workerpool-bg">` | `ResourceSummaryPanel.tsx` | *"Remove the workerpool bg entirely"* |
| `.resource-summary__workerpool`, `__workerpool-bg`, `__pool-number` | `ResourceSummary.css` | replaced by §4's rules |
| the `__pool-number--unavailable` modifier class + its `unavailableWorkerYOffsetPx` inline `top` | `ResourceSummaryPanel.tsx:194-195` | **not a CSS rule** — `ResourceSummary.css` only defines the base `__pool-number` (`:63`); the modifier exists solely as a second class name in the TSX, and its offset is set inline. It goes at the call site. |
| `WORKERPOOL_ASSET_PX` | `resourceLayout.ts` | measured aspect of a deleted asset |
| `workerPoolHeightPx()` | `resourceLayout.ts` | only consumer was the deleted strip |
| `workerPoolHalfCenters()` | `resourceLayout.ts` | the ¼/¾ anchors of a deleted image |
| `UNAVAILABLE_WORKER_Y_OFFSET_FRACTION`, `unavailableWorkerYOffsetPx()` | `resourceLayout.ts` | existed *only* to compensate for the art's asymmetric halves (iteration 3.1 item 3). With the art gone the compensation is not just unnecessary, it would be wrong — the two numbers now sit at the same height, which is what iteration 3.1 was originally asked for and could not have. |
| the matching `describe` blocks | `resourceLayout.test.ts` | delete with their subjects |

**Do NOT delete** `resourceFieldHeightPx`, `RESOURCE_BLANK_ASSET_PX`, `RESOURCE_FIELD_ANCHORS`,
`worstDepletionOfType`, `depletionLabel`, `groupResources`, `stackOffset`, `STRIP_HEIGHT_PX`,
`RESOURCE_CARD_WIDTH_PX`, `DETAIL_CARD_WIDTH_PX` — the first three are still the crystal/gas fields'
geometry, and the rest belong to `ResourceModal`, which is out of scope.

**Asset:** `public/assets/resources/workerpool.png` becomes unreferenced. Leave the file and its
`scripts/prep-assets.mjs` copy entry in place, and note it in
`ui-design/10-known-limitations.md` — `scripts/assetDimensions.test.ts` asserts its dimensions, and
removing an asset from the pipeline is a separate, testable change from removing a renderer. See
[`08`](./08-open-questions.md) Q4.

---

## 4. The new worker row

### 4.1 Markup

```tsx
const WORKER_ICON = '/assets/markers/special/worker.png'   // unchanged, the existing asset

<div className="resource-summary__workers">
  <div
    className="resource-summary__worker-half resource-summary__worker-half--unavailable"
    title="Unavailable workers"
    aria-label={`Unavailable workers: ${workers.unavailable}`}
  >
    <img className="resource-summary__workers-icon" src={WORKER_ICON} alt="" draggable={false} />
    <span className="resource-summary__workers-count">{workers.unavailable}</span>
  </div>
  <div
    className="resource-summary__worker-half"
    title="Available workers"
    aria-label={`Available workers: ${workers.available}`}
  >
    <img className="resource-summary__workers-icon" src={WORKER_ICON} alt="" draggable={false} />
    <span className="resource-summary__workers-count">{workers.available}</span>
  </div>
</div>
```

Three points, each a real decision:

- **`title` is the hover text**, not a custom tooltip. The ask is *"show 'Available workers' and
  'Unavailable workers' when hovering over the respective area"* — the native tooltip is exactly
  that, needs no new component, works on keyboard focus via the paired `aria-label`, and this repo
  already uses it for the depletion badge (`ResourceSummary.css`'s `cursor: help` rule) and the
  Inventory button. Do not build a tooltip system for two strings.
- **The number is "over" the icon**, per the ask, i.e. overlapping it — not beside it. The icon is
  the layer, the count is absolutely positioned centred on it. This differs from the *existing*
  `__worker-cluster` inside the crystal/gas fields, which is icon-then-count side by side. Leave
  that one alone: it is the placed-worker count, a different fact, and the ask did not touch it.
- **The half is the hover target, not the icon.** `title` on the wrapper means the whole
  left/right area answers, which is what *"the respective area"* asks for.

⚠ `.resource-summary` is itself `role="button"` with an `onClick` that opens the resource modal. The
two halves must NOT stop propagation — hovering them shows a tooltip, clicking them still opens the
modal, exactly like clicking anywhere else in the panel. Add no `onClick` here.

### 4.2 The greying

*"partly greyed out"* — the unavailable half's **icon** is desaturated and dimmed; its **number is
not**, because an unreadable count is not the ask.

```css
.resource-summary__worker-half--unavailable .resource-summary__workers-icon {
  filter: grayscale(1) brightness(0.65);
  opacity: 0.55;
}
```

### 4.3 Sizing — "relatively small"

New token in `src/index.css`, beside the two that already exist:

```css
/* Iteration 14, item 3. The bottom HUD's worker row reads at a glance beside two resource cards;
   it is not the modal's drag target (`--worker-icon-size-detail`, 60px) and it is no longer the
   badge overlaid on a resource card (`--worker-icon-size`, 52px — still used by
   `.resource-summary__worker-icon`, unchanged). "Relatively small" is the ask, and 22px is what
   makes the panel's total height fit `--bottom-h` at 852x393, the tightest viewport — see
   03-resource-overview.md §5. */
--worker-icon-size-summary: calc(22px * var(--ui-scale));
```

```css
.resource-summary__workers        { display: flex; gap: var(--space-2); align-items: center; }
.resource-summary__worker-half    { position: relative; display: flex; align-items: center;
                                    cursor: help; }
.resource-summary__workers-icon   { width: var(--worker-icon-size-summary);
                                    height: var(--worker-icon-size-summary);
                                    object-fit: contain; user-select: none;
                                    filter: drop-shadow(0 1px 2px rgba(0,0,0,.8)); }
.resource-summary__workers-count  { position: absolute; left: 50%; top: 50%;
                                    transform: translate(-50%, -50%);
                                    /* 15px — under the ~16px text floor (iter. 13 doc 03 §2.3),
                                       left unscaled, same call `__worker-count` already makes. */
                                    font: 800 15px/1 system-ui, sans-serif;
                                    color: var(--worker-count-accent);
                                    text-shadow: 0 1px 2px rgba(0,0,0,.95); }
```

---

## 5. ⚠ The height arithmetic — this is why the numbers are what they are

Stacking gas below crystal makes the panel **taller**. [`07`](./07-testing.md) §3.1's fit invariant
says its resting visible height must be ≤ `--bottom-h`. The panel does not overflow — it is the one
cluster with no overflow spec — so that is a hard ceiling, not a soft one, and the **binding
viewport is 852×393** (a phone in landscape: `--ui-scale 0.546`, `--bottom-h` **65.5px**), not
1280×720.

⚠ Note the scale: `computeUiScale(852, 393) = min(1, max(0.5, min(0.666, 0.546))) = 0.546`, **not
0.5**. A first draft of this section assumed 0.5, put the ceiling at 64.8px, and derived a panel
0.5px too tall. `verify-geometry.mjs` in this folder is what caught it — run it, and port its
numbers rather than re-deriving them.

Measured aspects (`RESOURCE_BLANK_ASSET_PX`, already in `resourceLayout.ts`):
crystal `208/592 = 0.35135`, gas `223/592 = 0.37669`. Sum `= 0.72804`.

At `--ui-scale: 1`, with `--space-1 = 4px`:

| Term | px |
|---|---|
| border (1px × 2, unscaled per iter. 13 doc 03 §4) | 2.0 |
| padding `--space-1` × 2 | 8.0 |
| worker row (`--worker-icon-size-summary`) | 22.0 |
| gaps `--space-1` × 2 (worker→crystal, crystal→gas) | 8.0 |
| crystal field `100 × 0.35135` | 35.1 |
| gas field `100 × 0.37669` | 37.7 |
| **total** | **112.8** ✓ |

i.e. `2 + 110.8 × scale`. So:

```ts
/** [Iteration 14, item 3] Was 108. The panel is now THREE stacked rows (worker row, crystal, gas)
 *  instead of two, and its total height must still clear `--bottom-h` at EVERY reference viewport
 *  — the binding one being 852x393, where `--bottom-h` is 65.5px at `--ui-scale: 0.546`. 100 is
 *  the largest width for which it clears with a margin worth having (3.0px there, 7.2px at
 *  1280x720). See docs/agents/tasks/iteration14/03-resource-overview.md §5 and this folder's
 *  `verify-geometry.mjs`. Scaled via `scaledPx` at the point of use below, as before. */
const RESOURCE_FIELD_WIDTH_PX = 100
```

and `.resource-summary`'s `padding` and `gap` both drop from `var(--space-2)` (8px) to
`var(--space-1)` (4px). `WORKERPOOL_FIELD_WIDTH_PX` is deleted with the strip.

**All four reference viewports** (`verify-geometry.mjs` output; `07` §3.1 asserts them):

| Viewport | `--ui-scale` | `--bottom-h` | panel height | margin | fits |
|---|---|---|---|---|---|
| 1280×720 | 1.000 | 120.0 | 112.8 | 7.2 | ✓ |
| 1920×1080 | 1.000 | 178.2 | 112.8 | 65.4 | ✓ |
| 393×852 | 0.500 | 100.0 | 57.4 | 42.6 | ✓ |
| **852×393** | **0.546** | **65.5** | **62.5** | **3.0** | ✓ |

The last row is why `--space-1` is used rather than `--space-2` and why the icon is 22px rather than
24: at `--space-2` and 24px the panel is 66.0px against a 65.5px band — a fail, not a tight pass.

---

## 6. Position — "further to the left"

Two changes together deliver it:

1. **Item 2's deletions** remove the buildable grid + module slots that sat between the faction
   panel and the resource overview — ~330px at 1×, directly measurable in
   [`bottombar_current.png`](./bottombar_current.png).
2. **The resource overview becomes the FIRST child of the left cluster**
   ([`02`](./02-architecture.md) §1.3), ahead of the faction panel.

The cluster is anchored at `left: calc(var(--rail-w) + var(--hud-gap))` — flush against the
LeftRail, which is as far left as anything in the bottom HUD can go without sliding under it. The
rail's own height still stops at `--bottom-h` ([`01`](./01-current-state.md) §4.3), so the two never
overlap.

---

## 7. What does not change

- The panel is still one click target opening `ResourceModal` (`role="button"`, `tabIndex={0}`,
  Enter/Space).
- `uiStore.resourceModalOpen` and the build-overlay coupling (`RESOURCE_BUILD_PLACEMENT`,
  `PLACEMENT_DRAG_MODAL_CLASS`) are untouched.
- The per-type depletion badge (`worstDepletionOfType` / `depletionLabel`, issue #9) renders exactly
  as before on each field, bottom-left.
- Both fields still read `summary.crystal` / `summary.gas` straight from
  `localPlayer.resourceSummary`. **The UI never computes a total** — the cardinal rule.
- `ResourceModal` — the whole detail view and its worker drag-and-drop — is out of scope.
