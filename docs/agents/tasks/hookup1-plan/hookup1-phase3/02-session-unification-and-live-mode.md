# Stream B — Session unification & live mode (`src/live/` + provider re-composition)

**Goal:** one `GameSession` shared by the console panel and the map; a real `EngineClient`
implementation backed by it; a live-mode policy that flips the map from mock fixtures to
projected real views (and back) without breaking either; the re-seed loop that keeps the map
current.

This stream discharges Phase 2's `TODO(phase-3)` markers (`ConsoleProvider.tsx` header,
`connectionConfig.ts`) — remove/update them as part of the work.

## 2.1 Provider re-composition (App root)

Today: `App.tsx` renders `EngineProvider → (MapViewport, HudOverlay)`, and `ConsoleProvider`
lives *inside* `HudOverlay`, wrapping only `ConsolePanel`. The map cannot reach the session.

Target composition:

```tsx
<ConsoleProvider>          {/* hoisted: owns the ONE GameSession, unchanged internals */}
  <EngineProvider>         {/* selects mock vs live client; seeds gameStore (see 2.3) */}
    <MapViewport />
    <HudOverlay />         {/* ConsolePanel now uses the ambient ConsoleProvider */}
  </EngineProvider>
</ConsoleProvider>
```

Rules:

- `ConsoleProvider`'s internals (StrictMode-safe lazy construction, deferred one-way close,
  `restoreConnection` one-shot) are **unchanged** — only the mount point moves. `HudOverlay`
  drops its own `ConsoleProvider` wrapper and renders `ConsolePanel` bare.
- `ConsoleProvider` must not depend on anything from `EngineProvider` (it doesn't today; keep it
  that way — the dependency arrow is `EngineProvider → useConsole()`, one-directional).
- Every existing `src/console/**` test keeps passing untouched (they construct providers
  directly, not through `App`).

## 2.2 The live-mode policy (`src/live/liveMode.ts`)

**Decision: live mode turns on automatically when the session has an active seat, with a
persisted manual opt-out.** Rationale: the whole point of Phase 3 is that connecting = playing;
requiring a second switch after adding a seat is a papercut. The opt-out (a "Map: live/mock"
toggle in `ConnectBar`, persisted as `mapLive?: boolean` in `connectionConfig` — default `true`)
keeps the mock reachable for pure UI iteration without disconnecting.

```ts
// pure; unit-tested
export function isLiveMode(s: { activeSeat: string | null; mapLive: boolean }): boolean {
  return s.mapLive && s.activeSeat !== null
}
```

Inputs come from `consoleStore` (which already projects `activeSeat`) plus the new persisted
flag (`consoleStore` gains `mapLive` + a setter that also persists — the same pattern as
`toggleOpen` persisting `open`). Live mode is therefore fully derivable from existing state — no
new machinery, and a hotseat auto-switch or seat switch keeps live mode on (only the *seat*
changes, which re-projects the view for the new perspective — the map flips viewpoint exactly
like the console's screens already do).

**Transitions:**

- **mock → live** (first seat resolves, or toggle on): `EngineProvider` swaps to the
  `SessionEngineClient`, seeds from the first projected view (loading state until the first
  view+catalog resolve — reuse `EngineProvider`'s existing "don't render children until seeded"
  behavior… note it currently gates children on `ready`; keep whatever it does today, just fed by
  the other client).
- **live → mock** (toggle off, or `connect()` to a new URL wiping seats): re-seed from
  `MockEngineClient` fixtures — a full `seed()` overwrite, which the store supports by
  construction.
- Seat switch / hotseat while live: no client swap; just a fresh projected seed (2.4).

## 2.3 `SessionEngineClient` (`src/live/SessionEngineClient.ts`)

Phase 2's handoff suggested "a real `EngineClient` backed by the session"; this plan **keeps the
`EngineClient` interface as the view/catalog seam and deliberately does *not* route commands
through it.** The ui `Command` type is a `{type, payload}` placeholder envelope, while real
commands are `core`'s typed wire `Command`s with strict serialization — forcing them through the
mock-shaped envelope would add a lossy translation for zero benefit. Map gestures submit via
Stream C's bridge (which talks `core` types natively); `EngineClient.sendCommand`/
`getLegalCommands` remain unused vestiges on both implementations, documented as such in the
interface's header comment.

```ts
export class SessionEngineClient implements EngineClient {
  constructor(private session: GameSession) {}
  async getCatalog(): Promise<UiCatalog> {
    return projectCatalog(await this.session.loadCatalog())
  }
  async getView(): Promise<UiPlayerView> {
    const { view } = await this.session.view()
    const { view: ui, index } = projectView(view, this.session.catalog!)
    useLiveStore.getState().setProjection(view, index)   // see 2.5
    return ui
  }
  subscribeEvents(cb): () => void { /* adapter over consoleStore.lastSeq advance — see 2.4 */ }
  // sendCommand/getLegalCommands: vestigial no-ops with a pointer to src/live/commandBridge.ts
}
```

`EngineProvider` changes (the only file that constructs clients — the seam doing exactly what it
was built for):

- Holds **both** clients in refs (mock constructed as today; session client lazily once
  `useConsole()` is available). Selects by `isLiveMode` (a narrow `consoleStore` subscription).
- On the selected client changing, or on a live re-seed signal (2.4): `getView()` +
  `getCatalog()` → `gameStore.seed(view, catalog)`. Seeding is idempotent-by-overwrite; the map
  re-renders wholesale. StrictMode-safety follows the existing ref/one-shot patterns.

## 2.4 The re-seed loop (keeping the map current)

`ui-console`'s FR-3.3 decision is inherited: **no client-side event folding**. The map updates by
re-fetching the (server-cached-per-seat) view and re-projecting. Concretely:

- `sessionWiring.ts`'s existing coalesced refresh (one `queueMicrotask` per event burst) is
  currently gated on *"panel open on a view-backed screen"*. Extend the gate to
  *"…OR `isLiveMode` is true"* — one shared, still-coalesced `session.view()` call feeding
  **both** consumers: it already writes `consoleStore.view/viewSeq`; live mode additionally
  triggers projection + `gameStore.seed`. Implementation shape: `sessionWiring` stays the single
  owner of "when do we refetch"; a small `src/live/liveWiring.ts` subscribes to
  `consoleStore.viewSeq` and runs project+seed when live. That keeps `console/**` free of any
  `live/**` import (the arrow is `live → console`, matching 1.1's boundary rules).
- Seat switch / hotseat / resync paths already `resetView()`; when the fresh view lands,
  `viewSeq` advances and the same subscription re-seeds — perspective flip for free.
- `session.submit()` inserts the POST response's own events immediately → view marked stale →
  the same coalesced path refetches. Map latency after an accepted command ≈ one round-trip.
- **Do not** add a second SSE stream or a second polling loop. One session, one stream, one
  refetch discipline.

Frequency note: a full re-seed re-renders broadly, but planning/execution event rates are low
(human-paced) and the burst coalescing already collapses cascades (Setup auto-steps, regrouping
cascades) into one refetch. If profiling later shows churn, per-slice equality guards in `seed()`
are the escape hatch — **do not build them speculatively.**

## 2.5 `liveStore` (`src/live/liveStore.ts`)

A small zustand slice for what the *bridge* needs that `gameStore` must not carry (gameStore
stays exactly PlayerView-shaped):

```ts
{
  wireView: WirePlayerView | null      // the last projected wire view (frame stack, raw ids)
  index: ProjectionIndex | null        // group→UnitIds, route maps, planet ids (Stream A)
  legal: Command[] | null              // active seat's current legal commands (core wire type)
  legalSeq: number                     // the lastSeq the legal set was fetched at
  setProjection(wire, index): void
  setLegal(cmds, seq): void
  clear(): void                        // on live-mode exit / connect()
}
```

The legal-command cache: a `liveWiring` subscription refetches `session.legalCommands()`
(coalesced with the view refetch) whenever `consoleStore.lastSeq` advances past `legalSeq`
**while live mode is on** — the same staleness discipline `DoMenu` already uses, shared so map
affordances get legality without per-gesture fetches. `DoMenu` keeps its own fetch (it must work
with the map in mock mode); unifying the two caches is a cheap later cleanup, noted not built.

## 2.6 Files & tests

| File | Content |
|---|---|
| `src/live/liveMode.ts` + test | `isLiveMode`; transition helper(s). |
| `src/live/SessionEngineClient.ts` + test | Against a fake `GameSession` (the `session.test.ts` fake pattern): projected view/catalog returned, liveStore fed. |
| `src/live/liveWiring.ts` + test | viewSeq subscription → project+seed; legal cache refresh; gating by live mode; coalescing (no double-seed per burst). |
| `src/live/liveStore.ts` + test | Slice shape, `clear()` policy. |
| `src/engine/EngineProvider.tsx` | Client selection + re-seed wiring; header comment updated (mock is now "the offline default", not "the only impl"). |
| `src/App.tsx`, `src/hud/HudOverlay.tsx` | Provider hoist. |
| `src/console/sessionWiring.ts` + test update | The widened refresh gate (panel ∨ live map). |
| `src/console/ConnectBar.tsx` | The "Map: live/mock" toggle (persisted `mapLive`). |
| `src/console/connectionConfig.ts` + test | `mapLive?` field (tolerant default `true`). |

**Definition of done:** with a live server + one seat added, the map renders the projected real
game and tracks console-driven play live; toggling "Map: mock" restores fixtures instantly; with
no connection nothing observable changed vs. Phase 2; `npm run build` / `lint` / `test` green.
