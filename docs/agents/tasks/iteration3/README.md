# Implementation Plan — Iteration 3 (`ui-browser`)

This directory is a **detailed, hand-off-ready implementation plan** for the third iteration of the
digital _StarCraft: The Board Game_ client (`ui-browser`). It is written so an agentic development
team can pick it up and build without further discovery work.

> **Scope:** still a visual + interaction prototype of the main screen, still driven entirely by
> hard-coded mock data behind the `EngineClient` seam. No rules engine, no server. Everything new
> here is presentation + interaction + a few mock-data shape extensions — **the eventual authority
> for area/route/resource/worker data is `../rulesEngine/`; for now it is encoded in fixtures.**
> Do not build a client-side rulebook. In particular: worker counts, resource values, and which
> worker sits on which resource are all **server-provided numbers** — the UI displays them and lets
> the user drag, but never computes totals.

Read the base context first if you have not:
[`../../../design/summarization.md`](../../../design/summarization.md) (quick-start) and
[`../../../design/ui-design.md`](../../../design/ui-design.md) (as-built, covers Iteration 2.1).
The Iteration 2 plan in [`../iteration2/README.md`](../iteration2/README.md) is the direct
predecessor — **Iteration 3 is a fix/polish pass on top of what Iteration 2 shipped**, so most tasks
here are edits to Iteration-2 files, not new subsystems. Where this plan and `ui-design.md` disagree,
this plan is newer and wins; **update `ui-design.md` (and its split `ui-design/` files) as you land
each task** (the orchestrator owns keeping the design docs in sync).

The original source prompt for this iteration is [`prompt.md`](./prompt.md) — this plan is its
decomposition and must not drop any requirement in it. Two reference screenshots ship alongside it:
[`current-looks.png`](./current-looks.png) (the map today, with every marker defect visible) and
[`resource-overview.png`](./resource-overview.png) (the target design for the four resource fields).

---

## What changes in Iteration 3 (the four work streams)

| # | Stream | One-line goal | Doc |
|---|---|---|---|
| A | **Scene markers & snappoints** | Delete the stray base-marker square; nudge/shrink order markers; raise 3-area snappoints; shrink unit tokens and give them a dice-pattern stacking layout; add a snappable placeholder marker on route snappoints. | [`01-scene-markers-and-snappoints.md`](./01-scene-markers-and-snappoints.md) |
| B | **Z-axis rework** | Fix the z-axis marker orientation (arc/black-background flip), reposition the markers so they CONNECT to their stub route like a normal planet-to-planet link, and add route snappoints on the z-axis stub. | [`02-zaxis-rework.md`](./02-zaxis-rework.md) |
| C | **Resources, worker pool & reusable modal** | Refactor the top-left resource panel into module-placeholder + 4 summary fields (unavailable workers / worker pool / crystal / gas) with real worker-pool + resource art and server-provided numbers; add a **reusable modal system** that opens on click and hosts the resource cards in detail with **worker drag-and-drop onto snappoints**. | [`03-resources-worker-pool-and-modal.md`](./03-resources-worker-pool-and-modal.md) |
| D | **Card display & hand polish** | Lift every prominently-displayed card (hover/click enlarge) higher so the lower play area stays clickable; stop the hand's hover-expand from shoving the event-card section and colliding with the draw/discard piles. | [`04-cards-and-hand.md`](./04-cards-and-hand.md) |
| — | **Milestones, testing & acceptance** | Phasing, dependency ordering, per-stream acceptance criteria, mandatory unit tests. | [`05-milestones-testing-acceptance.md`](./05-milestones-testing-acceptance.md) |

**Dependency order:** A, B, and D are independent and can run fully in parallel. Stream C has an
internal order (data-contract + fixtures first, then the compact panel, then the reusable modal +
DnD) but does not block A/B/D. The one shared touch point is the engine data contract
(`src/engine/types.ts` + fixtures) — Stream C is the only stream that extends it (worker/resource
fields); A/B/D need no new fields. If C lands its contract change first there are zero merge
conflicts; otherwise coordinate the single `types.ts` edit.

## Suggested ownership & agent sizing

Per the orchestration model in [`../mainprompt.md`](../mainprompt.md) (size the agent to the task):

| Stream | Complexity | Suggested model | Notes |
|---|---|---|---|
| A — scene markers & snappoints | Medium | **Sonnet 5** | Mostly constant nudges + one new pure layout helper (dice stacking) + a small draggable-placeholder component. 3D but low-risk; the math is unit-testable. |
| B — z-axis rework | **High** | **Opus 4.8** | 3D orientation + placement recalibration against the art; the hardest to get visually right. Pure transform math must be unit-tested; final alignment needs a screenshot check. |
| C — resources, worker pool & modal | **High** | **Opus 4.8** (or Sonnet 5 if the modal system is scoped tightly) | Largest surface: a data-contract extension, a rebuilt DOM panel, a brand-new reusable modal + a DOM drag-and-drop-with-snappoints system. Every pure helper unit-tested. |
| D — card display & hand polish | Low–Medium | **Sonnet 5** | DOM/CSS + one tweak to `computeEnlargedPosition` (a vertical lift) + hand-region layout isolation. Pure position math unit-tested. |

---

## Hard constraints (read before writing any code)

- **Keep the build green.** `npm run build` (tsc -b && vite build) exits 0, `npm run lint` (oxlint)
  prints nothing, `npm test` (vitest) all-pass. TS is strict-ish (`noUnusedLocals`,
  `noUnusedParameters`, `verbatimModuleSyntax` → use `import type`).
- **Unit tests for logic are mandatory.** Every new/changed pure helper (dice-pattern stacking,
  z-axis transform, route-snap placeholder placement, worker-pool/resource layout, modal snap
  hit-testing, enlarged-card vertical lift) gets a colocated `*.test.ts`. Follow the existing
  `src/scene/lib/*.test.ts` / `src/hud/common/*.test.ts` / `src/scene/map/*.test.ts` pattern — prefer
  a pure module + test over a DOM/component test.
- **The `EngineClient` seam is still frozen in shape.** New data flows in as new fields on
  `PlayerView` / `LocalPlayerState` / `ResourceCardState`, seeded once via `gameStore.seed()`. Never
  import `mockClient.ts` outside `EngineProvider.tsx`. All new mock data lives in
  `src/engine/fixtures/`. Only Stream C touches the contract.
- **No `setState` in `useFrame`.** Continuous values (drag position) stay in refs / imperative
  handlers. Snappoints, markers, worker tokens, and modal open/close are discrete/low-frequency →
  normal React + zustand is fine. The modal's worker-drag should follow the same
  refs-not-per-frame-state discipline the scene `useDragToken` already models (see
  [`03`](./03-resources-worker-pool-and-modal.md) §4.3).
- **Central constants over magic numbers.** Cross-cutting world/camera numbers stay in the frozen
  `src/scene/constants.ts`; scene-local numbers go in `src/scene/sceneConstants.ts`; HUD layout
  values are `:root` CSS custom properties in `src/index.css` or module-level consts. **Every
  calibration knob this plan asks you to "nudge" already exists as a named constant** (or should be
  added as one) — do not inline literals in components.
- **Assets are copied, never referenced in place.** The app only ever points at `public/assets/`; the
  repo-root `assets/` tree is the source, mirrored by `scripts/prep-assets.mjs`. Every newly-used
  asset (worker-pool background, blank crystal/gas cards, worker symbol) must be added to that
  script — see [`03`](./03-resources-worker-pool-and-modal.md) §1.
- **Asset dimensions are explicit, measured, and tested — never assumed.** Record each new asset's
  real pixel dimensions, derive layout numbers from the measured values, and add/extend the
  dimensions test (`scripts/assetDimensions.test.ts`) so a re-export that changes them is caught
  (this is how Iteration 2 handled the resource headers).
- **Terminology:** "conquest", never "siege". "Worker pool" = the available-workers field; the spent
  ones are "unavailable workers" (match the on-art labels in `resource-overview.png`).
- **Ignore planets `moria` AND `typhon`** for all route/area/z-axis computation (both special,
  out of scope, not in the prototype cluster) — unchanged from Iteration 2.

## Reference material

- **Defect screenshot:** [`current-looks.png`](./current-looks.png) — the ground truth for every
  "this looks wrong today" claim: the stray base-marker square poking out the bottom of each planet,
  the mis-nudged order hexagons, the over-large numbered unit tokens, the mis-oriented z-axis
  half-circles with their black backgrounds showing.
- **Resource target:** [`resource-overview.png`](./resource-overview.png) — the four resource fields
  as they should look: the worker-pool strip (unavailable-workers `2` / worker-pool `3`), the crystal
  card (value `5`, worker symbol + `1`), the gas card (value `6`, worker symbol + `3`).
- **Design mockup:** [`../../../design/main-screen-figma.png`](../../../design/main-screen-figma.png)
  — still the ground truth for overall layout.
- **As-built docs:** `docs/design/ui-design.md` + `docs/design/ui-design/` (per-section).
- **Iteration 2 plan:** [`../iteration2/`](../iteration2/README.md) — rationale for the current
  marker/area/route/z-axis/resource code you are editing; read the relevant stream doc before
  changing a file it introduced.
