# 01 — Integration Context: engine, server, and the client contract layer

This prototype is **UI only**. Two sibling projects define what we will eventually integrate with:

- `rulesEngine/` — a pure, deterministic Java rules engine. No I/O, no networking. Its public facade
  is three methods: `reduce(state, command)`, `viewFor(state, player)`, `legalCommands(state, player)`.
- `server/` — a design-draft thin HTTP/SSE server that wraps **one** engine instance and exposes web
  endpoints. **No code yet** — it is an architecture document only.

Neither is a running dependency for this iteration. We do **not** call anything. But we **design our
client against their contracts** so that swapping mock data for the real transport later is a localized
change. This document is the distilled contract; the source of truth is
`server/docs/architecture.md` and `rulesEngine/docs/agents/start/ui-summarization.md`.

---

## 1. The mental model the engine imposes on any client

From `rulesEngine/docs/agents/start/ui-summarization.md` (read it once; it is short):

1. **Bootstrap with a snapshot, then live on events.** A client fetches one redacted `PlayerView`
   (via `GET /api/view`) to seed its local state, then keeps in sync by consuming a **stream of
   redacted `Event`s** — _not_ by re-fetching the view after every action. Events are the reified facts
   ("unit moved A→B", "combat card revealed", "base destroyed"); a state diff cannot distinguish
   "moved" from "destroyed then recreated", so events are the animation/update channel.
2. **`legalCommands` drives the UI's affordances.** What buttons/drops/actions are offered comes from
   the server's `GET /api/legal-commands`, not from re-deriving rules on the client. The client never
   owns a copy of the rulebook.
3. **One command ≠ one atomic turn.** Some commands open multi-step interactive sequences (a battle can
   be nine steps alternating between players). The client loop is: _send command → receive events →
   re-query legal commands for whoever acts next_ — possibly several times. **The prototype does not
   implement this loop**, but our architecture must not assume "click → done".
4. **Redaction is the server's job.** The client only ever receives already-redacted data. It needs no
   hiding logic. Face-down order tokens, for example, expose owner + stack position but never their
   type — even to their owner.
5. **The catalog is separate, static reference data.** Printed facts (unit stats, card text/cost, planet
   layout) live in a schema-versioned `catalog.json` (`GET /api/catalog`), fetched/bundled once, not
   per game. `GameState`/events only carry opaque ids (`CardId(47)`) that resolve against the catalog.

**Implication for this prototype:** our mock must be shaped like _(a)_ a `PlayerView` bootstrap snapshot
plus _(b)_ a static catalog. We render from those. We do not simulate `reduce`/events yet — but we keep
the seam where events would flow in.

## 2. The endpoint surface we design against (from `server/docs/architecture.md` §8)

All under `/api`, JSON in/out, viewpoint taken from a seat token (not modeled in the prototype):

| Method & path                  | Purpose                                            | Prototype treatment                                                               |
| ------------------------------ | -------------------------------------------------- | --------------------------------------------------------------------------------- |
| `GET /api/view`                | Bootstrap/reconnect redacted `PlayerView` snapshot | **Mocked**: `engineClient.getView()` returns a hard-coded snapshot                |
| `GET /api/catalog`             | Static catalog JSON (`CatalogExporter.toJson`)     | **Mocked**: `engineClient.getCatalog()` returns hard-coded catalog subset         |
| `GET /api/events`              | SSE stream of redacted event deltas                | **Stubbed seam**: `engineClient.subscribeEvents()` exists but yields nothing yet  |
| `GET /api/legal-commands`      | Commands the seat may issue now                    | **Stubbed seam**: `engineClient.getLegalCommands()` returns `[]` (or a tiny mock) |
| `POST /api/commands`           | Submit one command                                 | **Stubbed seam**: `engineClient.sendCommand()` is a no-op that logs               |
| `GET /api/status`              | round / phase / whose turn                         | **Mocked**: feeds the top phase strip                                             |
| `GET /api/meta`, `/api/health` | metadata / liveness                                | Not used this iteration                                                           |

We implement the **five reads/writes we render from** as mock functions with **the real signatures**, so
the future swap is "replace the mock body with `fetch`/`EventSource`", not a refactor.

## 3. The client-side contract layer we build now

Create `src/engine/` as the single boundary between "the game/server" and "the UI":

```
src/engine/
  types.ts          # TS mirrors of the wire shapes we consume (PlayerView subset, Catalog subset,
                    # Event envelope, Command envelope, Rejection). Hand-written, versioned.
  engineClient.ts   # interface EngineClient { getView, getCatalog, subscribeEvents,
                    #   getLegalCommands, sendCommand } — the future-transport seam.
  mockClient.ts     # MockEngineClient implements EngineClient from local fixtures. Used this iteration.
  fixtures/         # the hard-coded PlayerView + Catalog + sample cards (see 06-assets-and-data.md)
```

Design rules for this layer:

- **The UI imports only `types.ts` + the `EngineClient` interface**, never `mockClient` directly (wire it
  once at app root and provide via context/store). Swapping to a real client touches one file.
- **Types are a hand-authored _subset_** of the eventual wire schema — only the fields the prototype
  renders. Mark it clearly as a subset; the real schema is owned by the server and will be generated/
  validated there. Do not attempt to model the full sealed `Event`/`Command` hierarchies.
- **Ids are opaque.** Follow the engine convention: ids serialize to bare scalars (`CardId(47)` → `47`).
  Model them as branded types (`type CardId = number & { readonly __brand: 'CardId' }`) or plain
  `number`/`string` with a clear naming convention. Keep catalog lookups (`id → definition`) in one place.
- **Redaction is assumed done server-side.** The mock `PlayerView` should already omit opponents' hand
  contents (represent an opponent hand as a _count_, not cards), matching how the real view arrives.

## 4. What is deliberately NOT in this prototype (and why)

- **The command/event loop** (send → events → re-query legal commands). Stubbed. The interaction we build
  is _local optimistic UI_ (drag a token, it moves in local state) with a `// TODO: dispatch command`
  marker where a real command would go. No rules validation happens client-side.
- **Real setup / game creation.** The engine's Setup (M6) does not exist; even the server bootstraps from
  fixtures. Our mock snapshot is likewise a hand-built mid-game state.
- **Auth / seats / spectator viewpoint.** Out of scope; the mock is implicitly "the local player".
- **Multiple screens / popups.** Only the main screen. But the map's drop-target system is designed so a
  future "drop a card from a popup onto a planet" can plug in (see [`04-main-viewport.md`](./04-main-viewport.md) §5.4).

## 5. Why this matters for the prototype's structure

Even though everything is mocked, honoring these contracts now buys three things the maintainer will
care about later:

1. **A clean swap to the real server** — replace `mockClient` with an HTTP/SSE client; the component tree
   is unchanged.
2. **Correct data flow direction** — components render from a `PlayerView`-shaped store and would react to
   events, rather than owning ad-hoc local game state that later fights the server's authority.
3. **No client-side rules logic to unwind** — affordances come from (eventually) `legalCommands`, so we
   never grow a shadow rulebook that contradicts the engine.
