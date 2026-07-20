# 03 — Panel shell, screens & event feed (Stream C)

The visible half of the "visualization of the console app": the right-edge toggle, the floating
top-right panel, the monospace screen renderer over `core`'s `build*` screens, the live event feed,
and the connect/seat bar. Everything here reads the `consoleStore` (Stream B) and calls the session
via the provided actions — it contains no transport or game logic.

## Mount point & the chrome pattern (from the `ui-browser` digest)

- Mount inside `HudOverlay.tsx`, as a sibling **inside `<PopLayerProvider>`** (after `<BottomBar/>`),
  wrapped by `<ConsoleProvider>` (§02). Being inside the provider means it *may* use the shared
  `.hud-pop-layer` portal (`z-index: var(--z-hud-pop)` = 40) if desired.
- `.hud-overlay` is `pointer-events: none`; **every panel opts back in** with `pointer-events: auto`
  on its own solid root, or clicks fall through to the R3F `<Canvas>`. The toggle button and the
  panel body each set `pointer-events: auto`; the panel must not cover the map with an invisible
  `pointer-events: auto` region (only its actual painted box catches events).
- Reuse the existing CSS custom properties from `src/index.css`: `--topbar-h`, `--bottom-h`,
  `--rail-w`, `--hud-gap`, chrome colors (`--chrome-bg`, `--chrome-bg-alt`, `--panel-accent`),
  `--radius-*`, `--space-*`, and the `--z-hud-pop` layer. Add console-specific tokens
  (panel width/height, font) as new `:root` vars rather than magic numbers (repo convention).

## 3.1 The right-edge toggle (`src/console/ConsolePanel.tsx` + CSS)

Mirror `LeftRail`'s fixed-edge pattern, flipped to the right:

- A slim vertical button pinned to the right edge: `position: fixed; right: 0; top: var(--topbar-h);`
  vertically centered in the free right gutter (the area between the top bar and bottom bar is
  currently empty — `LeftRail` only claims the left `--rail-w`). Label "Console" with `writing-mode:
  vertical-rl` (or a small terminal glyph). `pointer-events: auto`.
- Click / Enter / Space toggles `consoleStore.open` (follow `ResourceSummaryPanel.tsx`'s
  `role="button"` + keydown pattern for accessibility parity with the rest of the HUD).
- When open, the button can stay (as a close affordance) or the panel's own header carries the close
  control — either is fine; keep one obvious way to close.

## 3.2 The floating panel — **bespoke, persistent** (not the auto-dismiss `Modal`)

The prompt says "a relatively small modal that floats in the top right corner." `ui-browser`'s
`Modal` component fits the *look* (portals into the pop layer, `placement` override) **but its
dismissal semantics are wrong for a console**: `Modal` closes on any outside `pointerdown` and on
Escape. A console must **survive interacting with the map** — that is the whole point of Phase 3
(drive the game from the console while clicking the board). So:

- Build a **bespoke `ConsolePanel`** styled like a modal but **persistent**: it closes only via its
  own toggle/close button, never on outside-click, never on Escape-steals-focus. Reuse `Modal`'s
  *visual* conventions (the `--z-hud-pop` layer, a `.hud-modal`-like frame, focus-in on open) but not
  its outside-`pointerdown`/Escape auto-close handlers.
- Placement: fixed, top-right — e.g. `top: calc(var(--topbar-h) + var(--hud-gap)); right: var(--hud-gap);`
  width `min(480px, 34vw)`, height `min(70vh, ...)`. "Relatively small" → keep it comfortably
  narrower/shorter than the 80vh×25vw default modal; make width/height two `:root` vars so it's tunable.
- Nice-to-haves (cheap, optional): a collapse/minimize toggle, and remembering `open` +
  size across reloads via the same `connectionConfig`/a UI-prefs localStorage key.
- The panel is **monospace and terminal-themed** — it is a *visualization of a terminal client*.
  Dark chrome bg, monospace font, dim seq numbers, a subtle scrollback look. Optional per-player
  accent color (see §3.5).

Panel internal layout (top → bottom):
```
┌─ ConsolePanel ───────────────────────────────┐
│ [ConnectBar]  seat: player1 ▾  hotseat ⏻  ●live│  ← §3.4
│ [ScreenTabs] status board planet player hand …│  ← §3.3 selector
│ ┌──────────────── ScreenView ───────────────┐ │  ← §3.3 monospace <pre>
│ │ ⏵ round 1 · PLANNING · turn: player1 …     │ │
│ │ …board / player / battle / … lines…        │ │
│ └────────────────────────────────────────────┘ │
│ ┌──────────────── EventFeed ────────────────┐  │  ← §3.5 live narration (auto-scroll)
│ │  36  player2 placed a face-down order …    │  │
│ └────────────────────────────────────────────┘ │
│ [ do ▸ open command menu ]  (Stream D mounts) │  ← §04
└────────────────────────────────────────────────┘
```

## 3.3 Screen renderer (`src/console/ScreenView.tsx`)

The `core` screen builders already return `string[]` — the frontend just colors and prints. This is
the terminal client's `tui/screens.ts` glue, re-expressed as a React component:

| Screen | `core` builder (import from `sc-console/core`) | Arg |
|---|---|---|
| status | `formatStatusLine(status, { activeSeat, hotseat, connection, lastSeq })` | — |
| board | `buildBoard(view, catalog?)` | — |
| planet | `buildPlanetDetail(planetId, view, catalog?)` | planet id |
| player | `buildPlayer(target, view, catalog?)` | leader (defaults to active seat) |
| hand | `buildHand(view, catalog?)` | — |
| battle | `buildBattle(view, catalog?)` | — |
| setup | `buildSetup(view, catalog?)` | — |

- A `ScreenTabs` selector sets `consoleStore.screen` (+ `screenArg` for planet/player). The default
  screen should be **context-aware**, mirroring the terminal play frame: show `battle` when the
  view's top frame is a `BattleFrame`, `setup` during `SETUP` phase, else `board`. (The view's frame
  info is already in `PlayerView`; the terminal derives this — reuse the same check.)
- Render each screen's `string[]` into a `<pre>`/monospace block (`white-space: pre`, horizontal
  scroll inside its own container so wide board rows never blow out the panel width). This is the
  literal "visualization of the console" — the same text the terminal prints.
- The status line renders from `session.status()` + session getters (connection/seat/lastSeq), not
  from the view — update it on `onConnectionState`/`onTurnChange`/event callbacks.
- A **`raw` toggle** per screen dumps the JSON (`JSON.stringify(view, null, 2)`), mirroring the
  terminal's `--raw`. Cheap and valuable for debugging; include it.
- **Degradation is already handled in `core`** (unknown kinds → raw JSON, missing catalog → raw ids),
  so no defensive code is needed here — just render what the builder returns.

## 3.4 Connect / seat bar (`src/console/ConnectBar.tsx`)

The browser analog of the terminal's startup connection resolution + `seat`/`hotseat` commands,
driven by the Stream-B actions and `connectionConfig` (§01.5):

- A base-URL field (default `''` = same-origin via proxy; editable, persisted).
- An "add seat" token input → `addSeat(token)`; on success the seat appears resolved (`player1`).
  Show typed-error notices for bad tokens (`401`/`403`).
- A seat dropdown (`seats`) to `switchSeat(player)`; the active seat is marked.
- A `hotseat` toggle (`setHotseat`) — enabled only with ≥2 seats, matching the terminal default.
- A connection indicator (`●live` / `reconnecting` / `offline`) fed by `connectionState`, using the
  same mapping the terminal uses (`connectionLabel`: `live`→live, connecting/reconnecting→reconnecting,
  bootstrapRequired→resyncing, else offline).
- A `resync` button (`session.resync()`).
- Notices (`onNotice`, e.g. "⇄ hotseat: switching to player2 (their turn)") surface as a transient
  line/toast area from `consoleStore.notices`.

## 3.5 Event feed (`src/console/EventFeed.tsx`) & optional color

- Render `consoleStore.eventTail` (the per-seat log tail) using `formatEvent(event, fmtCtx)` where
  **`fmtCtx = { viewer: session.activeSeat, catalog: session.catalog }`** — this is exactly what the
  terminal's `fmtCtx(ctx)` builds (`tui/context.ts`), rebuilt trivially in the browser with no Node
  code. Prefix each line with a dimmed, right-padded seq (the terminal prints `dim(seq.padStart(5))`).
- Auto-scroll to the newest line unless the user has scrolled up (standard log-view behavior).
- Redaction is server-side and formatter-aware already — "you drew your starting hand: #85 …" vs
  "player2 drew their starting hand" comes straight from `formatEvent`. No client hiding logic.
- **Optional color (`src/console/browserAnsi.ts`):** the terminal's `tui/ansi.ts` (picocolors, a
  stable per-player palette) is Node-only and **not** imported. If color is wanted, add a tiny
  browser module mapping player→CSS color (reuse `ui-browser/src/state/palette.ts`'s `playerColor`
  for cross-app consistency) and dim/emphasis via CSS classes. Screens/events return **plain
  strings**, so color is a pure presentation layer — keep it minimal for Phase 2 (dim seqs + maybe
  seat-colored player names); it is not required for acceptance.

## Deliverables (Stream C)

1. `ConsolePanel.tsx` + `ConsolePanel.css` — the toggle + persistent floating panel, mounted in
   `HudOverlay` inside `PopLayerProvider`, pointer-events-correct, new `:root` size/font tokens.
2. `ScreenView.tsx` + `ScreenTabs` — renders the seven `core` screens (+ `raw`), context-aware default.
3. `ConnectBar.tsx` — base URL / add-seat / seat switch / hotseat / connection indicator / resync /
   notices, over the Stream-B actions and `connectionConfig`.
4. `EventFeed.tsx` (+ optional `browserAnsi.ts`).

## Acceptance (Stream C)

- The right-edge button opens/closes a persistent top-right panel; the map stays interactive behind
  it and the panel does **not** close when you click the map (unlike `Modal`).
- With a seat connected, the panel shows the live status line, a selectable board/planet/player/hand/
  battle/setup screen matching the terminal's output word-for-word, and a live-updating event feed.
- Switching seats re-renders every screen and the feed to the new seat's redaction.
- No horizontal page scroll; wide board rows scroll inside the screen container. `pointer-events`
  correct (no fall-through, no dead map region).
</content>
