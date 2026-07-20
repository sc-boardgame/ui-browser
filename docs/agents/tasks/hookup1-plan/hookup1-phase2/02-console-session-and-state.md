# 02 — Console session & state (Stream B)

This stream wraps `core`'s one stateful orchestrator, `GameSession`, in the React idioms
`ui-browser` already uses: a StrictMode-safe provider that owns the single instance (exactly like
`EngineProvider` owns the single `MockEngineClient`), and a narrow-selector zustand slice its
callbacks feed. Streams C and D read only this store and call only this session — they never touch
`core` transport/SSE directly.

## What `GameSession` gives us (already built & tested in `core`)

Constructor: `new GameSession({ baseUrl, adminToken?, fetchImpl?, logCapacity? })`. The methods and
callbacks Phase 2 uses (`ui-console/src/core/session/session.ts`):

- **Reads:** `status()`, `meta()`, `loadCatalog(): Promise<CatalogIndex>`, `view({fresh?}):
  Promise<{seq, view}>` (cached, auto-refetched when an event marks it stale), `legalCommands():
  Promise<Command[]>`, `legalCommandsFor(player)`, `eventLog(player?): readonly LoggedEvent[]`.
- **Seats:** `addSeat(token): Promise<string>` (resolves the token→player via `GET /api/view`,
  bootstraps if it's the first seat), `setActiveSeat(player)` (full re-bootstrap under the new token
  — per-seat redaction makes cross-seat state reuse incorrect), getters `activeSeat`, `seatPlayers`,
  `seatToken(player)`, settable `hotseatEnabled`.
- **Writes:** `submit(cmd): Promise<{ok:true, events} | {ok:false, rejection}>` — a **422 comes back
  as a value**, not a throw; other transport errors still throw. Inserts the POST response's events
  immediately; the SSE copies dedup by seq.
- **Lifecycle:** `bootstrap()`, `resync()`, `close()`. Getters `connectionState: StreamState`,
  `lastSeq: number | undefined`, `catalog: CatalogIndex | undefined`.
- **Callbacks** via `session.on({...})` — `SessionCallbacks`:
  - `onEvent(seq, event, seat)` — fires exactly once per newly-inserted event on the active seat.
  - `onConnectionState(state)` — `'idle' | 'connecting' | 'live' | 'reconnecting' | 'bootstrapRequired' | 'stopped'`.
  - `onTurnChange(currentPlayer)` — after any hotseat switch.
  - `onNotice(line)` — human-readable notices (resyncs, seat switches).

The session already handles reconnect/backoff, `bootstrap-required` re-bootstrap, POST/SSE dedup, and
debounced hotseat auto-switch. **We add no game logic** — we react to its callbacks and re-render.

## 2.1 `ConsoleProvider` (`src/console/ConsoleProvider.tsx`)

Model it on `src/engine/EngineProvider.tsx`:

- Hold the single `GameSession` in a `useRef` (StrictMode double-invoke safe). Construct it lazily
  the first time a connection exists (base URL known); reconstruct on a base-URL change (`connect`).
- On mount, register `session.on({...})` with callbacks that push into the `consoleStore` (below).
  Each callback does only cheap, discrete state updates — **never** per-frame work (respects
  `ui-browser`'s "no setState in useFrame / keep zustand updates low-frequency" rule; SSE bursts are
  already debounced upstream by the session).
- Expose the session via a `ConsoleContext` (`createContext<GameSession | null>`) + a `useConsole()`
  hook that throws outside the provider — mirroring `EngineContext`/`useEngine`.
- Teardown: `session.close()` on unmount (and before reconstructing) — stops the stream, matching
  `ui-browser`'s "effects that create listeners/streams must tear down cleanly" convention.
- **Independent of `EngineProvider`/`gameStore`.** The console owns its own session and its own store.
  It must not read or write `gameStore`/`uiStore`. (Phase 3 is where a real `EngineClient` backed by
  this session may replace the mock — Phase 2 keeps them strictly separate.)

Mount `ConsoleProvider` high enough to wrap the panel — inside `HudOverlay`'s `PopLayerProvider`
subtree (see §03), or around just the console panel. It renders its children unconditionally (unlike
`EngineProvider`, it does not gate on "seeded" — the console is usable before any seat is added, for
public reads like `status`/`catalog`).

## 2.2 `consoleStore` (`src/console/consoleStore.ts`, zustand)

A single narrow-selector store (the `ui-browser` convention: `useConsoleStore(s => s.connectionState)`,
never destructure the whole store). It holds **only** what React must render; the authoritative game
state stays in the session/server (no client-side event folding — design ch. 4, FR-3.3). Suggested
shape:

```ts
interface ConsoleStore {
  // panel chrome
  open: boolean                       // panel visible?
  toggleOpen(): void

  // connection & seats (projected from the session via callbacks)
  baseUrl: string
  connectionState: StreamState
  seats: string[]                     // session.seatPlayers
  activeSeat: string | null
  hotseat: boolean
  lastSeq: number | undefined
  currentPlayer: string | null        // from onTurnChange / status
  notices: string[]                   // ring buffer of onNotice lines (cap ~20)

  // the current view (re-fetched on staleness), catalog, and the seat's event tail
  view: PlayerView | undefined
  viewSeq: number | undefined
  eventTail: LoggedEvent[]            // capped tail for the feed (e.g. last 200)

  // which screen the panel is showing, and menu/editor UI state (Stream C/D own the details)
  screen: ScreenKey                   // 'status'|'board'|'planet'|'player'|'hand'|'battle'|'setup'
  screenArg?: string                  // planet id / player leader
  // ...menu + editor slices added by Stream D

  // setters used by the provider's callbacks and the UI
  setConnectionState(s: StreamState): void
  appendEvent(e: LoggedEvent): void
  setView(v: PlayerView, seq: number): void
  pushNotice(line: string): void
  syncSeatMeta(): void                // pull activeSeat/seats/hotseat/lastSeq off the session
}
```

- `StreamState`, `PlayerView`, `LoggedEvent`, `Command` are **imported from `sc-console/core`** —
  never re-declared (design ch. 8: no second wire mirror). This is distinct from `ui-browser`'s own
  `src/engine/types.ts`, which stays the mock map's contract.
- Keep an `eventTail` cap and a `notices` cap so the store can't grow unbounded on a long game.

## 2.3 The callback → store wiring (the heart of Stream B)

In `ConsoleProvider`, after constructing the session:

```
session.on({
  onEvent: (seq, event, seat) => {
    store.appendEvent({ seq, event })          // feed the narration list (Stream C renders it)
    store.pushLastSeq(seq)
    // do NOT fold state; the view is now stale — schedule a refetch (below)
    scheduleViewRefresh()
  },
  onConnectionState: (s) => store.setConnectionState(s),
  onTurnChange: (cp) => { store.setCurrentPlayer(cp); store.syncSeatMeta() },  // hotseat may have switched activeSeat
  onNotice: (line) => store.pushNotice(line),
})
```

**View refresh policy.** The session marks its view cache stale on every event but does not push a
new view; a console "redraws on demand." In the browser we make "on demand" mean "when the visible
screen needs it": a small `scheduleViewRefresh()` that, coalesced (e.g. one `queueMicrotask`/short
debounce per burst), calls `session.view()` and `store.setView(view, seq)` **only while the panel is
open and showing a view-backed screen**. This keeps the feel of the terminal's redraw-per-event
without hammering `GET /api/view`. The status line and event feed update from callbacks directly
(no view needed); board/planet/player/hand/battle/setup re-render from the refreshed view.

- On `setActiveSeat`/`resync`/first `addSeat`, force `session.view({fresh:true})` and reset the
  `eventTail`/`view` to the new seat's projection (per-seat redaction — a seat switch invalidates
  everything shown). The session already re-bootstraps; the store must mirror that reset.

## 2.4 Seat & hotseat operations (thin wrappers the UI calls)

Expose small async actions (on the provider/context or as store thunks that close over the session):

- `connect(baseUrl)` → reconstruct the session with the new base; clear seats/view/feed.
- `addSeat(token)` → `await session.addSeat(token)`; on success persist to `connectionConfig`
  (§01.5) with the resolved player name, and `store.syncSeatMeta()`. Surface `AuthError`/`ForbiddenError`
  as a notice, not a crash (map via the same typed errors `core/transport/errors.ts` throws).
- `switchSeat(player)` → `await session.setActiveSeat(player)` then reset per §2.3.
- `setHotseat(on)` → `session.hotseatEnabled = on; store.syncSeatMeta()`.
- `resync()` → `await session.resync()` then reset.

All of these are **already implemented in the session**; Stream B only adapts them to React + the
config store and maps typed errors to user-visible notices.

## Deliverables (Stream B)

1. `src/console/ConsoleProvider.tsx` (+ `ConsoleContext.ts`, `useConsole.ts`) — StrictMode-safe,
   owns one `GameSession`, wires callbacks, tears down on unmount.
2. `src/console/consoleStore.ts` — the zustand slice above, importing all wire types from
   `sc-console/core`.
3. The seat/hotseat/connect/resync action wrappers + typed-error→notice mapping.
4. Tests: a `consoleStore.test.ts` (event-tail cap, notice cap, seat-switch reset) and a small
   provider-wiring test with a **fake session** — `GameSession` already depends on structural
   interfaces (`ServerClientLike`/`streamFactory`), so inject a fake client/stream (the same pattern
   `ui-console/src/core/session/session.test.ts` uses) to assert callbacks land in the store without
   any network.

## Acceptance (Stream B)

- Adding a valid seat token resolves the player and flips `connectionState` toward `live`; the store
  reflects `activeSeat`, `seats`, `lastSeq`.
- A live event (or a submitted command's echoed events) appends to `eventTail` exactly once and marks
  the view for refresh; switching seats resets the view/feed to the new seat's redaction.
- No `gameStore`/`uiStore`/`MockEngineClient` reference exists anywhere in `src/console/`.
</content>
