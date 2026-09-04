*Part of [UI Design — As-Built](../ui-design.md).*

## 11. The console panel (hookup Phase 2)

**Status:** landed and green. All code lives under `src/console/`, mounted as one extra sibling
inside `HudOverlay.tsx`'s `<PopLayerProvider>`, after `<BottomBar>`. It is a self-contained,
real-server client — a **visualization of the separate `ui-console` app** — that runs beside the
existing mock-driven map/HUD (§2–§7, untouched by this work). The plan lives in
[`../../agents/tasks/hookup1-plan/hookup1-phase2/`](../../agents/tasks/hookup1-plan/hookup1-phase2/README.md)
(five docs: 01 core-consumption-and-transport, 02 console-session-and-state, 03 panel-shell-and-
screens, 04 command-menu-and-editors, 05 milestones-testing-acceptance); where it and the code
disagree, this section documents the difference and the code wins — the main one is §11.8 below
(a tabbed panel, not a stacked one).

### 11.1 Why this exists / what's real

`ui-browser`'s map is driven entirely by `MockEngineClient` (§2.6) — no real server, no real
commands. The sibling `ui-console` package is a working terminal client against the real
StarCraft-board-game server, built with an isomorphic core (`src/core/`) specifically so a second
frontend could consume it later (`ui-console/docs/design/02-architecture.md`, "this is what makes
hookup Phase 2... a frontend swap"). Phase 2 is that frontend swap, done as an addition rather
than a replacement: a new panel that talks to a real server through `ui-console`'s core, dropped
in next to the untouched mock map. It shares no state, store, or engine seam with the map side —
see §11.3.

**What's real:** a real `GameSession` (from `ui-console`'s core) driving real HTTP + SSE traffic
against a real server; real legal-command drill-down, editors, and submit; a live event feed with
real per-seat redaction. **What's still a gap:** production identity (§11.2) and the deferred
manual-compose/raw-send stretch (§11.6).

### 11.2 The consumption seam: `sc-console/core`

`ui-browser` never imports `ui-console`'s TypeScript source directly. It depends on the sibling
package (`"sc-console": "file:../ui-console"` in `ui-browser/package.json`) and imports only
`sc-console/core`, resolved via an `exports` map in `ui-console/package.json`:

```json
"exports": {
  "./core": { "types": "./dist/core/index.d.ts", "default": "./dist/core/index.js" }
}
```

That maps to **built output** — `dist/core/index.js` + `dist/core/index.d.ts` — never `src/`.
`ui-console` was library-ified to make this a proper package boundary (no `core` game/session
logic changed to do it):

- **`ui-console/src/core/index.ts`** — a new curated public barrel: `GameSession`,
  `ServerClient`/`ServerClientLike`, the `build*`/`format*` screens and formatters, `buildMenuTree`,
  `toWireJson`/`wireForDisplay`, `labelCommand`/`labelFieldValue`, the payment/set/starting-forces
  editors, `CatalogIndex`, and the model/wire types. This is the one documented import surface
  between the two packages.
- **`ui-console/tsconfig.build.json`** now emits declarations (`declaration` + `declarationMap`),
  so `ui-browser` consumes the emitted `.d.ts` rather than recompiling `ui-console`'s NodeNext-style
  source under its own bundler-mode `tsconfig`. The emitted `.d.ts` was checked by hand for a
  `NodeJS.*` leak (there is none — every type it references is DOM/ECMAScript-standard).
- `ui-console/package.json` gained a `prebuild` (and `ui-browser` a `predev`) that builds
  `ui-console` first, so `dist/core/` is always fresh before `ui-browser` consumes it.
- There is **no root/umbrella workspace** — the two are separate git repos with no shared parent
  repo to commit a root `package.json` into, so this is a plain `file:` dependency, not an npm/pnpm
  workspace.

No logic under `core/` changed to support this — only the barrel, the `exports` map, and the
declaration-emit flag. `ui-browser` inherits the cross-repo wire-contract drift alarm
(`ui-console/docs/design/08-drift-alarm.md`) automatically by consuming `core`'s types; it adds
**no second wire mirror** of its own. A guard test enforces the boundary from the `ui-browser`
side — see §11.7's `importBoundary.test.ts`.

Every `src/console/*` import of a wire/model/session/format symbol comes from `sc-console/core`;
none re-declares a wire shape.

### 11.3 Transport: same-origin via proxy, not CORS — **superseded, see the correction below**

**Correction (interim fix, `2a973c3`/`134e945`, landed after this section was written): this is no
longer the primary architecture.** At the time this section was written the game server sent no
CORS headers at all, so a browser could not call it cross-origin — full stop — and same-origin via
a proxy was the only option, permanent rather than a dev-only hack. Both premises are now dead: the
server implements CORS (manager `contracts.md` §2.3 — preflight on `/api/*`, the request `Origin`
echoed only when it is in `SCBG_CORS_ALLOWED_ORIGINS`, `Authorization` + `Last-Event-ID` allowed and
exposed), and the deployment topology changed so that no proxy baked into this image could reach the
server even if it wanted to: one shared `ui-browser` deployment now serves every game, and each game
gets its own Route (`game-<shortId>.apps.<cluster-domain>`) provisioned by the manager per-game — a
reverse proxy in front of `ui-browser` cannot same-origin an API whose host doesn't exist until a
game is provisioned. **Cross-origin is now the primary transport**; same-origin-via-proxy (below) is
a dev convenience, not the destination — see §11.14 for the `/join` handoff this travels alongside,
and `src/console/connectionConfig.ts`'s own header comment, which now records this correction in
place of the `TODO(phase-prod)` it used to carry. The rest of this section describes the
architecture as it stood at Iteration 5's own landing, kept for its dev-proxy detail (still accurate
for `npm run dev`) and as a record of what changed and why:

The game server sends **no CORS headers** and never answers the OPTIONS preflight an
`Authorization` header triggers, so a browser cannot call it cross-origin — full stop. The
console therefore issues **relative requests**: `GameSession`/`ServerClient` are constructed with
`baseUrl = ''` (the default, see `connectionConfig.ts` below), and something in front of the app
must same-origin the API. This was a **permanent architecture with two implementations of one
pattern**, not a dev-only hack, at the time it was written:

- **Dev**: `ui-browser/vite.config.ts`'s `server.proxy` maps `/api` and `/admin` to the game
  server (`VITE_SC_SERVER` env override, default `http://localhost:7070`), `changeOrigin: true`.
  Vite's proxy streams SSE (`GET /api/events`) un-buffered — proven by the Stream-A de-risking
  spike referenced in the file's own comments.
- **Prod**: `ui-browser/deploy/` is a **committed reference config**, not application code — an
  `nginx.conf.example` and a `Caddyfile.example`, both proxying `/api` + `/admin` (+ serving the
  static SPA for everything else) with the SSE un-buffering a reverse proxy must get right:
  `proxy_buffering off`, a long `proxy_read_timeout` (SSE streams can idle for a long time),
  `proxy_http_version 1.1`, no `gzip` on `text/event-stream`, and `Last-Event-ID` passed through
  so core's resume/reconnect works end to end. Caddy needs only the idle-timeout raised — it
  flushes `text/event-stream` un-buffered by default.

**Escape hatch, not preferred:** if a deployment ever needs a genuinely cross-origin API, that
requires adding CORS to the *server* (OPTIONS preflight, `Access-Control-Allow-Origin`/`-Headers`
including `Authorization` + `Last-Event-ID`) — upstream server work, out of scope for this repo,
and weakens the posture same-origin gives for free. See `deploy/README.md`. **This "if a deployment
ever needs" is no longer hypothetical — see the correction at the top of §11.3: the upstream CORS
work landed, the deployment topology now requires it, and this is the shipped architecture, not an
escape hatch.**

**Open upstream dependency — production identity — RESOLVED, see §11.14.** seat tokens today are
printed at server startup or returned by `POST /admin/bootstrap`; there is no login/token-issuance
endpoint. Manual token entry into `src/console/connectionConfig.ts`'s localStorage-backed store is
the dev stand-in — a real deployment needs a login/gateway that hands the browser its seat token,
which is server/identity territory beyond Phase 2. Marked `TODO(phase-prod)` at the
connection-config seam. **This is what the `/join` handoff (§11.14) resolves**: the manager mints
seat tokens and hands one to a player through a URL fragment, so the gateway this paragraph asked
for exists now, upstream of this repo — manual paste-a-token remains only for a locally-run server
with no manager in front of it.

`src/console/connectionConfig.ts` holds `{ baseUrl, seats: {token, player?}[], adminToken?,
activeSeat?, hotseat?, open? }` under one localStorage key (`sc-console:connection`), with
tolerant load/coerce (garbage/missing fields default rather than throw), a `redactConnection`
helper that masks tokens before anything logs a connection object (the non-secret fields —
`activeSeat`/`hotseat`/`open` — pass through verbatim), and a structural `KeyValueStore` interface
so tests can inject an in-memory store instead of the DOM's `localStorage`. This is the **full**
persisted shape: earlier in Phase 2 only `baseUrl` survived a reload; seats, the active seat,
hotseat, and panel-open now do too (§11.4's `restoreConnection`).

### 11.4 Session & state: `ConsoleProvider` + `consoleStore`

**`ConsoleProvider.tsx`** owns the **one** `GameSession` for the whole panel, mirroring
`EngineProvider.tsx`'s StrictMode-safe single-instance pattern: a `useRef` holds the session,
constructed lazily on first render so React's dev double-invoke never builds a second one. Unlike
`EngineProvider`, it renders children **unconditionally** — the base URL is always known (defaults
to `''`), so the panel is usable (public reads) before any seat is added.

Teardown is deliberately **deferred**: `GameSession.close()` is one-way (no reopen), so a naive
`useEffect` cleanup calling it directly would break under StrictMode's synchronous
setup→cleanup→setup dance — the simulated cleanup would permanently close the session before a
real user ever added a seat. The provider defers the close to a `queueMicrotask`; StrictMode's
same-tick remount cancels the pending flag before the microtask runs, while a genuine unmount has
no following setup to cancel it, so the deferred close goes through.

`ConsoleProvider` also owns `connect(baseUrl)` (closes the old session, resets the store's
connection fields, rebuilds a new `GameSession`) and exposes `addSeat`/`switchSeat`/`setHotseat`/
`resync` — thin wrappers implemented in **`sessionActions.ts`** — via `useConsole()`
(`{ session (getter), actions }`, throws outside the provider, mirrors `useEngine()`).

On mount, an effect replays the persisted connection onto that freshly-built session via
`actions.restoreConnection(session, conn)`: every saved seat token is re-added (each one
re-resolves to a player and re-persists itself through the normal `addSeat` path), a stale/rotated
token that no longer resolves is pruned from storage with a notice rather than aborting the rest,
then the saved `activeSeat` is restored with a `switchSeat` (since `GameSession.addSeat`
auto-activates whichever seat was added *first*, which may not be the seat that was active when the
page was closed), then `hotseat`. This is async (re-adding a seat round-trips to the server), so —
unlike the synchronous, guarded `sessionRef` construction above — it runs from a `useEffect`; a
`restoredRef` one-shot guard makes it StrictMode-safe (the effect's setup→cleanup→setup double-invoke
in dev would otherwise re-issue every `addSeat` call a second time).

**`sessionWiring.ts`**'s `wireSession(session)` is the callback→store glue, called once per
constructed session: `onEvent` appends to the capped, seq-deduped event tail (below) and schedules
a **coalesced view-refresh** (one `queueMicrotask` per burst, so a flurry of events doesn't trigger
a refetch per event) that only actually calls `session.view()` while the panel is **open** on a
**view-backed screen** (not `'status'`, which needs no view); `onConnectionState`/`onNotice` map
straight onto store setters. `onTurnChange` also re-syncs seat metadata, since a hotseat
auto-switch changes the active seat under the hood — when it does, that path resets only the
**view** (`store.resetView()`), never the event feed, for the same reason `switchSeat` doesn't
(below).

**`sessionActions.ts`**'s wrappers (`addSeat`, `switchSeat`, `setHotseat`, `resync`, plus
`restoreConnection` — §11.4 above) are plain async functions over an already-constructed
`GameSession` — not store thunks — so they're unit-testable against a fake session with no React
rendering. Each maps typed transport errors (`AuthError`/`ForbiddenError`/`ApiVersionError`/
`ServerUnreachableError`/`BadRequestError`/`HttpStatusError`) to a human-readable `consoleStore`
notice instead of throwing, and applies the "reset the **view** on redaction change" policy: force
a fresh view on the first `addSeat`, any `switchSeat`, and `resync` (a seat switch invalidates the
previously-shown view, since redaction is per-seat) — but, as of this pass, deliberately does
**not** touch the event feed on any of those paths. Earlier in Phase 2, a seat switch reset the
whole seat projection and repopulated the tail from the newly-active seat's own per-seat
`session.eventLog()`; that dropped whatever arrived on other seats' streams while this seat was
inactive. The feed is now a single accumulation across every seat for the life of the connection,
so switching seats no longer loses events — see `consoleStore.appendEvent` below.

**`consoleStore.ts`** (zustand, no middleware) holds only what React must render: panel chrome
(`open`/`toggleOpen`, which now also persists `open` to `connectionConfig`), the connection/seat
projection (`baseUrl`, `connectionState`, `seats`, `activeSeat`, `hotseat`, `lastSeq`,
`currentPlayer`, `notices` capped at 20), the current view (`view`/`viewSeq`) plus a capped event
tail (`eventTail`, capped at 200), and which screen the Overview tab shows (`screen`/`screenArg`).
This shape is **frozen** for Streams C/D — a comment marks the one extension point where Stream D
*could* add menu/editor fields, but Stream D ended up keeping all its state component-local instead
(§11.6), so nothing was added there. Narrow-selector convention throughout:
`useConsoleStore(s => s.connectionState)`, never the whole store.

`appendEvent` is the **only** place `eventTail` grows, and it is now a single, monotonic,
seq-deduped accumulation across every seat's stream for the whole connection, not a per-seat
buffer: an incoming event whose `seq` is `<=` the newest seq already in the tail is dropped (a
safety net for a resync/re-bootstrap re-delivering something the tail already has), otherwise it's
appended and `lastSeq` advances to it. That last part matters beyond the Log tab — `lastSeq`
previously only moved via `syncSeatMeta` (seat/hotseat ops), so it lagged behind your own just-sent
command until something else nudged a seat sync; now every accepted event — including the one
narrating your *own* command — advances it, so §11.6's `DoMenu` sees its `builtAtSeq` go stale and
rebuilds immediately, flipping to "Nothing to do — waiting for …" instead of continuing to show the
options that just got resolved. Two setters split what used to be one: `resetView` clears only
`view`/`viewSeq` (used by every seat-change path — switch, resync, hotseat auto-switch, first
`addSeat`); `resetSeatProjection` additionally clears `eventTail` and is called **only** by
`connect()`, since a new base URL genuinely starts a fresh session and a fresh feed. The old
`setEventTail` (replace-the-whole-tail, used to repopulate a seat's own history on switch) is gone.

`consoleStore` is **fully independent** of `gameStore`/`uiStore`/`MockEngineClient` — no import in
either direction. The console owns its own session and its own store, by design (the phase-2 plan's
explicit "scope guard").

### 11.5 Panel, tabs, and the event feed

**`ConsolePanel.tsx`** is a right-edge vertical **"Console" toggle button** (mirrors `LeftRail`'s
fixed-edge pattern, flipped to the right; `ResourceSummaryPanel`'s `role="button"` +
Enter/Space-keydown pattern for accessibility parity) that opens a **persistent floating top-right
panel**. The panel is bespoke — **not** `common/Modal.tsx` — because `Modal` closes on any outside
`pointerdown` or Escape, and a console must survive the user clicking the map (the entire point of
the Phase-3 seam, §11.9): this panel closes **only** via its own toggle/close button. It reuses
`Modal`'s visual conventions (the `--z-hud-pop` layer, a modal-like frame) but not its auto-close
handlers, and does not itself portal into the shared `.hud-pop-layer` node (optional per the plan;
skipped so it doesn't compete with `Card`'s hover-enlarge popups for one shared DOM node).

**The panel is five top-level tabs** (`activeTab` is local `useState`, deliberately **not** added
to `consoleStore` — which tab is showing is pure chrome-local UI state):

- **Log** (default) — `EventFeed.tsx`. Primary.
- **Actions** — `DoMenu.tsx` (Stream D, §11.6). Primary.
- **Overview** — all of `ui-console`'s visualization screens (status/board/planet/player/hand/
  battle/setup/research/eventcards/legalcmd — ten as of §11.13), **demoted to optional**, grouped
  as one tab: `ScreenTabs` (sub-navigation) + `ScreenView.tsx` (the renderer) + a raw-JSON toggle.
- **Debug** — `DebugPanel.tsx`, a **UI-only, non-state-changing** developer helper (§11.10). Stays
  mounted like Log/Actions.
- **Bugreport** (§11.13) — `BugReportPanel.tsx`, next to Debug. Freetext + Submit, posting to the
  server's own `/api/bug-report`. Stays mounted like Log/Actions/Debug — of every tab here, this is
  the one where losing the user's in-progress text on a tab switch would be worst.

### 11.10 The Debug tab (UI-only unit placement)

`DebugPanel.tsx` adds a strictly client-side debug affordance: **place units on an area** for
visual inspection, with **no server round-trip**. The user picks a race → unit (`UNIT_MODEL_DEFS`
in `scene/map/tokens/unitModels.ts`) → faction color (`FACTION_COLOR_BY_SLUG`) → planet → area
(from `gameStore.planets`), then **Place**; **Clear all** empties it.

The cardinal constraint is that this must **never** become game state. It is therefore backed by a
**separate `src/state/debugStore.ts`** (zustand), NOT `gameStore`: `gameStore` is server-owned and
re-seeded on every live view refresh (`src/live/liveWiring.ts`), so anything placed there would be
wiped — and, worse, could be mistaken for real state. `debugStore` has no `seed()` bulk-replace,
is never imported by any `src/live/**`, command-builder, or projection code (only by `DebugPanel`
and the renderer), and generates ids from a plain incrementing counter (no `Math.random()`, so
placements stay reproducible). Debug units survive live re-seeds precisely because nothing reseeds
this store. Rendering is a non-interactive scene overlay — `scene/map/tokens/DebugUnitTokens.tsx`,
mounted alongside `<UnitGroupTokens>` in `Planet.tsx` — reusing `UnitModel`/`clusterOffsets`/
`areaSnappoints` so a debug unit looks identical to a real one but is never a `UnitGroup`, never
draggable, and never dispatched anywhere.

`ConnectBar.tsx` (base URL / add-seat / seat switch / hotseat / connection indicator / resync /
notices) and a compact status line (`useStatusLine.ts`) are **persistent chrome** shown above the
tab bar regardless of which tab is active. Log and Actions stay **mounted** at all times (CSS
`display:none` toggling via a `--active` class) so an in-progress `DoMenu` drill-down or the event
feed's scroll position survives switching tabs; Overview mounts/unmounts freely on tab switch — it
has no "lose my place" state worth preserving.

**`ScreenView.tsx` / `ScreenTabs`** render each `core` screen builder's `string[]` into a
monospace `<pre>` (horizontal scroll inside its own container so wide board rows don't blow out
the panel), plus a `raw` toggle whose payload is screen-dependent (`rawPayload.ts`'s
`buildRawPayload`, factored out for unit testing without a DOM): every screen dumps
`JSON.stringify(view, null, 2)` EXCEPT `legalcmd`, which dumps the legal commands' wire JSON
(`legal.map(toWireJson)`) — mirroring the terminal's `showLegalCmd --raw`, since `legalcmd`'s data
comes from `liveStore`'s `legal` array, not `view`. No truncation (this project's standing rule):
a mid-game `legal` set can be large, but `raw` is a debug affordance and hiding entries would
defeat its purpose. The default screen is **context-aware**: `screenSelection.ts`'s `defaultScreen(view)` is
a pure function of the view's frame stack — `battle` when the top frame is a `BattleFrame`,
`setup` if a `SetupFrame` is anywhere on the stack (a pure-view proxy for `phase === 'SETUP'`, no
extra status fetch needed), else `board` — applied by `useScreenAutoSelect.ts` on every view
refresh until the user manually picks a tab (`ScreenTabs`' `onManualSelect`), after which
auto-selection stops for the panel's lifetime. `screenBuilders.ts` is the pure "which builder,
which args" dispatch table (`buildBoard`/`buildPlanetDetail`/`buildPlayer`/`buildHand`/
`buildBattle`/`buildSetup`, imported from `sc-console/core`), factored out so it's unit-testable
without React.

**`EventFeed.tsx`** renders `consoleStore.eventTail` through `formatEvent(event, fmtCtx)` where
`fmtCtx = { viewer: session.activeSeat, catalog: session.catalog }` — the same context shape the
terminal's `tui/context.ts` builds, rebuilt here with zero Node code. Redaction is entirely
server-side/formatter-driven already (e.g. "you drew your starting hand" vs. "player2 drew their
starting hand") — no client-side hiding logic. Because `eventTail` (§11.4) is one seq-deduped
accumulation across every seat's stream rather than a per-seat buffer, switching the active seat
re-renders each line's redaction (`fmtCtx.viewer` changes) but never drops or reloads the
underlying events — the Log tab's history is gap-free across seat switches. Auto-scrolls to the
newest line unless the user has scrolled up (a `stickToBottomRef`, 24px threshold). Seq numbers are
dimmed/padded via
**`browserAnsi.ts`** (`padSeq`) — a tiny, optional, presentation-only stand-in for the terminal's
Node-only `tui/ansi.ts` (picocolors), also providing `colorForPlayer` (a deterministic string-hash
→ `playerColor()` mapping, reusing `state/palette.ts` for cross-app color consistency, though
there's no shared roster identity between the two apps in Phase 2).

**`connectionLabel.ts`** maps a `StreamState` to the `●live`/`reconnecting`/`resyncing`/`offline`
indicator, mirroring the terminal's `tui/screens.ts` mapping (a Node-only file, so this is a
from-scratch pure re-derivation, not a shared import).

New `:root` CSS custom properties in `src/index.css`: `--console-panel-w`, `--console-panel-h`
(both as they stood in Phase 2: `min(480px, 34vw)` and `min(70vh, 620px)` — **both have since been
corrected twice**, by iteration 13's M10 fit pass and again by the live-device fix that followed it;
read `src/index.css` for the current expressions and `docs/design/ui-design/07-design-tokens.md` for
the reasoning, and do not treat the two literals in this sentence as current),
`--console-font` (a `ui-monospace` stack), and
`--console-tabbar-h` (`26px`) — following the repo's "central constants over magic numbers"
convention (§ frozen contracts, `ui-design.md`).

### 11.6 Command menu & editors (`DoMenu` / `ConfirmSend` / the editors)

**`DoMenu.tsx`** is a "do ▸ open command menu" affordance and legal-command drill-down — the React
re-expression of the terminal's `doMenu.ts`. On open it fetches `session.legalCommands()` (empty
⇒ a "Nothing to do — waiting for …" line built from `session.status()`), builds the lazy
`buildMenuTree(legal, { catalog, routes })` (`view.state.routes` only — **historical note, now
moot**: an earlier plan to also pass `orderStacks` so a `RevealOrder` leaf's label could name the
order's planet was never needed; engine `bf6039b` [Iteration 5] changed `RevealOrder` to carry the
planet directly, so `ui-console`'s `catalogOfCommands.ts` groups it by `planet` and no client-side
`orderStacks` reconstruction was ever required) — derives a presentation-only **context banner**
from the view's top frame (`SetupFrame`/`PlanningFrame`/`ExecutionFrame`/`BuildFrame`/
`MobilizeFrame`/`BattleFrame`/`RegroupingFrame`/`GameOverFrame`, plus [Iteration 5] `ResearchFrame`
and pending-roster facets on `PlanningFrame`/`RegroupingFrame`, each phrased as "why these commands
are on offer"), and renders the current level as a clickable list. Whenever `consoleStore.lastSeq`
advances past the seq the tree was built at, the menu re-fetches and rebuilds, preserving the
navigation path where the same group labels still exist and otherwise resetting toward the root
with a "some options changed" notice. Since `lastSeq` now advances on **every** received event
(§11.4's `appendEvent`), this fires after another seat's move *and* after your own — submitting a
command and having it accepted rebuilds the menu against the post-command legal set immediately,
correctly flipping to "Nothing to do — waiting for …" rather than continuing to show options that
no longer apply.

Navigation is a **pure reducer**, **`menuNav.ts`**'s `menuReducer` (`open`/`push`/`pop`/`rebuild`
actions over `{ levels, path, builtAtSeq, pathTruncated }`) — component-local state, never added
to `consoleStore`. It calls a `MenuNode`'s lazy `children()` thunk only on an explicit `push` or
while re-walking a preserved path on `rebuild`, never pre-walking the whole tree (legal-command
spaces can be large). A group node pushes a level; a plain leaf goes straight to confirm; a
collapsed-count leaf (`node.collapsedCount !== undefined` — `PlaceStartingForces`/`Retreat`/
`DiscardCombatCards`, which stand in for N combinatorial list-field variants) opens its editor
first as the selection step (`leafOpensEditor`).

**`ConfirmSend.tsx`** shows `labelCommand` + the exact `toWireJson` (via `wireForDisplay`, which
masks a face-down `RevealOrder` preview per the repo-wide "never display a face-down order's type
before its reveal" rule), and offers Send / Edit (only when the command spec declares editable
aspects) / Back. Submission is classified by the pure **`submit.ts`**'s `runSubmit`: accepted →
`sent` (return to the menu — events narrate via `EventFeed`, never re-printed here); rejected +
editable → `reject-editable` (the 3-line rejection sticks above the confirm screen, loop back to
edit/retry); rejected + non-editable → `reject-sticky` (return to menu, rejection shown as a
one-shot sticky notice); a thrown `ApiVersionError` → a blocking `fatal` banner (the one
unrecoverable case — client is out of date); any other thrown transport error → a one-shot `error`
notice. A collapsed-leaf command opens its editor *before* any confirm screen; backing out of that
initial editor backs out of the whole leaf.

Four thin React **editor drivers**, each a component over a pure `core` editor module, sharing an
`EditorProps` shape (`editorTypes.ts`: `{ command, view, catalog, onConfirm, onCancel }`):

- **`PaymentEditor.tsx`** — one row per spendable resource card with −/+ (clamp at 0, no upper
  clamp — the server validates), reset-to-suggested / clear-all, an advisory tally line; over
  `buildPaymentOptions`/`createPaymentState`/`inc`/`dec`/`reset`/`clearAll`/`toWire`. Also shows a
  `workers: N available · M unavailable` header (core's `workerAvailabilityLine`) and, when the
  build command's cost can be derived from the catalog (core's `buildCostOf` — falls back to
  `undefined`, never a false zero, when it can't), passes that `Cost` into `tallyLine` so the "(need
  X mineral / Y gas)" hints render alongside the running tally while spending.
  [sc-boardgame/ui-browser#9] also renders a `costHintLine` discount hint (new pure
  `src/console/paymentEditorHint.ts`'s `discountHintLine`, mirroring `ui-console/src/tui/editors.ts`'s
  `runPaymentEditor` derivation verbatim — no wording reimplemented) whenever the command itself
  claims `useSpecialDiscount`; `undefined`, and nothing rendered, for every ordinary command. This
  is possible only once `rulesEngine`'s `LegalCommandGenerator` actually offers the discounted
  variant — see §11.17.
- **`CardSetEditor.tsx`** — a checkbox list of the viewer's hand for `DiscardCombatCards`,
  preselected from the canonical set; over `cardSetChoices`/`withCards`.
- **`RetreatEditor.tsx`** — a checkbox list of the viewer's units in the open battle's area for
  `Retreat`, preselected from the canonical list, selection keyed by `idKey`; over
  `retreatUnitChoices`/`withRetreatUnits`.
- **`StartingForcesEditor.tsx`** — one row per starting-roster unit with an area-index picker for
  `PlaceStartingForces`, edits accumulated immutably; over `startingForcesRows`/
  `withAreaAssignment`.

**No client-side rulebook** anywhere in this stream: fetch legal commands → menu → pick → POST
verbatim, exactly the "legality lives on the server, always" principle `ui-console` itself is
built on (`ui-console/docs/design/README.md`'s load-bearing decision #1). Menu/editor state is
entirely component-local — `consoleStore` is untouched by Stream D, despite the frozen-shape
comment marking where it *could* have gone.

**Deferred stretch:** the plan's optional "manual compose / raw send" affordance (an advanced/debug
path for building an arbitrary command by hand) was **not built** this phase. A disabled
`[manual compose]` button in `DoMenu.tsx`'s root-level extras marks the spot, with a tooltip
noting it's deferred.

### 11.7 Tests

34 test files / 407 tests pass in `ui-browser` as of Phase 2 (from a 23-file / 309-test baseline
before this work — §9). All 11 new files live under `src/console/`:

| File | Covers |
|---|---|
| `connectionConfig.test.ts` | Load/save/coerce/redact round-trips against a fake `KeyValueStore`; tolerant defaulting on garbage/missing JSON |
| `importBoundary.test.ts` | Scans every non-test `src/console/**` source: no `node:*`/Node-builtin import, no reach into `ui-console/src/**`, no import of the Node-only `tui`, no import of a `core/**/*.test.ts` — the boundary guard for §11.2's seam |
| `consoleStore.test.ts` | The zustand slice's setters/caps (`EVENT_TAIL_CAP`/`NOTICE_CAP`), `appendEvent`'s seq-dedup + `lastSeq` advance, `resetView` vs. `resetSeatProjection`, `syncSeatMeta` |
| `sessionWiring.test.ts` | `wireSession`'s callback→store wiring against a real `GameSession` + a fake `ServerClientLike`/`streamFactory` — no network, no React; the hotseat-auto-switch path resets only the view, not the feed |
| `sessionActions.test.ts` | `addSeat`/`switchSeat`/`setHotseat`/`resync`'s success paths, error→notice mapping per typed transport error, the view-only reset policy (feed untouched), and `restoreConnection`'s seat re-add / stale-token pruning / active-seat / hotseat replay |
| `menuNav.test.ts` | `menuReducer`'s `open`/`push`/`pop`/`rebuild`, path-preservation and truncation-detection on `rebuild` |
| `submit.test.ts` | `runSubmit`'s five outcome branches against a fake `{ submit }` session |
| `screenSelection.test.ts` | `defaultScreen`'s battle/setup/board frame-stack logic against minimal fake views |
| `connectionLabel.test.ts` | The `StreamState → ConnectionLabel` mapping |
| `browserAnsi.test.ts` | `padSeq` formatting; `colorForPlayer`'s determinism (same name ⇒ same color) and `undefined` for no player |
| `screenBuilders.test.ts` | `buildScreenLines`' dispatch table for every `ScreenKey` |

The cross-repo wire-contract drift alarm (`ui-console`'s ch. 8 / `wireManifest.test.ts`) stays in
`ui-console`; `ui-browser` adds no second mirror, per §11.2.

### 11.8 Deviation from the plan: tabbed, not stacked

The plan's doc 03 (panel-shell-and-screens) specified a single **stacked** panel: `ConnectBar` at
top, a `ScreenTabs` screen selector below it, the selected screen's body, then a live `EventFeed`
underneath, then a "do ▸ open command menu" slot at the bottom — everything visible at once in one
scrolling column (see the doc's own ASCII layout diagram). Implementing that literally would have
buried the two things a player actually needs moment-to-moment — the live narration and the
ability to act — under the seven-screen visualization stack the terminal exposes, and would have
made an in-progress command-menu drill-down (potentially several levels deep, per §11.6) compete
for the same vertical space as a growing event feed.

Per user direction during the build, the panel was revised into the **three-tab IA** described in
§11.5: **Log** and **Actions** promoted to top-level, primary tabs; the seven visualization
screens **demoted** to a single **Overview** tab. `ConnectBar` and the status line stay as
persistent chrome above the tabs (unchanged from the plan's intent — just no longer stacked above
a single unified content column). This means the shipped console is deliberately **not a 1:1 clone**
of `ui-console`'s screen list as top-level chrome — it's organized around what the plan's own doc
03 called "what a player actually needs," re-prioritized after seeing the stacked layout's
trade-offs. The code wins; `ConsolePanel.tsx`'s header comment documents the revision in place.

### 11.9 Phase-3 landed

The seam this section used to describe as "documented, not pre-wired" is now built. `ConsoleProvider`
is hoisted to the App root (above `EngineProvider`), so the map/HUD side shares the **same**
`GameSession` this panel owns; a `SessionEngineClient` (`src/live/SessionEngineClient.ts`) projects
that session's wire view/catalog into the exact `gameStore`-shaped data the render tree already
consumes, and a pure gesture→command bridge (`src/live/commandBridge.ts`) lets map gestures submit
the same wire commands this panel's `DoMenu` produces — including handing payment-bearing commands
(e.g. `BuildUnit`) straight into this panel's own `ConfirmSend`/editor flow via a small
`consoleStore.pendingConfirm` mailbox. `connectionConfig.ts`'s `baseUrl` `TODO(phase-prod)` **was**
the only marker left from this section — production identity/token issuance was, at Iteration 5's
landing, still an open upstream dependency, unrelated to the map/console unification. **Resolved by
the `/join` handoff, §11.14**: the marker and the TODO are gone from the source. See
[`12-live-map.md`](./12-live-map.md) for the full as-built detail.

### 11.11 Engine M9 / M10.1 catch-up (via `core`, mostly free)

When the rules engine grew from the M8 wire contract to M9 (combat cards/keywords: 8 new commands,
13 events, 14 rejections, and a reshaped `BattleFrame`) and then M10.1 (building progression /
tech-required units: `BuildUnit`'s new `destroys` field + 2 rejections), the console panel absorbed
almost all of it **for free** — the payoff of §11.2's "no second wire mirror" seam. Because the
panel renders `core`'s `buildBattle` `string[]` verbatim (§11.5), drives the menu off
`buildMenuTree`/`COMMAND_SPECS` (§11.6), and formats via `formatEvent`/`formatRejection`, rebuilding
`sc-console/core` was enough for the new commands to appear as menu leaves, the reshaped battle to
render, and the new events/rejections to narrate. `UseStartOfBattleAbility` reuses the existing
`payment` editable aspect (`ConfirmSend`'s `editorFor` switch, §11.6) so it needed no new editor,
and M10.1's `destroys` is a server-pre-filled, non-editable field carried verbatim — neither needed
a new `EditableAspect`, so the four-editor dispatch is unchanged.

The one real fix M9 required was a stale test fixture: `screenSelection.test.ts`'s `BattleFrame`
sample used the removed `pendingResolution`/`pendingRetreat` fields (now the consolidated
`pending: PendingBattleDecision`), a compile break `npm run build` surfaced. The one deliberate
polish was upgrading `DoMenu`'s battle context-banner to surface the new step / pending sub-state,
extracted into a pure `contextBanner.ts` module (following the `screenBuilders.ts`/`menuNav.ts`
convention) for testability and to keep `DoMenu.tsx` a components-only file for the lint rule. New
tests cover the banner's M9 branches, `buildBattle` on the reshaped frame, the 8 M9 commands
building menu leaves, and `destroys` riding through `matchBuildUnitDrop` and the payment-edit path
untouched. The suite grew accordingly (Phase-3's ~789 → 1214).

### 11.12 Iteration 5: the M10/M11 catch-up (event-card resolution editor, two new screens)

Streams 1–4 (all in the sibling `sc-console/core`) caught the isomorphic core up to engine M10
(Research/modules/buildings/special orders) and M11 (Event-card effects: 37 designs, 13
`EventCardResolution` wire variants). Almost all of that reaches this panel **for free** — new
commands appear as menu leaves, new events/rejections narrate, because the panel renders `core`'s
`buildMenuTree`/`formatEvent`/`formatRejection` verbatim (§11.6/§11.5 above). This stream (doc 05)
is the React surface that had no `core` equivalent:

- **The fifth editor — `ResolutionEditor.tsx`.** `PlayEventCard` gained a new editable aspect,
  `eventCardResolution`, registered in `ConfirmSend.tsx`'s `editorFor` switch alongside the
  original four. A `PlayEventCard` can name more than one card (Versatile Strategy raises the
  per-turn execution limit), so the editor is a small wizard — one step per card in `cmd.cards`
  that actually needs a resolution (`resolutionSteps.ts`'s `buildResolutionSteps`, mirroring
  `ui-console/src/tui/editors.ts`'s `runResolutionEditor` loop, skips any card whose effect needs
  none). Two designs (Invasion Preparation, Emergency Rerouting) print an OR between two
  differently-shaped branches, so a step can offer more than one `ResolutionModel`; the user picks
  the branch first. Every one of the 12 `ResolutionModel` kinds gets its own small sub-form, all
  seed-then-deviate (a "— enter manually —" fallback beside every `<select>`, exactly
  `PaymentEditor`'s existing "the user may submit something the server never offered" contract —
  §11.6's "no client-side rulebook" holds here too: the component renders what `core`'s
  `resolutionModelsFor` says, decides nothing). The cap notice (`core`'s `capNoticeLine`, "showing
  200 of 3,412 offered placements — any legal value may be entered directly") renders verbatim
  wherever an `OptionList` appears — never re-derived, never silently dropped. The two purchase
  kinds (`purchaseBuildingOrModule`, `purchaseTechnology`) nest a payment; rather than wrap the
  existing `PaymentEditor.tsx` component (which is keyed to a full top-level `Command` — it reads
  `cmd.player` and hands `cmd as BuildCommand` to `buildCostOf`, which for those two cases also
  expects `order`/`useSpecialDiscount` fields an embedded resolution doesn't carry), a small
  `InlinePaymentStep` drives the exact same PURE core functions `PaymentEditor.tsx` wraps
  (`buildPaymentOptions`/`createPaymentState`/`inc`/`dec`/`reset`/`clearAll`/`toWire`/`tallyLine`)
  as a second step within the sub-form — no payment LOGIC is duplicated, only the (short)
  rendering, and the file's header comment records the reasoning.

  **The one plumbing decision (doc 05 §4.1), adapted.** `resolutionModelsFor` needs the offered
  candidates for the card being resolved — `core`'s `candidateResolutionsFor(commands, cards,
  card)` does that filtering, given the full `legal-commands` list. Doc 05's literal
  recommendation was to carry that list on `sc-console`'s `MenuNode` (a `collapsedCommands` field
  alongside the existing `collapsedCount`) and thread it through `menuNav`. This stream's
  `ui-console` checkout is a **read-only reference** (its Iteration-5 work is already landed and
  owned elsewhere), so that extension wasn't available to make. Instead, `DoMenu.tsx` keeps the raw
  `legal` array it already fetched to build the menu tree in local state (`legalCommands`) and
  threads it straight through `ConfirmSend` into `EditorProps.candidates?: Command[]` — the same
  "no second `legalCommands()` fetch, no race with `consoleStore.lastSeq`" property doc 05 asks
  for, without touching the sibling repo. `editorTypes.ts`'s header comment records this as a
  deliberate deviation from the doc's exact wording, not a shortcut around its intent.

- **Two new Overview screens — `research` / `eventcards`.** Doc 04 chose Option A (separate
  screens, not folded into `player`); `ScreenKey` (`consoleStore.ts`) and `ScreenTabs`
  (`ScreenView.tsx`) both grew to match, dispatching to `core`'s new `buildResearch`/
  `buildEventCards`. Nine tabs now — the strip already wraps onto a second row
  (`.console-tabs{flex-wrap:wrap}`, pre-existing CSS), so no layout change was needed.
  `screenSelection.ts`'s `defaultScreen` gained two more top-frame branches, same shape as the
  existing `battle`/`setup` cases: a `ResearchFrame` on top selects `research` (it's the CURRENT
  frame exactly while a Research order is open, same proxy reasoning as `battle`); a
  `RegroupingFrame` on top selects `eventcards` at step `PLAY_EVENT_CARDS` or while
  `pendingStrategyChoices` is non-empty (every other Regrouping step — discard, resource
  loss/gain, worker retrieval, conquest points, victory checks — has nothing screen-worthy here
  and falls through to `board`).

- **The context banner.** `contextBanner.ts` gained a `ResearchFrame` case (`"Research order on
  <planet> — step <step>"`), and both `PlanningFrame` and `RegroupingFrame` now name a pending
  roster when one exists — M11.6's Preemptive/Unexpected Action choices on `PlanningFrame`,
  M11.2/M11.6's Strategy-card choice and hand-limit-discard rosters on `RegroupingFrame` — the
  same "who's this waiting on" pattern `battleBanner`'s `pending`/`awaiting` already used.
  `battleBanner` itself gained two more independent facets — M11.1's `mustPlayCardsFirstFaceUp`
  (an Event card constraining a side to reveal combat cards face-up) and M11.2's
  `pendingAdaptiveDraw` (Adaptive Strategy's two-candidate draw) — appended after whichever
  step/pending banner it already computed, so every pre-iteration-5 fixture (both fields `null`)
  renders byte-identical to before.

- **`CardSetEditor.tsx`'s one branch.** `UseSpecializedStrategy` reuses the `cardSet` aspect with a
  different source list — the player's own discard pile + own combat-card draw pile, never the
  hand (doc 03 §2.2). The component switches on `command['@type']` to call `core`'s
  `recoverableCardChoices` instead of `cardSetChoices`; both return the same `CardChoice[]` shape
  with the row's source already baked into `.label` ("· discard" / "· draw pile"), so nothing else
  in the component changed.

- **A `menuNav.ts`/`buildMenuTree` shape change, absorbed.** Iteration 5's `sc-console/core`
  (Stream 3) changed `buildMenuTree`'s top-level grouping: a command type with exactly one legal
  candidate now hoists straight to a top-level LEAF instead of a one-child GROUP (`decline event
  cards (1)` → enter → `decline event cards` was two keystrokes for no information, and it's what
  keeps `DeclineEventCards` maximally visible per doc 03 §5.3 — it's refused with
  `EndDrawsNearCardMustBePlayedFirst` exactly when a user needs to see why it's missing, and a leaf
  is the most visible form of that). `leafOpensEditor`/`menuReducer` needed no code change (they
  already treat every top-level node uniformly), but `menuNav.test.ts`'s M9 combat-ability fixture
  — 8 command types, one candidate each — asserted the OLD "always a group" shape and started
  failing; its assertion was updated to the new, intended one (pinned by a comment explaining why).

Tests: `resolutionSteps.test.ts` (new — step-building/skip-'none' logic, the cap notice
present/absent, and a redaction test pinning that a `DrawnUnread` event card is never named by
`labelEventCardForViewer`, the exact call `ResolutionEditor.tsx` makes for its step header);
`screenBuilders.test.ts`/`screenSelection.test.ts`/`contextBanner.test.ts` extended with the cases
above. `ResolutionEditor.tsx` itself has no dedicated DOM test file — per this repo's stated
preference (a pure module + colocated test over a DOM test, and no other editor driver has one
either), its logic lives in `resolutionSteps.ts` and the component is thin enough that rendering
the right sub-form per `ResolutionModel.kind` is a direct, one-line dispatch off already-tested
data.

**Screenshot verification.** A real server driven to Regrouping Step 8 with an Event card in hand
was not reachable from this sandbox (no `server`/`rulesEngine` instance available to run against —
see the iteration plan's own §7 acknowledging this is likely). What WAS verified with a real
headless-Chromium pass against `npx vite` (bypassing `predev`, which would have rebuilt the
read-only `ui-console` sibling): the app loads with no console errors; the console panel opens; the
Overview tab's `ScreenTabs` strip shows all 9 tabs, wraps onto two rows, and the new `research`/
`eventcards` tabs are clickable and become active (rendering "no view yet — add a seat to connect",
correctly, since nothing is connected); the Actions tab renders its disabled "do ▸ open command
menu" button with no seat. Separately, `ResolutionEditor` itself was mounted directly (a
throwaway, uncommitted harness — fixture `PlayerView`/`CatalogIndex`/candidate data, no real
server) to confirm its `gainUnits` sub-form paints correctly and, with 250 fabricated candidates,
that the cap notice renders exactly as `core` computes it
("showing 200 of 250 offered routes — any legal value may be entered directly", `chooseRoute`
kind). That is a component-level render check, not an end-to-end server-driven one. **Correction:**
the throwaway harness's *code* was not committed, but two screenshots of it running were —
`docs/agents/tasks/iteration5/screenshots/06-resolution-editor-gainUnits.png` and
`07-resolution-editor-cap-notice.png`, each self-labeled in the rendered UI itself
("[preview-only harness — ResolutionEditor mounted with fabricated data, no real server]") so a
reader can't mistake them for a real-server capture. Iteration 5's later, separate live-verification
pass (`docs/agents/tasks/iteration5/live-verification.md`) did drive a real server to Regrouping
Step 8 and submit a real `PlayEventCard` with a `GainUnitsChoice` resolution — but over raw HTTP
from a Node driver script, not through this panel's `ResolutionEditor` component. **So the
component itself remains unverified end-to-end against a real server-driven Regrouping Step 8** —
that gap is still open, not closed by the later live-verification pass.

### 11.13 `legalcmd` Overview screen + the Bugreport tab

Two independent additions, built against fixed contracts from two concurrently-edited sibling
repos (`ui-console`'s `sc-console/core` and the game `server`), landed on `feat/console-tabs`.

**`legalcmd` — a tenth Overview screen.** Shows the currently legal commands for whatever
situation the game is in, following the exact `research`/`eventcards` pattern (§11.12): `ScreenKey`
(`consoleStore.ts`) gained `'legalcmd'`, `screenList.ts`'s `SCREENS` (see below) gained the tab, and
`screenBuilders.ts` dispatches it to `core`'s `buildLegalCommands(legal, view, catalog)`. The one
real difference from every other screen: `buildLegalCommands`'s input isn't reachable from `view`
alone — the legal-command set lives in `useLiveStore` (`src/live/liveStore.ts`, the map-bridge's own
coalesced legal-command cache, §11.9), not `consoleStore`. `buildScreenLines` therefore grew one
more (optional, defaulted to `null`) argument, `legal: Command[] | null`, and `ScreenView.tsx` reads
`useLiveStore(s => s.legal)` and threads it straight through alongside `view`/`catalog`/`screenArg`/
`activeSeat` — nothing new was added to `consoleStore` (its shape stays frozen, §11.4) or to
`liveStore` (its shape was already frozen for Stream C, §11.9's doc, and `legal` was already there).
No eager client-side flattening: the raw array crosses into `core`'s builder untouched, which
already groups by `@type` and caps per group (`buildLegalCommands`'s own header comment — reusing
`resolutionEditor.ts`'s `RESOLUTION_LIST_CAP`/`capNoticeLine` convention, §11.6) — this screen
renders exactly what the builder returns, never re-deriving or judging legality itself (the
standing "no client-side rulebook" rule, §11.6).

`screenList.ts` is a new, tiny pure module: the `SCREENS: ScreenKey[]` tab-order array used to live
as a private `const` inside `ScreenView.tsx`, but a `.tsx` file exporting both a plain constant and
components (`ScreenTabs`, `ScreenView`) trips oxlint's `react(only-export-components)` fast-refresh
rule — pulled out to sidestep that outright, and as a side effect makes "legalcmd is in the tab
strip" directly unit-testable (`screenTabs.test.ts`) without a DOM, matching this repo's all-pure-
logic test convention (no jsdom/`@testing-library` dependency is in `package.json` — every existing
`.test.ts` in `src/console/` tests a plain function, never a rendered component; `bugReport.ts`
below follows the same discipline).

**The Bugreport tab.** `BugReportPanel.tsx`, next to Debug (§11.5). A textarea (capped client-side
at `BUG_REPORT_TEXT_MAX` — 4000 characters, stated next to the control; the server also caps,
independently) + a Submit button, disabled while the text is empty, a submit is in flight, or the
server has said the feature isn't configured. The server owns the actual GitHub call and holds the
Personal Access Token needed to make it (`GET /api/bug-report/config` → `{"enabled": bool}`,
`POST /api/bug-report` → `201 {"url","number"}` / `400` / `503 "bug reporting is not configured"` /
`502`) — the browser side is deliberately thin and never token-shaped: `bugReport.ts` builds and
sends `{text, client: {userAgent, appVersion?, seat, screen}, eventLog: string[]}` and nothing else,
no `Authorization` header, no `token`/`secret`/`apiKey`/`bearer` field anywhere in the request.
`bugReportSecurity.test.ts` pins this at the SOURCE level (both `bugReport.ts` and
`BugReportPanel.tsx` are scanned for any credential-shaped identifier outside a comment, and for a
stray `localStorage`/`sessionStorage` read) in addition to `bugReport.test.ts`'s request-level
assertion (no `Authorization` header, no matching substring in the sent JSON) — the same
belt-and-suspenders the task's "no token ever leaves the client" requirement asked for.

`eventLog` is the console feed's own already-redacted lines — `buildEventLogLines(eventTail,
fmtCtx)` renders `consoleStore.eventTail` through the exact `padSeq` + `formatEvent(event, fmtCtx)`
pipeline `EventFeed.tsx` uses (§11.5), so a report always carries what the reporter actually SAW,
never a re-derived or unredacted version of it. `client.screen` is computed by `ConsolePanel.tsx`
(the only place that knows both the active top-level tab and, when it's Overview, which Overview
sub-screen — e.g. `"overview:battle"` vs. plain `"debug"`) and passed down as a prop, alongside
`active` (whether the Bugreport tab is the one currently showing). `client.appVersion` is left
optional and unset: `ui-browser` has no build-time version stamp wired up anywhere yet, and this
task didn't add one rather than fabricate a value for an "if available" field.

Every HTTP call (`fetchBugReportConfig`/`submitBugReport` in `bugReport.ts`) takes an injectable
`fetchImpl` defaulting to the ambient `fetch`, mirroring `ui-console/src/core/transport/http.ts`'s
own `ServerClient` testing convention (a recording fake `fetch`, no real network) — deliberately
**not** layered onto `sc-console`'s `ServerClient`, since the bug-report endpoints have no
`sc-console/core` wire type at all (server-only, `ui-browser`↔server concern, out of the cross-repo
wire contract). Two pure, directly-tested pieces carry the tab's must-not-regress behavior:

- `fetchBugReportConfig` fails **closed**: a network error, a non-2xx, or an unparseable body all
  become `{status: 'unknown', error}` — NOT the same as the server's genuine `{enabled: false}`
  (`{status: 'disabled'}`). The panel blocks submit for both, but only shows the "not configured on
  this server" message for the latter; `'unknown'` gets its own "couldn't confirm — you can still
  try to submit" message plus the actual check error, and does **not** block submit (the real POST
  will report the true state either way, and a submit failure never discards the typed text — see
  next). Re-run every time the tab becomes active (`active` prop flips true), not just once on
  mount, since the pane stays permanently mounted (so an in-progress report survives switching
  tabs) and the task explicitly asks the config check to happen "when the tab opens."
- `applySubmitResult(text, result)` is the pure state transition pinned by
  `bugReport.test.ts`: on success it clears the text and carries the created issue's `url`/`number`
  forward; on **any** failure it returns `text` completely unchanged. `BugReportPanel.tsx` calls
  this once per submit and nothing else decides what happens to the typed text — "never lose the
  user's report to a failed submit" (the task's stated worst failure mode) is therefore a property
  of one pure function, not scattered across the component.

On success the panel renders the created issue's URL as a clickable link (`target="_blank"`) plus
its number; on failure it renders the server's `error` message plainly (styled as an error, except
a `503`'s `unconfigured` case, styled as a neutral notice instead — same message either way, since
the server's own 503 body text already reads exactly "bug reporting is not configured").

**Tests** (all pure-logic, per this repo's convention — no rendered `BugReportPanel`/`ScreenTabs`):
`screenBuilders.test.ts` (5 new cases — `legalcmd` dispatch, the catalog-not-loaded-yet degrade, the
empty-set message, the default-`legal`-argument case), `screenTabs.test.ts` (new — `legalcmd`
membership, no duplicates, `status` stays first), `bugReport.test.ts` (new, 20 cases — body shape,
`buildEventLogLines`' seq-padding, both endpoints' full response-code matrix including the network-
failure and malformed-body paths, and `applySubmitResult`'s success/failure/unconfigured cases), and
`bugReportSecurity.test.ts` (new, 4 cases — source-level credential-identifier scan of both
bug-report files, no `localStorage`/`sessionStorage` read, and a header-allowlist assertion that
the POST sends `Content-Type` and nothing else). `importBoundary.test.ts` and `tsc -b` both stay
green with the new files in place — none of them reach outside the `sc-console/core` boundary.

`buildLegalCommands` landed in the sibling `sc-console/core` (`ui-console`'s `src/core/format/
legalcmd.ts`) while this task was in progress — a genuine import from the moment it appeared (this
checkout's `node_modules/sc-console` is a `file:` symlink to the live sibling checkout, so no
reinstall was needed), not a local stand-in that had to be reconciled afterward.

### 11.14 The `/join` connection handoff (`src/join/`)

Interim feature (branch `feat/join-handoff`), landed alongside the deploy-side cross-origin change
§11.3's correction describes. Before this, a player joining a real game had to manually paste a
base URL and a seat token into `ConnectBar`. Now, pressing Play in the manager lands a player in
the game **already connected, holding their seat**, with nothing typed or pasted:

```
https://<ui-browser origin>/join#b=<base64url(baseUrl)>&t=<seatToken>&p=<playerId>
```

sent with an **empty query string**, which must stay empty — a fragment is never sent to a server,
so the seat token appears in no access log, no `Referer`, and no OpenShift Route log. That property
is the entire reason the handoff is a fragment and not a query parameter or a path segment.

`src/join/` is a small, self-contained subsystem, independent of `src/console/` and `src/live/`
except for the one place it writes into (`connectionConfig.ts`'s persisted shape):

- **`joinHandoff.ts`** — pure, DOM-free: `parseJoinFragment` validates the three fields (a
  base64url-decoded, `http(s)`-only `baseUrl`; a token matching the base64url alphabet with
  generous, deliberately un-tight length bounds — pinning an exact size would couple this repo to
  the manager's current key size; a `playerN`-shaped player id) and returns a typed rejection
  (`'absent'` — no fragment at all, e.g. a reload after the fragment was already stripped —  vs.
  `'malformed'` — present but unusable) rather than throwing. `mergeJoinHandoff(conn, handoff)`
  merges a validated handoff into the persisted `ConsoleConnection`: **seats belong to a
  `baseUrl`** — joining a *different* game drops the previous game's seats and admin token (bearer
  credentials for a server this connection no longer points at), while rejoining the *same* game
  keeps the other seats (the hotseat case, one browser legitimately holding several of a game's
  seats). Replaying an already-consumed fragment is therefore idempotent, since the manager's own
  `/seat` endpoint hands back the SAME token for a seat a player already holds — "one-time"
  describes the URL's exposure, not the credential's life. `parseJoinFragment` is also reused
  outside this subsystem: §11.16 below wires it into `ConnectBar`'s seat-token box, so a pasted
  join link is validated by the same rule as a page-load fragment.
- **`consumeJoin.ts`** — the one-shot effect: parses `location.hash`, merges + persists via
  `connectionConfig.ts`, and **strips the fragment in a `finally`** — the single most important
  line in the module, since a parse failure, a full `localStorage`, or any other thrown error must
  never leave a bearer token sitting in the address bar, the back-stack, or a pasted-into-a-bug-
  report URL. Uses `history.replaceState`, never a navigation (a navigation would push a *second*
  history entry and leave the token-bearing one — fragment intact — one Back press away). A
  different `baseUrl` also clears the persisted event tail (§11.15's `clearEventTail`) so a
  previous game's narration doesn't linger in storage until some later `connect()` happens to drop
  it. Nothing here logs the token; the one sanctioned log line goes through `redactConnection`.
- **`bootstrap.ts`** — binds `consumeJoin` to the real browser globals and runs it exactly once, at
  **module-evaluation time**, before `./App` is even imported. This ordering is load-bearing, not
  cosmetic: `ConsoleProvider` reads the persisted connection during its first RENDER to build the
  one `GameSession`, and `consoleStore` reads it at MODULE scope to rehydrate the event tail — a
  later write (e.g. from a `useEffect`) would already be too late for both. `entryOrder.test.ts`
  asserts the import ordering in `main.tsx` directly, so a tidied-up import block fails a test
  instead of silently regressing the handoff. Deliberately **no router**: the app has no routes at
  all, and adding one for this single path would both be dishonest about what this app is and mount
  too late to satisfy the ordering above — a `location.pathname` check in the entry point is the
  honest expression of "there is exactly one non-root URL in this application."
- **`JoinFailed.tsx`** — rendered instead of the normal app when `consumeJoin` returns `{kind:
  'failed'}` (an absent or malformed fragment): a plain-language explanation ("this link carries
  your seat once and only once... go back to the game browser and press Play") rather than an
  empty console with no clue why.

**Also changed, as part of the same fix:** `sessionActions.ts`'s `restoreConnection` no longer
deletes a persisted seat just because the server was UNREACHABLE — only when it actually refused
the token (a new `SeatOutcome` distinguishes the two). Before, a game pod still rolling out, or a
momentarily wrong CORS allow-list, erased the credential a player had just been handed by a join
link, and the only visible symptom was an empty console.

Tests: `joinHandoff.test.ts`, `consumeJoin.test.ts` (186 lines — parse/merge/persist/strip, the
different-game-drops-seats vs. same-game-keeps-seats distinction, the `finally`-strips-even-on-
failure guarantee), `entryOrder.test.ts` (the import-order guard). All pure/DOM-free per this
repo's convention.

### 11.15 Interim fix: the persisted event feed keyed on the GAME, not the base URL

Two defects reported from real play, one root cause: "the console log does not [any] longer get
any events," and, separately, "it is also not cleared when a new game is started." `consoleStore.
eventTail` is write-through persisted to `localStorage` and rehydrated at store-creation time so a
page reload restores the Log tab (§11.4). That persisted blob was guarded by `baseUrl` alone —
which answers "is this the same SERVER," not "is this the same GAME." One server serves many games
over its life at one base URL: every bootstrap and every process restart mints a new `gameId` whose
event journal starts again at `seq 1`. So a second game's first page load rehydrated the FIRST
game's tail, and `appendEvent`'s monotonic seq guard (§11.4 — correct and unchanged in itself, since
it's what makes one tail safe to accumulate across every seat's stream) then compared every
incoming `seq 1, 2, 3…` against the previous game's stale `lastSeq` and dropped all of them — the
feed was wedged shut for the whole life of the new game.

The fix gives the persisted feed the game identity it was missing, and settles it before the seq
guard can ever run against stale state:

- **`feedGameIdentity.ts`** (new) — the pure rule, `reconcileFeedGame` → `keep` | `adopt` | `clear`.
  No store, no session, no network. The identity tracked is the GAME, never the seat: a seat
  switch/hotseat-auto-switch/resync leaves `gameId` alone and resolves to `keep`, preserving the
  documented cross-seat accumulation (§11.4) — only an actually different `gameId` clears anything.
- `PersistedEventTail` (`connectionConfig.ts`) carries an optional `gameId`; `consoleStore` gained a
  matching `gameId` field and a `syncGameId` action that, on a genuinely different game, wipes the
  tail, `lastSeq`, the persisted blob, and the state derived from them that would otherwise mislead
  (`view`/`viewSeq`, `pendingConfirm`).
- `sessionWiring.ts`'s new `syncGameIdentity(session)` reads the server's public `GET /api/meta` and
  applies the reconciliation. `ConsoleProvider` **awaits** it before `restoreConnection` re-adds any
  persisted seat token, and `sessionActions.addSeat` awaits it before the very first seat — adding a
  seat is what bootstraps the event stream, so there is no window in which a new game's sequence
  numbers get judged against an old game's `lastSeq`.

Tests: `feedGameIdentity.test.ts` (the rule in isolation), `consoleStore.test.ts` (the store effect,
including `seq 1` passing the guard cleanly right after a clear), and `eventFeedGameChange.test.ts`
(the real end-to-end flow: a fake `localStorage` seeded as a previous game left it, a re-imported
store, a real `GameSession` over a fake client/stream factory, and the genuine `addSeat`/
`wireSession` wiring) — seven cases that fail before this change and pass after. Live-verified with
a headless-Chromium driver against a real server, with a matched pre-fix control run reproducing
both symptoms: `docs/agents/tasks/iteration5/10-event-feed-defects.md`.

### 11.16 Seat joining — `ConnectBar`'s seat-token box accepts a manager join link

Enables the flow: prepare a second seat in the sibling `manager` without joining it, then add it in
the **already-open** browser window by pasting its key — no navigating away, no losing seat 1.

**Diagnosis first.** The second-seat machinery in `sessionActions.ts` (§11.4) was already correct:
`addSeat`'s non-first-seat branch skips `resetViewForSeatChange`/`refreshViewFresh` (a second seat
must not disturb the view/feed the first seat is already showing) but still calls
`syncSeatMeta` unconditionally, and both `SeatOutcome` failure branches (`'rejected'`/
`'unreachable'`) already push a notice `ConnectBar` renders — none of that changed, and a
verification-only commit (`627c200`) added a regression test pinning the `'unreachable'` case's
notice specifically, alongside the pre-existing `'rejected'` one. **The real defect** was narrower:
`ConnectBar.tsx`'s seat-token `<input>` accepted only a bare bearer token, while the sibling
`manager`'s `buildPlayUrl` (`manager/server/lib/handoff.ts`) — the only artifact it can hand a
player, including its new owner-only "reveal join link" (see below) — only ever produces a full
`https://<host>/join#b=<base64url(baseUrl)>&t=<seatToken>&p=<playerId>` URL. Pasting that URL into
the token box sent the WHOLE thing as the bearer credential; the server 401'd; the user saw a
misleading `auth error: token rejected` and no seat was added.

**The fix, two new/extended pure modules plus the wiring:**

- **`src/console/seatInputParse.ts`** (new) — `parseSeatInput(raw)` classifies a raw paste into
  `'empty' | 'token' | 'link' | 'invalidLink'`. A bare token is the box's original contract,
  unchanged; a full link or a bare fragment (copied without the `https://<host>/join` prefix) is
  detected by a fragment-shape heuristic (`&`-joined `key=value` pairs, or anything containing a
  `#`, since a real token's base64url alphabet never contains either) and handed to
  **`src/join/joinHandoff.ts`'s existing `parseJoinFragment`** — the SAME token regex and the same
  absolute-http(s)-only `baseUrl` guard against `javascript:`/`data:` schemes the `/join`
  page-load path already enforces, reused rather than re-validated a second time. A
  fragment-shaped paste that fails validation (a mangled or truncated link, or one carrying a
  rejected `baseUrl` scheme) classifies as `'invalidLink'`, reported distinctly from a plain
  rejected token so the user learns "this link is unreadable," not "wrong token."
- **`src/console/connectSubmit.ts`** gained `planSeatLinkSubmit(committedBaseUrl, handoff)` —
  the link-paste counterpart of the pre-existing `planSeatSubmit` (which re-commits the URL FIELD's
  current value before an "add seat" click, when it differs from the committed `baseUrl`). A link
  carries its own `baseUrl`, so `planSeatLinkSubmit` compares it against the CURRENTLY committed
  one instead, with **trailing-slash normalization on both sides**: a `baseUrl` committed by typing
  into the URL field is never normalized, but a link's `baseUrl` already ran through
  `joinHandoff.ts`'s `normalizeBaseUrl` (trailing slash stripped) — comparing the two raw strings
  would treat `http://host` and `http://host/` as different servers and trigger a needless
  `connect()`, which for the EXACT scenario this feature exists for (pasting a second seat's link
  into a window that already holds the first) would silently wipe that first seat. Absent
  `connectTo` means "same game" — the common case.
- **`ConnectBar.tsx`** wires both: `submitToken()` now classifies the paste first; `'invalidLink'`
  pushes a specific notice and clears the box; `'link'` re-commits the base URL (if
  `planSeatLinkSubmit` says so), updates the URL field to match so it isn't left stale, and calls
  `addSeat` with the link's token; the plain `'token'` path is unchanged. The box's placeholder/
  title now say "seat token or join link." **The input clears after every attempt — success or
  failure** — so a pasted credential (bare or embedded in a link) never lingers in the DOM.

**Verified live** against a real Java server + Vite dev server + headless Chromium: pasting a
second seat's manager-revealed join link into a window already holding seat 1 adds the seat, leaves
seat 1 active, and the seat switcher immediately offers both; the original failure (seat never
added, misleading "auth error" notice) was reproduced against the pre-fix code on the same server/
browser for comparison. **NOT verified live**: the manager's own reveal UI itself — the link used
for live testing was hand-built to `buildPlayUrl`'s documented format, not copied from a running
manager reveal screen — and the cross-server reconnect path (a link pointing at a genuinely
different server), which is unit-tested only (`connectSubmit.test.ts`'s "reconnects when the link
really does point at a DIFFERENT server" case).

**Sibling `manager` context** (two PRs, both **since merged** — PR #7, and PR #9, the recreated
successor of the closed stacked PR #8): the Join button now opens the client in a new tab (`window.open(url, '_blank',
'noopener,noreferrer')`, replacing a same-tab `location.replace`) rather than navigating the
manager's own tab away, so preparing a second seat doesn't lose the manager page; and a seat picker
was added alongside an owner-only "Reveal join link" action for an unclaimed seat — **the seat
stays unclaimed when revealed** (the server-side `revealSeat` never touches `claimed_by_hash`, only
audits the reveal), which is what makes it "prepared, not joined." (One nuance: "Take seat" itself —
claiming a still-open seat — is open to any unseated player, not owner-gated; only the *reveal*
action is owner-only.) The manager also emits a copyable `sc-console --base <url> --token <token>`
command for the terminal client (`sc-console`, a different sibling app, out of scope for this repo).

**Tests**: `src/console/seatInputParse.test.ts` (new) — the four-way classification, including a
bare fragment without its URL prefix, a `#`-containing string that isn't valid fragment-shape
(never silently sent as a literal token because of the `#`), and every `parseJoinFragment` failure
mode surfacing as `'invalidLink'` with its own detail string. `src/console/connectSubmit.test.ts`
(extended) — `planSeatLinkSubmit`'s three cases: no reconnect for the already-committed game, no
reconnect on a trailing-slash-only difference, reconnect for a genuinely different server.
`src/console/sessionActions.test.ts` (extended) — the `'unreachable'` outcome's notice, pinned
alongside the pre-existing `'rejected'` case (verification-only, no behavior change). Suite:
**117 files/2130 tests → 118 files/2151 tests** (one wholly-new file).


### 11.17 Issue #9 (sc-boardgame/ui-browser#9) — the special-order discount hint and its `BuildFrame` banner

Two small, additive console-panel changes, both client-visible plumbing for a `rulesEngine` fix
rather than a rules fix of their own — full account, including the two sibling `rulesEngine` PRs
this depends on, in [`08-deviations.md`](./08-deviations.md) and
[`06-data-contracts.md`](./06-data-contracts.md).

- **`PaymentEditor.tsx`'s discount hint** (§11.6 above). Before this fix, `rulesEngine`'s
  `LegalCommandGenerator` hardcoded `useSpecialDiscount: false` on every construction command, so a
  special Build order's `SPO-BG-060` one-resource discount could never be claimed by any command
  this console ever built, and the hint had nothing to key off. New pure `src/console/
  paymentEditorHint.ts` reads the command's own `useSpecialDiscount` field (never a client-side
  guess) and, when it's `true`, renders `sc-console/core`'s `costHintLine(cost, true)` verbatim —
  the identical wording `ui-console`'s own terminal `runPaymentEditor` shows for the same case, so a
  player switching between this panel and the terminal sees the same thing worded the same way.
- **`contextBanner.ts`'s `BuildFrame` case** now names a SPECIAL order and whether its discount is
  still available (`frame.order.special`/`frame.specialDiscountUsed` — both already on the wire
  since M10.4, just never surfaced here): `"... · special order — one resource (mineral or gas) may
  be paid one less, once, this order"` or `"... · special order — one-resource discount already
  used"`. An ordinary (non-special) order's banner is byte-identical to before this fix — the new
  wording is appended only when `frame.order.special` is true.

Both are read-only surfacing of a fact the wire already carries; neither adds a rule or a client-
side judgement about legality. **Depends on `rulesEngine` PR #5** actually offering the discounted
variant for the hint to ever have anything to key off of — that PR has since merged to
`rulesEngine`'s `main`, which is what made this section's work live (see the cross-repo dependency
note in `06-data-contracts.md`).

### 11.18 Feed liveness: nothing in this client polls, so a dead stream freezes all of it

Every piece of live state in this app is refreshed off one signal — **an event arriving on the SSE
feed**:

| Consumer | What refreshes it | Where |
|---|---|---|
| `consoleStore.view` (and, through it, `gameStore`, the map and the whole HUD) | `onEvent` marks the view stale and schedules one coalesced `session.view()` per burst | `sessionWiring.ts`'s `scheduleViewRefresh` |
| `liveStore.legal` — the legal-command set every map/Inventory gesture resolves against | refetched only once `consoleStore.lastSeq` advances past the cached seq | `live/legalCache.ts`, `live/liveWiring.ts` |
| `consoleStore.eventTail` — the redacted log, and the planet half of the order-reveal join | appended per event | `consoleStore.appendEvent`, `live/projection/orderRevealSignal.ts` |

There is no timer anywhere in that column. That is a deliberate design (the server is the only
authority and it pushes), and it has one failure mode, which is total rather than partial: **if the
feed stops delivering, every one of those freezes at once, and nothing in the UI says so.** The board
stops updating, a revealed order never flips (the `OrderRevealed` event that carries its planet never
arrives, so `effectiveOrderKind` stays `'unknown'` — §12 and `orderRevealSignal.ts`) and cannot be
clicked again, and a purchase the server is offering right now is refused locally as *"can't purchase
this right now — no legal build order offers it"*. The console panel keeps working throughout,
because `DoMenu` fetches `legalCommands()` itself on every open — a fresh request that does not go
through the cache. Both live reports of this state describe exactly that asymmetry, and both say a
page reload cures it.

Three mechanisms keep the feed honest. None is a poll of game state; all three are about the
*transport*.

**A keepalive, on the server.** `SseChannel` writes an SSE comment (`: keepalive`) every 15s an idle
connection has nothing to send. A comment carries no `id:`/`data:`, so it is invisible to a client
and cannot disturb `Last-Event-ID` — but it is bytes, which is what stops intermediaries reaping a
quiet stream, and what gives the watchdog below something real to measure. See the server's
`docs/design/05-observe-and-reconnect.md`.

**The idle watchdog, in `sc-console`.** `EventStream` races every body read against
`idleTimeoutMs` (60s) and treats silence as death — abort, reconnect, resume from `Last-Event-ID`.
Because the window counts bytes rather than deliveries, 60s against the 15s keepalive means *three
keepalives missed*, not "the player thought for a minute". Before the watchdog, the reconnect loop
had no way to notice a socket that dies quietly (a backgrounded phone, a carrier proxy reaping an
idle connection, a Wi-Fi → cellular handover): `read()` simply never settles, so the loop parked with
`state === 'live'` forever. See `ui-console`'s `docs/design/03-transport-and-sse.md`.

**Wake resync, here.** `src/console/wakeResync.ts`, installed once by `ConsoleProvider`. The watchdog
is a timeout and cannot know the tab was asleep, so a phone out of a pocket would otherwise show a
frozen board for up to a full window. Three signals force `GameSession.resync()` — a fresh view plus
a stream restart that backfills from this seat's own log:

- `visibilitychange` → visible, **having been hidden ≥ 3s**. The threshold is the module's reason for
  existing as a policy: on a phone that event also fires for a glance at the notification shade, and
  re-bootstrapping on every blink is its own churn.
- `online` — unconditional; it only fires on a real transition, and the connection that spanned the
  outage is dead by definition.
- `pageshow` with `persisted` — a bfcache restore, which iOS Safari uses aggressively and which does
  not reliably come with a `visibilitychange`.

A resync that turns out to have been unnecessary costs one request and delivers no events, which is
what makes "when in doubt, resync" affordable. Nothing in the module reads or writes a store, and it
never decides anything is stale — the ordinary `onEvent` path updates everything downstream exactly
as it would have live.

---

[← 10 · Known limitations](./10-known-limitations.md) · [Overview](../ui-design.md)
