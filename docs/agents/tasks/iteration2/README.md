# Implementation Plan — Iteration 2 (`ui-browser`)

This directory is a **detailed, hand-off-ready implementation plan** for the second iteration of the
digital _StarCraft: The Board Game_ client (`ui-browser`). It is written so an agentic development
team can pick it up and build without further discovery work.

> **Scope:** still a visual + interaction prototype of the main screen, still driven entirely by
> hard-coded mock data behind the `EngineClient` seam. No rules engine, no server. Everything new
> here is presentation + interaction + a few mock-data shape extensions — **the eventual authority
> for area/route/resource data is `../rulesEngine/`; for now it is encoded in filenames and
> fixtures.** Do not build a client-side rulebook.

Read the base context first if you have not: [`../../../design/summarization.md`](../../../design/summarization.md)
(quick-start) and [`../../../design/ui-design.md`](../../../design/ui-design.md) (as-built). Where this
plan and `ui-design.md` disagree, this plan is newer and wins; **update `ui-design.md` as you land
each task** (the orchestrator owns keeping the design docs in sync).

The original source prompt for this iteration is [`prompt.md`](./prompt.md) — this plan is its
decomposition and must not drop any requirement in it.

---

## What changes in Iteration 2 (the six work streams)

| # | Stream | One-line goal | Primary docs |
|---|---|---|---|
| A | **Data model & assets** _(foundation — do first)_ | Extend `types.ts` (planet areas, snappoints, resource cards, hero art), reconcile fixtures with the new filename-encoded planet data, rewire `prep-assets.mjs`. | [`01-data-model-and-assets.md`](./01-data-model-and-assets.md) |
| B | **Planets, areas & snappoints** | Map renamed planet JPGs onto the right OBJs, drop the drawn name label, subdivide each planet into 2/3/4 areas with per-area marker snappoints, add route snappoints, add the lower-left order-marker snappoint (stacking), and place textured z-axis half-circle markers on dangling stubs. | [`02-planets-areas-and-snappoints.md`](./02-planets-areas-and-snappoints.md) |
| C | **Cards & hand** | Enlarge all playfield cards; wire the new high-quality event-card files; rebuild the hand as an MTG-Arena-style revealed, bottom-protruding, dynamically-spaced, hover-lift/enlarge fan. | [`03-cards-and-hand.md`](./03-cards-and-hand.md) |
| D | **Resources & faction UI** | Replace the resource placeholder with real resource cards grouped by planet + type (crystal/gas) with strip-overlap stacking; replace the placeholder faction badges with the real hero logos. | [`04-resources-and-faction-ui.md`](./04-resources-and-faction-ui.md) |
| — | **Milestones, testing & acceptance** | Phasing, dependency ordering, per-stream acceptance criteria, mandatory unit tests. | [`05-milestones-testing-acceptance.md`](./05-milestones-testing-acceptance.md) |

**Dependency order:** Stream **A is a hard prerequisite** for B, C, and D (they all consume the new
types/fixtures/assets). B, C, D are independent of each other and can run in parallel once A lands.

## Suggested ownership & agent sizing

Per the orchestration model in [`../mainprompt.md`](../mainprompt.md) (size the agent to the task):

| Stream | Complexity | Suggested model | Notes |
|---|---|---|---|
| A — data model & assets | Medium | **Sonnet 5** | Touches contracts + the asset script; needs care but is mechanical once the tables in `01` are followed. |
| B — planets/areas/snappoints | **High** | **Opus 4.8** | The hardest task: 3D geometry, per-area centroid math, route/z-axis placement + rotation, texture-orientation calibration. Pure math must be unit-tested. |
| C — cards & hand | Medium–High | **Sonnet 5** | MTG-hand interaction is fiddly (dynamic spacing + reachability), but no 3D. Pure layout math must be unit-tested. |
| D — resources & faction UI | Low–Medium | **Sonnet 5** (or Haiku 4.5 for the faction-logo swap alone) | Mostly DOM/CSS + a grouping/stacking layout helper (unit-tested). |

---

## Hard constraints (read before writing any code)

- **Keep the build green.** `npm run build` (tsc -b && vite build) exits 0, `npm run lint` (oxlint)
  prints nothing, `npm test` (vitest) all-pass. TS is strict-ish (`noUnusedLocals`,
  `noUnusedParameters`, `verbatimModuleSyntax` → use `import type`).
- **Unit tests for logic are mandatory** (per `mainprompt.md`). Every new pure helper (area-centroid
  math, route/z-axis placement, resource grouping, hand spacing, filename parsing) gets a colocated
  `*.test.ts`. Follow the existing `src/scene/lib/*.test.ts` / `src/hud/common/*.test.ts` pattern —
  prefer a pure module + test over a DOM/component test.
- **The `EngineClient` seam is still frozen.** New data flows in as new fields on `PlayerView` /
  `Catalog` / `PlanetState`, seeded once via `gameStore.seed()`. Never import `mockClient.ts` outside
  `EngineProvider.tsx`. All new mock data lives in `src/engine/fixtures/`.
- **No `setState` in `useFrame`.** Continuous values stay in refs / the imperative controller.
  Snappoints, areas, and markers are discrete/static data → normal React + zustand is fine.
- **Central constants over magic numbers.** Cross-cutting world/camera numbers stay in the frozen
  `src/scene/constants.ts`; scene-local numbers go in `src/scene/sceneConstants.ts`; HUD layout values
  are `:root` CSS custom properties in `src/index.css` or module-level consts. Do not inline literals
  in components.
- **Assets are copied, never referenced in place.** The app only ever points at `public/assets/`; the
  repo-root `assets/` tree is the source, mirrored by `scripts/prep-assets.mjs`. Every newly-used
  asset must be added to that script (see `01`).
- **Asset dimensions are explicit, measured, and tested — never assumed.** New assets vary wildly
  (hero logos range 382²→1126² px; the two resource-field headers even differ in height: 592×208 vs
  592×223). Record each asset's real pixel dimensions, derive layout numbers (aspect ratios, the
  resource-field strip height, badge sizing) from those measured values, and add a test that asserts
  the expected dimensions so a re-export that changes them is caught. See `01` §4.6 and `05` §3.
- **Terminology:** "conquest", never "siege". Note the mockup's yellow half-circle "N" chip that the
  current code renders as `ConquestChip` is being **re-interpreted as a z-axis route marker** in this
  iteration — see `02` §5 for the disambiguation before you touch it.
- **Ignore planets `moria` AND `typhon` for all route/area computation this iteration** (`moria-special-5`
  and `typhon-L-2` — both special; explicitly out of scope per the prompt). Neither appears in the
  prototype cluster.

## Reference material

- **Design mockup:** [`../../../design/main-screen-figma.png`](../../../design/main-screen-figma.png).
  It is the ground truth for: the planet area-division shapes, the yellow z-axis half-circles (below
  Vyctor V, above Tarsonis), the lower-left order-marker hexagon on each planet, the resource block at
  the top-left of the play area, and the bottom-center hand.
- **Source asset trees** (repo-root `assets/main/…`): enumerated per-file in `01` and each stream doc.
- **As-built docs:** `docs/design/ui-design.md` and the Iteration-0 plan in
  [`../implementation-init/`](../implementation-init/README.md) (rationale; superseded where it
  disagrees).
