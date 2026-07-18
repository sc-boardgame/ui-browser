# Implementation Plan — Main-Screen Prototype (Iteration 0)

This directory is a **detailed implementation plan** for the very first UI iteration of the
digital _StarCraft: The Board Game_ client (`ui-browser`). It is written so that an agentic
development team can pick it up and build the prototype without further discovery work.

> **Scope of this plan: the main screen only, as a visual + interaction prototype.**
> No real gameplay, no real backend. We build the _shell_ — the four screen areas, the 3D map
> viewport, and mock-data-driven components — against the _contracts_ the real server/engine will
> eventually expose. See [`01-integration-context.md`](./01-integration-context.md).

## What we are building

A single full-screen "main screen" composed of four areas (numbering follows the task brief):

| #   | Area                          | Footprint                             | Content (prototype)                                                                                                                                                            |
| --- | ----------------------------- | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | **Left**                      | ~1/8 width × ~4/5 height, left edge   | Stacked _opponent overview cards_ (faction badge, name, conquest points, active marker)                                                                                        |
| 2   | **Bottom**                    | full width × ~1/6 height, bottom edge | Local player's play area: faction badge + name, buildable units, module slots, resource cards, event-cards-in-play, card hand (collapsed → opens on hover), draw/discard piles |
| 3   | **Main**                      | full screen (behind 1 & 2)            | The **3D map viewport**: connected planets on extruded blocks, angled top-down camera, pan/zoom in all directions, drag-and-drop of tokens                                     |
| 4   | **Top** _(implied by design)_ | full width, thin strip, top edge      | Phase indicator (PLANNING / EXECUTION / REGROUPING) + menu button. Present in the mockup; specced as a light overlay.                                                          |

The reference design is [`../../../design/main-screen-figma.png`](../../design/main-screen-figma.png)
(`ui-browser/docs/design/main-screen-figma.png`).

## Reading order

1. [`01-integration-context.md`](./01-integration-context.md) — what the engine/server give us, what is
   real vs. stubbed, and the client-side contract layer we build against.
2. [`02-tech-architecture.md`](./02-tech-architecture.md) — the R3F architecture decision (one Canvas +
   DOM overlays), state management, folder structure, coordinate systems, dependencies.
3. [`03-layout-system.md`](./03-layout-system.md) — the four areas: exact sizing, overlay stacking, and
   pointer-event routing so the map stays interactive behind the panels.
4. [`04-main-viewport.md`](./04-main-viewport.md) — the 3D scene: camera, planet meshes, connections,
   pan/zoom/drag controls, drag-and-drop, and the "drop into the map from elsewhere" seam.
5. [`05-component-specs.md`](./05-component-specs.md) — component-by-component specs for every area.
6. [`06-assets-and-data.md`](./06-assets-and-data.md) — asset pipeline (permitted asset sets, card loading,
   sprite-sheet slicing, planet-marker → OBJ mapping), the mock data model, and the faction palette.
7. [`07-milestones-and-acceptance.md`](./07-milestones-and-acceptance.md) — phased task breakdown with
   acceptance criteria and a suggested ownership split.
8. [`08-open-questions-and-risks.md`](./08-open-questions-and-risks.md) — decisions deferred, known
   risks, and things to confirm with the maintainer.

## Hard constraints (read before writing any code)

- **Assets:** use **only** the permitted sets this iteration — combat cards
  (`assets/main/terran/arcturusmengsk/cards/combat/`), the card back (`…/cards/genericcardbg.jpg`),
  planetary markers (`assets/main/shared/marker/planetary/planets/`) mapped onto the World OBJ models
  (`assets/main/shared/models/World*.obj`), and _optionally_ the event-card sprite sheet and generic token
  OBJs. **Every other visual** (faction logos, unit portraits, module slots, resource icons, conquest chips,
  dice, badges) is a **placeholder** built from CSS/geometry/text — proper art for those comes later. Two
  card categories exist (high-quality independent files vs. sprite-sheet-to-slice) and are handled
  differently. **Cards show as small previews and enlarge to full quality on hover** (the card display
  model); the full-quality asset loads on demand — never batch-load all cards. Full details in
  [`06-assets-and-data.md`](./06-assets-and-data.md) and [`05-component-specs.md`](./05-component-specs.md) §4.1.
- **No real backend exists.** All data comes from a local mock behind a typed `engineClient` seam
  shaped like the future HTTP/SSE API. Do not invent endpoints to call.
- **Prototype, not production.** Favor clear structure and correct architecture seams over polish.
  It must _look_ like the design and _feel_ interactive (pan/zoom/drag), driven by hard-coded mock
  state.
- **Don't over-engineer physics.** "Physics / drag-and-drop" in the brief means pointer-driven drag
  with snap-to-slot, not a rigid-body engine. See [`04-main-viewport.md`](./04-main-viewport.md) §5.

## Glossary (project terms used throughout)

- **Planet / area** — a node on the map; a disc image on a shallow 3D block. Holds order slots, unit
  groups, and a base indicator.
- **Conquest points** — the per-player victory counter shown on overview cards (the number in the mockup:
  `5`, `6`, `7`). _(Maintainer: use "Conquest", not "siege".)_ Treated as an opaque integer for the prototype.
- **Card display model** — cards in play/piles/hand are shown as small **previews**; hovering a card
  **enlarges it to a full-quality readable view**. This is the general way all cards are handled
  ([`05-component-specs.md`](./05-component-specs.md) §4.1).
- **Phase** — PLANNING / EXECUTION / REGROUPING, the round structure (from the rules engine). Shown in
  the top strip; purely presentational this iteration.
- **PlayerView** — the redacted per-player snapshot the engine exposes (`viewFor`). Our mock data model
  mirrors its _shape_, not its full contents. See [`01-integration-context.md`](./01-integration-context.md).
- **engineClient** — the client-side abstraction that will one day talk to the server (`GET /api/view`,
  `GET /api/events` SSE, `POST /api/commands`, `GET /api/catalog`, `GET /api/legal-commands`). For now it
  returns mock data.
