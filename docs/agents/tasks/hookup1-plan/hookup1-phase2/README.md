# Implementation Plan — Hookup Phase 2 (`ui-browser` console panel)

This directory is a **detailed, hand-off-ready implementation plan** for **Phase 2** of the
three-phase server-hookup effort. It is written so an agentic development team can pick it up and
build without further discovery work.

> **Task source:** [`../prompt.md`](../prompt.md). Phase 2 verbatim:
> *"Integrate the console in the ui-browser: On the right side of the browser screen there should be
> a vertical button to open a console. This console should be a relatively small modal that floats
> in the top right corner of the screen. This is supposed to be a VISUALIZATION of the separate
> ui-console/ application."*
>
> **Phase 1 is complete** — the standalone terminal client lives in `../../../../../../ui-console/`
> and can play a full game against the server. Phase 2 does **not** rebuild any of that logic: it
> **re-renders `ui-console`'s isomorphic `src/core/` in the browser** as a React frontend. Phase 3
> (later) wires the existing map/HUD affordances to the same session/command interface.

## The one idea Phase 2 is built on

`ui-console` was deliberately split (design ch. 2, the "one hard constraint"):

```
src/tui/   ← Node-only terminal frontend (readline, @inquirer, ANSI, fs) — NOT reused
src/core/  ← ISOMORPHIC (browser + Node): transport, sse, session, model, format, commands
```

`src/core/` imports no `node:*`, touches no `process`, emits no ANSI — only `fetch`,
`ReadableStream`, `AbortController`, `TextDecoder`, `setTimeout` (a guarantee **enforced** by
`ui-console/src/core/isomorphic.test.ts`). Everything Phase 2 needs already exists there and is
tested: the HTTP client, the SSE reconnect state machine, the `GameSession` orchestrator, all
screen/event/rejection formatters (plain `string[]`/`string`), the legal-command drill-down tree,
strict wire serialization, and the pure payment/card-set/starting-forces editors.

**Phase 2 = a "frontend swap."** We build a React frontend over `core/` that mirrors what `tui/`
does in the terminal, mounted as a floating panel in `ui-browser`. This was the explicit reason the
isomorphic split exists — Phase 1's design docs name it three times (README, design ch. 2, ch. 8).

## Required reading (in order)

1. [`../../../../design/summarization.md`](../../../../design/summarization.md) — `ui-browser`
   quick-start (architecture, `EngineClient` seam, HUD/modal patterns, conventions).
2. [`../../../../../../ui-console/docs/design/README.md`](../../../../../../ui-console/docs/design/README.md)
   — the whole Phase-1 design, **especially** ch. 2 (architecture / isomorphic core), ch. 3
   (transport & SSE), ch. 4 (session & state), ch. 5 (command layer), ch. 6 (formatting & screens),
   ch. 7 (the terminal frontend — the thing we re-implement in React).
3. [`../../../../../../server/docs/api-reference.md`](../../../../../../server/docs/api-reference.md)
   + design ch. 04 (HTTP) / ch. 05 (observe & reconnect) / ch. 07 (identity & auth). The wire
   contract `core/` already consumes.

## Two load-bearing facts discovered during planning (read these before designing anything)

Both are settled below; they are called out here because they shape the whole plan.

- **The server has _no_ CORS and cannot be reached from a browser directly.** There are zero
  `Access-Control-*` headers anywhere in the server (grep-confirmed), and every game endpoint needs
  an `Authorization: Bearer` header, which makes the request "non-simple" and triggers a CORS
  preflight the server never answers. **Solution: same-origin via a proxy — a permanent architecture,
  not a dev hack.** The app always issues relative requests (`baseUrl = ''`); a Vite proxy fronts it
  in dev and a reverse-proxy/gateway fronts it in prod (the exact posture the server's design ch. 07
  already assumes). Same pattern, two implementations, identical app code. See
  [`01 §1.3`](./01-core-consumption-and-transport.md).
- **`core/` is already browser-SSE-safe** *because* it refused `EventSource` in Phase 1. Native
  `EventSource` can neither send `Authorization` nor set `Last-Event-ID` as a request header — both
  fatal here. `core/sse/*` uses streaming `fetch` + its own frame parser + its own reconnect/resume
  state machine, which is exactly what a browser needs. Nothing about SSE has to be rebuilt.

## What we are NOT doing in Phase 2 (scope guards)

- **Not** touching the mock-data map/HUD. `ui-browser` keeps running on `MockEngineClient`; the
  console panel is a **self-contained, independent** real-server client living beside it. Unifying
  the two (a real `EngineClient` backed by `GameSession`) is **Phase 3** — Phase 2 must leave that
  seam clean, not pre-wire it.
- **Not** re-implementing or forking any `core/` logic in `ui-browser`. Duplicating the wire mirror
  is explicitly forbidden (design ch. 8, the drift alarm). We consume `core/`; we never copy it.
- **Not** porting the Node-only `tui/` modules (`readline`, `@inquirer`, `picocolors`, `fs` config,
  the alternate-screen play loop). React components replace them.
- **Building** the production deployment (a live gateway/ingress) is out of scope, but **designing for
  it is in scope**: Phase 2 must not bake in anything dev-only. The same-origin transport is a
  permanent architecture with a documented prod implementation and a committed reference proxy config
  (§01 §1.3); production **identity/token-issuance** (the server has no login endpoint today) is
  flagged as an upstream dependency, not invented. What we don't do is stand up the actual prod
  environment.

## The work streams

| # | Stream | One-line goal | Doc |
|---|---|---|---|
| A | **Core consumption & transport** | Make `ui-browser` consume `ui-console`'s `core` across a real package boundary (npm workspace + a `./core` `exports` entry backed by built `dist` + `.d.ts`; raw source-alias only as a labeled interim), stand up the same-origin proxy in **both** dev (Vite) and prod (reference reverse-proxy config, incl. SSE un-buffering), and add a browser connection/token config (localStorage). **Foundational — a de-risking spike gates everything else.** | [`01-core-consumption-and-transport.md`](./01-core-consumption-and-transport.md) |
| B | **Console session & state** | A `ConsoleProvider` that owns one `GameSession` (StrictMode-safe, like `EngineProvider`) and a `consoleStore` (zustand) that its callbacks feed; seat add/switch, hotseat, and view-refetch-on-event wired to React. | [`02-console-session-and-state.md`](./02-console-session-and-state.md) |
| C | **Panel shell, screens & event feed** | The right-edge vertical toggle button + the floating top-right panel (persistent, pointer-events-correct), the monospace screen renderer over the `core` `build*` screens, the live event-narration feed, and the connect/seat bar. | [`03-panel-shell-and-screens.md`](./03-panel-shell-and-screens.md) |
| D | **Command menu, editors & send** | The legal-command drill-down (`buildMenuTree` → clickable nested React menu with back-nav + auto-refresh on events), the confirm→`submit` path, `formatRejection` rendering, and React drivers over the pure payment / card-set / retreat / starting-forces editors. `compose`/raw-send as a stretch. | [`04-command-menu-and-editors.md`](./04-command-menu-and-editors.md) |
| — | **Milestones, testing & acceptance** | Phasing, dependency order, the mandatory tests (incl. a browser-side isomorphic guard), acceptance criteria mapped to the prompt, and the explicit Phase-3 handoff. | [`05-milestones-testing-acceptance.md`](./05-milestones-testing-acceptance.md) |

**Dependency order.** A is the foundation and **must land first** — in particular its spike
(§1.1) proves the import + proxy mechanism before any UI is written. B depends on A (it constructs
`core` classes). C and D both depend on B (they read the `consoleStore` and call the `GameSession`),
but C and D are largely independent of each other and can run in parallel once B's store shape is
frozen. The natural build order is **A → B → (C ∥ D)**.

## Suggested ownership & agent sizing

Per the orchestration model used by prior iterations (size the agent to the task):

| Stream | Complexity | Suggested model | Notes |
|---|---|---|---|
| A — core consumption & transport | **High (risk, not volume)** | **Opus 4.8** | Small code surface, but it's the cross-project packaging/proxy plumbing everything else rests on: standing up the workspace + `core` `exports`/`.d.ts` boundary, and the same-origin proxy in dev **and** prod (incl. SSE un-buffering). Each has a failure mode; the spike must clear them first. Consuming built `dist`+types sidesteps the TS-version/module-mode divergence — a reason to prefer it over the raw source-alias. |
| B — console session & state | Medium | **Sonnet 5** | Mostly wiring an imperative, already-tested `GameSession` to a zustand slice + a StrictMode-safe provider, following the existing `EngineProvider` pattern. |
| C — panel shell, screens & feed | Medium | **Sonnet 5** | DOM/CSS panel + toggle (mirrors `LeftRail`), and rendering `string[]` screens into `<pre>`. Low algorithmic risk; the care is in pointer-events/z-index and not reflowing the map. |
| D — command menu, editors & send | **High** | **Opus 4.8** | The richest interaction surface: recursive menu navigation, editor state machines driven from React, staleness/auto-refresh, rejection loops. All the hard logic is already pure in `core`; the work is faithful React drivers over it. |

## The end-state (what "done" looks like for Phase 2)

A `ui-browser` dev session (`npm run dev`, with the server running on `:7070`) shows a slim vertical
**"Console"** button on the right edge. Clicking it opens a floating, monospace, terminal-styled
panel in the top-right corner. In it a user can: enter a base URL + seat token(s); see the live
status line, board/planet/player/hand/battle/setup screens, and a streaming event narration
identical in wording to the terminal client; open the legal-command drill-down menu, drill to a
leaf, review the exact wire JSON, and **Send** it; edit payments / card sets / starting forces
before sending; see rule rejections rendered with their bespoke explanation; and (with two seats
held) hotseat between seats. The panel is a genuine second client — playing through it advances the
same game the terminal `ui-console` sees. The mock-driven map is untouched and unaffected.
</content>
</invoke>
