# Milestones, testing & acceptance — Hookup Phase 3

## 5.1 Milestones (each independently landable, repo green after each)

| M | Contents | Streams | Exit criterion |
|---|---|---|---|
| **M0 — layout spike** | `galaxyLayout.ts` + `planetIdMap.ts` + the recorded real-Setup route fixture and its golden test. No UI change. | A (§1.2) | Golden layout test green: full real galaxy positioned, collision-free, sides aligned, stubs correct. **Gates everything.** |
| **M1 — projection** | `projectView`/`projectCatalog`/`ProjectionIndex` complete + tests; `Phase` union extended; placeholder card face in `Card.tsx`. | A | Projection suites green against wire fixtures; `npm test` fully green (no behavior change anywhere rendered). |
| **M2 — live map (read-only)** | Provider hoist, `SessionEngineClient`, live-mode policy + toggle, re-seed loop, `liveStore`, widened `sessionWiring` gate. | B | Manual: connect + seat ⇒ real game renders and tracks console-driven play live, incl. Setup growth and seat/hotseat perspective flips; toggle restores mock; no-connection behavior identical to Phase 2. |
| **M3 — core gestures** | Command bridge + matchers, legality-driven `accepts`, unit-drag Move/Transport, order-stack reveal + follow-up chooser, `PlaceOrder` popover, `PlaceBase` click, chooser popover, live gating of mock-only mutations, rejection toasts. | C, D (§4.2) | Manual two-seat game: a full Planning round + a Mobilize move-units step played entirely by map gestures; every gesture's action also reachable via console; rejection path exercised for real (drop on an illegal area via a stale cache window). |
| **M4 — confirm handoff & truthfulness** | `pendingConfirm` mailbox + `openConfirmFor`, `BuildUnit` DOM→scene drag routed through console payment confirm, resource-modal live policy, HUD truthfulness sweep, docs updates. | C (§3.5), D | Manual: a Build order's unit built via map-drag → console payment → send; modal read-only live; SETUP/GAME_OVER render sanely; all docs updated. |

Dependency order: **M0 → M1 → M2 → M3 → M4**; within M3, bridge matchers (pure) can be built in
parallel with the scene wiring once `ProjectionIndex` (M1) and `liveStore` (M2) shapes are
frozen.

## 5.2 The standing test bar

"Green" keeps its repo meaning: `npm run build` exits 0, `npm run lint` prints nothing,
`npm test` all passing. Phase 2 left **407 tests / 34 files**; every stream adds colocated pure
tests (projection, layout, bridge, wiring, handoff — enumerated per stream doc) and **must not
modify** existing suites except where a doc explicitly says "extends" (`consoleStore.test.ts`,
`connectionConfig.test.ts`, `sessionWiring.test.ts`). Prefer pure-module tests over
component/DOM tests, per the repo convention.

## 5.3 Boundary guards (extend, don't relax)

- `src/console/importBoundary.test.ts` stays as-is for `console/**`.
- New `src/live/importBoundary.test.ts` (same scanning pattern): `live/**` imports only
  `sc-console/core` (never `ui-console/src/**`, never `tui`, never `node:*`, never core test
  files) plus `src/engine/types`, `src/state/*`, `src/console/consoleStore`-level surfaces.
- New assertion (either file): **no file under `src/scene/**` or `src/hud/**` imports
  `sc-console/core`** — the wire contract keeps exactly two consumers (`console/`, `live/`).
  (The `live/hud/*` components from streams C/D live under `src/live/`, so the rule stays
  clean.)
- The cross-repo wire drift alarm remains `ui-console`'s (`wireManifest.test.ts`); `ui-browser`
  still adds **no second mirror** — the projection consumes `core` types only.

## 5.4 Acceptance criteria (mapped to the prompt)

> *"Hookup existing UI elements … interact with ui elements to execute commands where the ui
> already supports it … use the console application as the same interface … possible to use both."*

1. **Both surfaces, one game:** with a live server and two seats, any legal action taken in the
   console is reflected on the map within one view refetch, and vice versa. One `GameSession`,
   one SSE stream, one legal-commands authority — verified by code inspection + the M2/M3 manual
   scripts.
2. **Existing elements act:** unit tokens (drag = Move/Transport), order stacks (click = reveal,
   chooser = execute/event-card), planets (Planning popover = PlaceOrder; Setup area click =
   PlaceBase), buildable-unit tiles (drag = BuildUnit via console payment confirm). Each is an
   element that existed before Phase 3.
3. **Console as the shared interface:** every map gesture that needs editing/confirmation lands
   in the console's own ConfirmSend/editor flow; every chooser offers "open in console"; nothing
   was re-implemented beside it.
4. **No client rulebook:** grep-level check — no rule constant, no legality predicate outside
   "does a legal command match"; rejections render server text via `formatRejection`.
5. **Mock intact:** with no connection (or toggle off), the app is behaviorally identical to
   Phase 2; the full pre-existing test suite passes unmodified.

## 5.5 Open items & decided-deferrals (carry into known-limitations on landing)

| Item | Status |
|---|---|
| Combat/battle UI on the map | **Out of scope** (prompt's "where the ui already supports it"); console covers combat fully. |
| Planet placement / z-axis / starting-forces gestures | Out of scope; map renders Setup live, commands stay console-side (except `PlaceBase`). |
| Hand-verified combat/event card-art manifest | Follow-up task (placeholder card face until then — §1.6). |
| Multi-unit drag batching | Deferred stretch (§3.3); one unit per drag is the shipped semantics. |
| Resource-modal DnD as a `PaymentEditor` front-end | Deferred stretch (§4.3). |
| Per-event animation / client-side folding | Explicitly deferred (FR-3.3 inherited); re-seed is the mechanism. |
| `resourceSummary` computed in the projection | Documented deviation until the server view grows aggregates (§1.5). |
| Production identity/token issuance | Unchanged upstream dependency (`TODO(phase-prod)`). |
| DoMenu/live legal-cache unification | Cheap later cleanup, noted in code (§2.5). |

## 5.6 Manual verification script (M3/M4 sign-off)

1. `server`: `./gradlew run` (port 7070). `ui-browser`: `npm run dev`. Two seat tokens from
   startup stdout.
2. Console: add both seats, hotseat on. Play Setup **from the console** (factions → planets →
   bases *via map click where pending* → z-axis → starting forces → hands) and watch the galaxy
   assemble on the map after each placement.
3. Round 1 Planning: place all 8 orders **via map planet-popovers**, alternating seats through
   hotseat. Cross-check one placement from the console instead — map updates.
4. Execution: reveal via order-stack click; execute a Mobilize; move units by drag (legal areas
   highlight; an illegal drop attempt does nothing); force one rejection (act fast during a
   stale-cache window or drop with the wrong seat) — toast shows the server's explanation.
5. Execute a Build order: drag a unit tile to an area → console opens on payment confirm →
   adjust payment → send → unit appears on the map.
6. Toggle "Map: mock" — fixtures return instantly; toggle back — live state returns. Kill the
   server — connection indicator degrades exactly as in Phase 2; map keeps last-known state.
