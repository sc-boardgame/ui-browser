# 05 — Milestones, testing & acceptance

Phasing, dependency order, the mandatory tests, acceptance criteria mapped back to the prompt, and
the clean handoff to Phase 3.

## Dependency order & milestones

```
A (foundation) ──► B (session+store) ──► C (panel/screens/feed)
                                     └──► D (menu/editors/send)
                                     C ∥ D once B's store shape is frozen
```

| Milestone | Contents | Exit criterion (green bar throughout) |
|---|---|---|
| **M0 — Spike (Stream A §1.1)** | Prove package-boundary import (built `core` + `.d.ts`) + type surface + proxy-SSE against the real server. | The three spike checks pass; consumption mechanism recorded; spike removed. |
| **M1 — Plumbing (Stream A)** | Workspace + `ui-console` `./core` `exports`/barrel/`declaration`, `ui-browser` dep + build-ordering, dev Vite proxy **and** committed prod reverse-proxy reference config, `connectionConfig`. | `npm run build`/`lint`/`test` green; `sc-console/core` imports via its `.d.ts`; SSE verified through the dev proxy and against the prod-config SSE settings. |
| **M2 — Session wiring (Stream B)** | `ConsoleProvider` + `consoleStore` + seat/hotseat/connect/resync actions + typed-error notices. | Fake-session test green; adding a real seat token flips `connectionState` and populates the store. |
| **M3 — Read-only console (Stream C)** | Toggle + persistent panel, `ScreenView` (7 screens + raw), `ConnectBar`, `EventFeed`. | A connected seat shows live status/board/…/battle + streaming events; map stays interactive behind the panel. |
| **M4 — Interactive console (Stream D)** | `DoMenu` + `ConfirmSend` + the four editors; event-driven auto-refresh; rejection loop. | Sending through the panel advances the same game a terminal `ui-console` sees; edits change the POSTed JSON; rejections render. |
| **M5 — Polish & stretch** | Optional color, collapse/resize/persist, `compose`/raw-send, docs update. | Nice-to-haves landed or explicitly deferred; docs synced. |

A minimal-but-useful console ships at **M3** (read-only visualization + live narration); **M4** makes
it playable. If Phase-2 time is constrained, M3 is a legitimate intermediate deliverable and M4/M5
can be split off — but the prompt's intent ("theoretically fully play a game" via the console) is
met only at M4.

## Testing plan

`ui-browser` uses Vitest (`test` env `node`, `globals:false`, `src/**/*.test.ts(x)`). Keep the
`ui-browser` convention: **prefer a pure module + colocated `*.test.ts`** over DOM/component tests.
The heavy lifting is already tested in `ui-console/src/core` (232 tests) — **do not duplicate those
suites**. New tests are small and target the browser adapter layer only:

1. **`src/console/connectionConfig.test.ts`** — localStorage round-trip, missing-key tolerance,
   token-secret handling (no accidental logging).
2. **`src/console/consoleStore.test.ts`** — event-tail cap, notice cap, seat-switch reset, view-set.
3. **Provider wiring (fake session)** — inject a fake `ServerClientLike` + fake `streamFactory` (the
   exact pattern `ui-console/src/core/session/session.test.ts` uses) so `onEvent`/`onConnectionState`/
   `onTurnChange`/`onNotice` land in the store with **no network and no timers**.
4. **Menu-navigation reducer (`DoMenu`)** — push/pop path, group vs leaf, collapsed-leaf→editor,
   stale-rebuild-preserves-path-where-possible, over a fixture `Command[]`.
5. **Submit-result handling** — fake session returning `{ok:false, rejection}` → editable loops,
   non-editable stickies; `{ok:true}` returns to menu.
6. **The browser isomorphic guard (`src/console/importBoundary.test.ts`)** — mirror
   `ui-console`'s `isomorphic.test.ts` in spirit: scan `src/console/**` and **fail** if anything
   imports from `ui-console/src/tui`, from any `core/**/*.test.ts`, or from `node:`. This pins the
   "consume `core`, never `tui`" contract on the browser side.

**The cross-repo drift alarm stays in `ui-console`** (`core/model/wireManifest.test.ts` vs
`rulesEngine/docs/data/wire-manifest.json`). `ui-browser` inherits its protection automatically by
consuming `core` — do **not** add a second mirror or a second alarm here (design ch. 8).

Green-bar definition (unchanged, both repos): `npm run build` exits 0, `npm run lint` prints nothing,
`npm test` all pass.

## Live verification (against a running server)

Beyond unit tests, verify the shipped panel against a real server (the way Phase 1 was verified):

- Start the server (`cd server && ./gradlew run`), grab a printed seat token; `npm run dev` in
  `ui-browser`.
- Open the console panel, connect (base URL `''`/same-origin via proxy), add the seat token → seat
  resolves; status/board render; the feed narrates live.
- Run **two clients on the same game**: the browser panel on `player1` and a terminal `ui-console` on
  `player2` (or the browser holding both seats with hotseat). Confirm an action taken in one appears
  in the other's feed, and that redaction differs per seat.
- Drive at least one command end-to-end through the menu (e.g. place an order in Planning) and one
  editor (a payment or starting-forces edit); provoke one rejection (e.g. a wrong-step command) and
  confirm the 3-line block renders with its `rule:` id.
- Confirm the mock-driven map/HUD is visually and behaviorally **unchanged** (no regressions from the
  new provider/panel).

## Acceptance — mapped to the Phase-2 prompt

> *"On the right side of the browser screen there should be a vertical button to open a console."*
- ✅ Right-edge vertical toggle (§03.1), mirroring `LeftRail`, `pointer-events` correct.

> *"This console should be a relatively small modal that floats in the top right corner of the screen."*
- ✅ Bespoke persistent floating panel, top-right, comfortably smaller than the default modal (§03.2).
  Persistent-not-auto-dismiss is a deliberate, documented deviation from `Modal` (a console must
  survive map interaction — required for Phase 3).

> *"This is supposed to be a VISUALIZATION of the separate ui-console/ application."*
- ✅ The panel renders `ui-console`'s **isomorphic `core/`** verbatim — same screens, same event
  narration, same drill-down menu, same editors, same wire JSON — in the browser. No `core` logic is
  reimplemented or copied; `ui-browser` imports it (§01). This is the "frontend swap" the isomorphic
  split was designed for.

## Explicit Phase-3 handoff (do not build these now)

Phase 3 ("hook up existing UI elements to execute commands through the same interface") builds on the
seam Phase 2 leaves clean:

- The console's `GameSession` is the single real-server client. Phase 3 can introduce a real
  `EngineClient` implementation (replacing `MockEngineClient` in `EngineProvider`) **backed by the
  same session/transport** — at which point the map and the console share one connection and one
  event stream. Phase 2 deliberately keeps the console self-contained and does **not** pre-wire this,
  so the mock map keeps working and Phase 2 stays de-risked.
- Map/HUD affordances (drag a unit, place an order, pay for a build) would, in Phase 3, construct the
  same `Command` objects and call the same `session.submit` / editor modules this stream drives —
  which is why all that logic lives in `core`, reachable from both the panel and the map.

Leave a short `TODO(phase-3)` note at: the `ConsoleProvider`/`EngineProvider` boundary (the two
clients to be unified), and the `baseUrl` seam (dev proxy → production gateway, §01.3).

**Production readiness carried by Phase 2 (so Phase 3 / go-live isn't surprised).** Even though Phase 2
doesn't stand up a live environment, it must leave prod on rails: (1) the same-origin transport with a
committed reverse-proxy reference config incl. SSE un-buffering (§01.3); (2) `baseUrl = ''` so the same
build works behind any gateway; (3) a documented cross-origin + server-CORS escape hatch for the case a
same-origin proxy isn't possible; and (4) the one genuinely-open upstream item flagged, not invented —
**production identity/token-issuance**: the server currently has no login/token endpoint (tokens are
printed at startup / returned by admin bootstrap), so a real deployment needs either a login that hands
the browser its seat token or a gateway that injects it. That is server/identity work; Phase 2's job is
to name it as a blocking prod dependency and keep the `connectionConfig`/`baseUrl` seams ready for it.

## Docs to update as Phase 2 lands

- `ui-browser/docs/design/summarization.md` + the relevant `ui-design/` split file(s): add the
  `src/console/` subsystem, the `sc-console/core` consumption seam, and the Vite proxy. Follow the
  established pattern — the plan is newer and wins where they disagree; keep the as-built design doc
  in sync as each milestone lands.
- A one-paragraph "Phase 2" note in `ui-console/docs/design/` (or its deviations file) recording that
  the browser now consumes `core/` (and whether a `core/index.ts` barrel was added), closing the loop
  the Phase-1 docs opened when they promised "Phase 2 reuses `core/` in the browser."
</content>
