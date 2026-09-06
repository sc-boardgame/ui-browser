# UI Design — As-Built (`ui-browser` main screen)

**Status:** the prototype described here is complete and committed, through **Iteration 3.1** — a
short fix pass on top of Iteration 3, landed as three streams: relocating the resource summary
panel into the bottom bar + doubling worker-icon art + resource-modal detail polish (headers, no
per-card value overlay, top-left-anchored snappoints), retuning the z-axis half-disc marker to cap
the stub bridge flush instead of floating near the tip, and replacing the ineffective card-height-
relative enlarge lift with a viewport-height-scaled top anchor (see the Iteration 3.1 note at the
top of [§8](./ui-design/08-deviations.md)). **Iteration 3** before it landed four parallel work
streams on top of Iteration 2.1: scene-marker/snappoint fixes and a dice-pattern unit-token cluster
layout, a z-axis marker orientation+placement rework with world-space route snappoints, a compact
worker/resource summary panel backed by a new reusable modal + DOM drag-and-drop system, and
lifted/isolated card-enlarge & hand-hover behavior. Iteration 2.1 before that was a follow-up fix
pass on top of Iteration 2: real per-area unit membership replacing round-robin display, the order
marker switched to the textured `hexagon.obj` model, a corrected z-axis marker rotation, and the
hand reworked from a screen-centered MTG-Arena fan into a compact inline slot in the bottom bar.
Iteration 2 itself added per-area snappoints, a real resource-card panel, and real hero/faction
art. Iteration 1 landed at `main` tip `6aaa215` ("Wave 3: Phase 7 — top bar polish, play boundary,
integration pass"); Iterations 2, 2.1, 3, and 3.1 build on top of it per
[`../agents/tasks/iteration2/README.md`](../agents/tasks/iteration2/README.md),
[`../agents/tasks/iteration3/README.md`](../agents/tasks/iteration3/README.md), and
[`../agents/tasks/iteration3.1/README.md`](../agents/tasks/iteration3.1/README.md). On top of
3.1**, branch `claude/unit-models-faction-colors` (2026-07-21) replaced the placeholder box+count
unit-group token with real per-race `.obj` unit models painted the owner's color, and switched
player/token colors from seat-based (`colorIndex`) to faction-based (leader identity derived from
`heroArt`), also driving new `--faction-accent` HUD theming — see
[`../agents/tasks/unit-models-faction-colors/PLAN.md`](../agents/tasks/unit-models-faction-colors/PLAN.md)
and §4.4, §6, §7 below. Hookup-Phase iterations 4 ("wiring the build overlay to a real `BuildUnit`
command"), 5 (console-panel catch-up, live-defect fixes, camera rotation, the build step-flow
rework), and 6 (map gestures for unit movement, the Commands area, the purchase overlay + Inventory)
followed, each narrated in place in [§13](./ui-design/13-build-modal.md) and
[§11](./ui-design/11-console-panel.md)/[§12](./ui-design/12-live-map.md) rather than re-summarized
here. **Iteration 7** then moved four of the ten Setup-phase steps (choosing a faction, placing
drawn planets/a base, placing the two-ended z-axis route, composing starting forces) off the console
and onto the board/HUD directly — a Setup picker (a faction roster beside a detail pane; under Brood War it also carries the Stage I Leadership-card choice, rendering the real scanned cards), a step-driven staging area
shared by three features, candidate-driven placement ghosts, and a compose-locally/submit-once
starting-forces flow — per
[`../agents/tasks/iteration7/README.md`](../agents/tasks/iteration7/README.md); see
[§14](./ui-design/14-setup-phase.md). **A late rework**, after the repo owner played the merged build,
replaced the Setup staging area's text/`<img>` tiles and floating DOM drag chip with a shared
`hud/common/staging/StagingTile.tsx` component — the same per-tile mini-`<Canvas>` idiom the build
flow's Inventory tiles now render through too — so all five staged kinds (planet, base, unit,
transport, z-axis route) show their real 3D asset, both staged and mid-drag; added a wheel-rotate
gesture that cycles the dragged planet among the server's own offered candidates at the hovered grid
cell (never a client-computed angle); and fixed two rendering defects (an invisible half-placed
z-axis marker, an over-transparent provisional starting-forces token) reported from live play — see
§14's own account and the closing pass's
[acceptance report](../agents/tasks/iteration7/acceptance-report.md). **Iteration 8** began as a
full-screen **combat viewport** prototype (`src/hud/combat/`, all new, client-local exactly as
`src/hud/build/` once was) — a modal, fixed camera, deterministic slot table, a phase-gated
six-turn placement flow with a hot seat, staging→skirmish drag-and-drop, units facing each other, a
card hover/click preview — and then, in the maintainer's own words, *"is now no longer prototype —
we have left prototype and are now talking about the actual hookup with the live game."* The rest
of the iteration hooked the same viewport to the real server: a pure projection
(`src/live/projection/projectBattle.ts`) turns a live `BattleFrame` into the identical store shape
the prototype already rendered; every arrangement/support/card/resolve/retreat gesture submits a
real command selected from the server's own `legal` list, never constructed client-side; a resolved
skirmish's cards and a hidden-but-placed card's presence are reconstructed from the event stream,
because neither fact can ever appear on a `PlayerView`; and a spinning marker on the map
(`src/scene/map/BattleAreaMarker.tsx`) opens and reopens the viewport for whichever battle is
actually current. The mock hot seat and its `TopBar` debug entries remain, for offline/debug use
only. See [§15](./ui-design/15-combat-viewport.md) for the as-built system;
[`../agents/tasks/iteration8/README.md`](../agents/tasks/iteration8/README.md) and the sibling
`iteration9`/`iteration10` task docs hold the iteration's own planning record, which was repeatedly
revised in place as the live hookup proceeded and is not itself a reliable description of the
result. **Iteration 11** moved `PlayEventCard`/`DeclineEventCards`/`ResolveDrawnEventCard` off the
console and onto the board at Regrouping Step 8: a centred, clickable tray of the local player's own
event cards (`src/hud/event/EventCardTray.tsx`) with a show/hide toggle; a pure pick-vs-form
classifier (`src/live/eventCardPlay.ts`, calling `sc-console/core`'s own `needsResolutionEditor`
rather than re-deriving it) driving a second gesture-owned row in the Commands bar for 24 of the 38
printed designs; and, for the fourteen designs that need a real form, hand-offs to surfaces that
already exist — the Build overlay's Technology/Upgrades page, and a granted-unit staging area
(`src/hud/event/EventCardStaging.tsx`) whose tiles carry a real printed label and a real 3D model,
read independently from the published catalog rather than guessed from an opaque option index. Two
items (an `addOneToHand` variant, a multi-area board composer) were designated cuts. See
[§16](./ui-design/16-event-cards.md) for the as-built system;
[`../agents/tasks/iteration11/`](../agents/tasks/iteration11/README.md) holds the iteration's own
planning record, corrected in place where the shipped code disagreed with it. This document
describes what actually exists in `src/`, verified by reading the code — not the original plan. For
the Iteration-0 plan this was originally built from, see
[`../agents/tasks/implementation-init/`](../agents/tasks/implementation-init/README.md) (superseded
by this document where the two disagree — [§8](./ui-design/08-deviations.md) lists the differences).
For a fast-start contributor guide, see [`summarization.md`](./summarization.md).

Reference design: [`main-screen-figma.png`](./main-screen-figma.png).
Running-app screenshots: [`../agents/verification/`](../agents/verification/) (`01-initial-load.png`,
`02-after-pan.png`, `03-after-zoom.png`, `04-menu-open.png`, `05-hand-open.png`,
`06-card-enlarged.png`) — **these predate Iteration 2 / 2.1 / 3 / 3.1** (taken against the
Iteration-1 collapsed hand and pre-area planet rendering, and don't reflect the Iteration 2.1 hand
rework, the Iteration 2/2.1 scene fixes, Iteration 3's marker/resource-panel/modal work, or
Iteration 3.1's fix pass either); no fresh screenshots against the current build exist yet, see
[§10](./ui-design/10-known-limitations.md).

This document is split across multiple files. This page holds the overview/scope (§1, below); the
rest live in [`ui-design/`](./ui-design/) — see the **Contents** table.

---

## 1. Overview & scope

`ui-browser` is a **visual + interaction prototype of the main screen** of a digital *StarCraft:
The Board Game* client. It renders one full-screen scene: a pannable/zoomable 3D map of connected
planets, framed by four HUD chrome areas (top phase strip, left opponent rail, bottom play area,
and a screen-fixed "play boundary" frame). There is no game logic — every affordance is either
driven by hard-coded mock data or is a labeled no-op.

**What's real:**
- The rendering architecture: one R3F `<Canvas>` + a DOM overlay, wired together through two
  zustand stores.
- Pan, zoom, planet-click-to-focus-camera, unit-group token drag-and-drop between planets, and
  (Iteration 3) a draggable placeholder route-marker token that snaps onto any real route or
  z-axis-stub snappoint (all pointer-driven, no physics engine).
- The card display model (preview → hover-enlarge, on-demand loading, concurrency cap) used
  identically by the hand, event cards in play, and the discard pile.
- (Iteration 3) A reusable DOM `<Modal>` component and a reusable DOM drag-and-drop-with-snappoints
  mechanism (`hud/common/dnd/`), first consumed by the resource summary panel's click-to-open detail
  modal and its worker-token drag-and-drop.
- A typed `EngineClient` seam with a `MockEngineClient` reading from hand-authored fixtures,
  shaped like the future server's `PlayerView`/`Catalog` contracts.
- Five permitted, real asset sets: combat cards, the card back, planet marker textures, the
  `World*.obj` planet models, and two sliced event-card cells.
- Real per-race unit models on the map: every unit-group token renders a real `.obj` model (its
  own unit type, or the owner's race-representative marine/zealot/zergling as fallback), painted
  solid in the owner's faction color — see §4.4.
- A faction-driven color scheme: player/token colors are assigned by FACTION (the leader slug
  parsed from `PlayerSummary.heroArt`), not seat order, so the same leader always renders the same
  color; the local player's faction color also drives select HUD accents (the play-boundary frame,
  top-bar active-phase highlight, active-player indicator, a `FactionPanel` accent edge) via
  `--faction-accent` — see §6 and §7.

**What's mocked / stubbed:**
- All game state (`src/engine/fixtures/`) — one hand-authored `PlayerView` snapshot, no server.
- `EngineClient.sendCommand`/`getLegalCommands`/`subscribeEvents` — typed, callable, and wired at
  the app root, but they no-op / return `[]` / yield nothing. Token drops mutate `gameStore`
  directly (optimistic, prototype-only), not through a command.
- Every non-permitted visual (module/resource icons, conquest chips, badges, unit portraits
  elsewhere in the HUD) — CSS/geometry/text placeholders, explicitly marked `[PLACEHOLDER]` in
  source comments. (On-map unit-group tokens are **no longer** in this bucket — they're real
  per-race models as of the unit-models branch, see above; faction/hero logos were already real
  since Iteration 2.)

**Hard "prototype-only" boundaries** (see [`08-open-questions-and-risks.md`](../agents/tasks/implementation-init/08-open-questions-and-risks.md) §4 for the original list, honored as-built):
no command/event loop, no cross-boundary (DOM→Canvas) drag, no building units or playing cards
onto the map, no real transport, no responsive/mobile layout, no client-side rules logic.

---

## Contents

The rest of this document lives in [`ui-design/`](./ui-design/), one file per section:

| § | File | Covers |
|---|---|---|
| 2 | [`02-architecture.md`](./ui-design/02-architecture.md) | Canvas+DOM hybrid, component tree, `gameStore`/`uiStore` state topology, the `engineClient` seam |
| 3 | [`03-screen-areas.md`](./ui-design/03-screen-areas.md) | The four HUD chrome areas — left rail, bottom bar, main map, top bar — and the play-boundary frame |
| 4 | [`04-map-viewport.md`](./ui-design/04-map-viewport.md) | The 3D map: camera, planet model pipeline, coordinate system, tokens/attachments, pan/zoom, drag-and-drop |
| 5 | [`05-card-display-model.md`](./ui-design/05-card-display-model.md) | The shared `<Card>` component, image loading queue, the hand, the shared pop layer |
| 6 | [`06-data-contracts.md`](./ui-design/06-data-contracts.md) | `src/engine/types.ts`, the planet manifest, fixture content, the palette |
| 7 | [`07-design-tokens.md`](./ui-design/07-design-tokens.md) | Colors/spacing/radii tokens, the placeholder-vs-real-asset table |
| 8 | [`08-deviations.md`](./ui-design/08-deviations.md) | Where the as-built code differs from the original plan, Iteration 2 / 2.1 / 3 summaries |
| 9 | [`09-testing.md`](./ui-design/09-testing.md) | Test runner, current suite status, file-by-file coverage table |
| 10 | [`10-known-limitations.md`](./ui-design/10-known-limitations.md) | Open TODO seams, resolved-in-iteration notes, remaining known gaps |
| 11 | [`11-console-panel.md`](./ui-design/11-console-panel.md) | The hookup-Phase-2 console panel (`src/console/`): the `sc-console/core` consumption seam, transport/proxy, session/store, the tabbed panel + command menu/editors, tests, and the Phase-3 seam |
| 12 | [`12-live-map.md`](./ui-design/12-live-map.md) | The hookup-Phase-3 live map (`src/live/`): the wire→UI projection layer, session unification & live mode, the gesture→command bridge, the confirm handoff, live-mode policies on existing surfaces, the import-boundary architecture, tests, and deviations from the plan |
| 13 | [`13-build-modal.md`](./ui-design/13-build-modal.md) | The build modal (`src/hud/build/`): live build data in the catalog, the coordinated Building + Parking-space modals, the composition/cost data model, 3D model resolution, the cross-portal drag-and-drop, and the asset pipeline additions |
| 14 | [`14-setup-phase.md`](./ui-design/14-setup-phase.md) | The Setup phase (`src/hud/setup/`, `src/hud/common/staging/`, `src/live/setup*`, `src/scene/map/SetupPlacementLayer.tsx`/`SetupCarriedPiece.tsx`): the eleven `SetupStep`s and the legal-set turn signal, the picker (faction roster + detail pane, and every Brood War Leadership-card choice with the real card scans — Stage I at Setup, Stage II/III at Regrouping), the step-driven staging area built on the shared `StagingTile` real-asset renderer, candidate-driven planet/base placement ghosts with wheel-rotate cycling, the z-axis two-stage gesture, compose-locally starting forces, and the shared `resolveSceneDropTarget` extraction |
| 15 | [`15-combat-viewport.md`](./ui-design/15-combat-viewport.md) | The combat viewport (`src/hud/combat/`, live-hooked this iteration): the modal shell and five bands, the fixed camera + deterministic slot table, the two side vocabularies (`CombatBattleSide`/`CombatSide`) and the nine-step phase model, the mock hot seat vs. live-mode read-only store, the live projection (`live/projection/projectBattle.ts`), the event-stream-only battle-result/card-reveal derivations, the map's battle marker, the step-7–9 choosers and retreat handoff, and the import boundary that holds it all together |
| 16 | [`16-event-cards.md`](./ui-design/16-event-cards.md) | Playing an Event card on the board (Iteration 11): the tray (`src/hud/event/EventCardTray.tsx`) and its R5/R6 toggle policy, the `eventCardsInHand`/`pendingEventCardResolution` projection and its redaction rules, the `eventCardPlay.ts` pick/form classifier and the options row (`src/live/hud/EventCardOptionsRow.tsx`), the technology/building-module Build-overlay hand-offs, the granted-unit staging area (`src/hud/event/EventCardStaging.tsx`) and Q2's closed unit-model question, the M3×M7 merge defect and its fix, and the two designated cuts |
| 17 | [`17-platform-input.md`](./ui-design/17-platform-input.md) | Platform input: the table of browser built-ins the app suppresses and which engine each switch actually reaches (`touch-action`, `user-select`, `-webkit-touch-callout` vs. the `contextmenu` event, `-webkit-user-drag`, the WebKit `gesture*` events), the scoped context-menu policy (`src/platform/contextMenuPolicy.ts` + `src/hud/ContextMenuSuppressor.tsx`) and its console/editable-field carve-outs, and the pointer→click activation contract (`src/live/hud/tapActivation.ts`) that stops one tap both opening a pointer-anchored popover and picking from it |
| 18 | [`18-gpu-budget.md`](./ui-design/18-gpu-budget.md) | The asset budget: the rule that nothing is shipped, uploaded or kept alive beyond what its surface can display. The build-time asset pipeline (`scripts/prep-derivatives.mjs` + `src/assets/assetBudgets.ts`, 893 MB -> 415 MB) and the card `srcset` variants (`src/hud/common/cardSrcSet.ts`); the runtime texture cap (`src/scene/lib/cappedTexture.ts`) and its drift sweep; the WebGL context admission budget (`src/state/webglContextBudget.ts`) with its two capability signals and no device branch; the map's context-loss recovery (`src/scene/mapContextRecovery.ts`); the per-surface renderer settings table and the one optimization deliberately deferred |

Each split file cross-references others by section number (e.g. "§4.4") — the number matches the
file's own leading digit, so §4.4 is always in `04-map-viewport.md`.
