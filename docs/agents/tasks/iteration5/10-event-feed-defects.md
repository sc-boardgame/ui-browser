# Console event-feed defects — root cause, fix, and live verification

**Date:** 2026-07-27
**Reported (verbatim):**

> "it seems like the console log does not longer get any events. It is also not cleared when a new
> game is started."

Two symptoms — **B1** the feed receives nothing, **B2** the feed is not cleared for a new game —
with **one** root cause. Both are fixed, both have regression tests that fail before and pass after,
and both are verified live in a real headless browser against a real server, with a matched
pre-fix control run that reproduces them.

---

## 1. Root cause (one mechanism, both defects)

`consoleStore.eventTail` is write-through persisted to `localStorage` (key `sc-console:eventTail`)
and rehydrated synchronously at store-creation time, so a page **reload** restores the Log tab
instead of coming back empty. That persisted blob was guarded by **`baseUrl` alone**.

`baseUrl` answers "is this the same *server*". It does not answer "is this the same *game*" — and
those come apart constantly on a locally-run server:

- every `POST /admin/bootstrap`, and every server process restart, provisions a **new `gameId`**;
- each game's event journal **starts again at `seq 1`**;
- all of it at the **same base URL** the browser is already pointed at.

So the second game's first page load did this:

```
store creation   loadEventTail('http://localhost:7112')  → the PREVIOUS game's tail, lastSeq 417
                                                            ← B2: the log is not cleared
seq 1 arrives    appendEvent: 1  <= 417 → dropped
seq 2 arrives    appendEvent: 2  <= 417 → dropped
…every event of the new game, for the whole game            ← B1: the log gets nothing
```

`appendEvent`'s monotonic seq guard is **correct in itself** and was not changed: it is what makes a
single tail safe to accumulate across every seat's stream (bug #2), because a per-seat re-bootstrap
re-delivers seqs the tail already holds. It simply had no way to know that the seq it was comparing
against belonged to a game that no longer exists.

**Verified at the API level** (real server on `:7112`, engine `bf6039b`, catalog `schemaVersion 31`):

```
$ curl -s :7112/api/meta                      → gameId 935c5dc1-…
$ curl -X POST … /admin/bootstrap             → gameId e82faf1b-…   (a NEW id)
$ curl -X POST … /api/commands                → {"events":[{"seq":1,…}, {"seq":2,…}, {"seq":3,…}]}
```

Two ids, and the second game's journal starts at `seq 1` — exactly the collision above.

### What it is NOT

- **Not the browser/console version skew.** Ruled out by direct inspection, not assumption.
  `GameSession.on()` **merges** callbacks (`this.callbacks = {...this.callbacks, ...callbacks}`) and
  `sessionWiring.ts` is the only `.on()` caller in `ui-browser`, so nothing clobbers `onEvent`. The
  `onEvent(seq, event, seat)` signature `ui-browser` wires against is exactly what
  `sc-console/src/core/session/session.ts` emits. `formatEvent` is fully defensive (unknown
  `@kind` → `«Kind» {json}`, and the formatter call is inside a `try/catch`), so a newer event kind
  from a newer server cannot blank or crash the feed either. The skew is not involved in B1 or B2.
- **Not in the read-only `sc-console` sibling.** No change there was needed or made. The one
  server-side quirk that mattered is already documented upstream (see §4).
- **Not the `(seat, viewSeq)` monotonic guard in `liveWiring.ts`**, and not `legalCache` /
  `invalidateLegal` / the reset-on-turn-change path. All were checked; all are in-memory only, so
  they reset on reload and cannot carry state across games. The guard is untouched — it is
  deliberate and load-bearing for hotseat.
- **Not `DoMenu`'s B4 auto-refresh.** `shouldAutoRefresh` compares `lastSeq !== builtAtSeq`, so a
  reset `lastSeq` still triggers a refresh; it neither caused nor masked this.

---

## 2. The fix

Give the persisted feed the identity it was missing — the **game**, never the seat — and reconcile
it against the server before the seq guard can bite.

| File | Change |
|---|---|
| `src/console/feedGameIdentity.ts` *(new)* | The pure rule: `reconcileFeedGame(stored, currentGameId)` → `'keep' \| 'adopt' \| 'clear'`. No store, no session, no network. |
| `src/console/connectionConfig.ts` | `PersistedEventTail` gains an optional `gameId`; coerced tolerantly (absent = a pre-fix blob). `loadEventTail` deliberately still keys only on `baseUrl` — `gameId` is only knowable asynchronously, while rehydration is synchronous. |
| `src/console/consoleStore.ts` | New `gameId` field (rehydrated from the blob) and `syncGameId(gameId)` action. On `'clear'` it wipes `eventTail`, `lastSeq`, the persisted blob, and the derived state that would mislead (`view`/`viewSeq`, `pendingConfirm`). `appendEvent` persists `gameId` alongside the tail. `resetSeatProjection` now also clears `lastSeq`/`gameId`. |
| `src/console/sessionWiring.ts` | New `syncGameIdentity(session)`: `GET /api/meta` (public, no seat token) → `syncGameId`. Never throws — an unreachable server leaves the feed exactly as it was. |
| `src/console/ConsoleProvider.tsx` | The mount effect **awaits** `syncGameIdentity` before `restoreConnection` re-adds any seat token, and `connect()` re-attributes the new connection's feed. |
| `src/console/sessionActions.ts` | `addSeat` awaits `syncGameIdentity` before adding the **first** seat (the one that bootstraps the stream) — covers a token pasted into the connect bar with no reload. |

**Ordering is the point.** Restoring a seat token is what starts the event stream, so settling the
game's identity strictly before that is what keeps the guard from ever judging a new game's seqs
against an old game's `lastSeq`. There is no race window to lose events in.

**A seat switch is explicitly not a game change.** `switchSeat` / hotseat / `resync` leave `gameId`
alone, so `reconcileFeedGame` answers `'keep'` and the cross-seat accumulation (bug #2) is
preserved. That is asserted in both the unit tests and the live run.

---

## 3. Live verification

Driver: [`event-feed-live-driver.mjs`](./event-feed-live-driver.mjs) — headless Chromium
(Playwright) driving the real SPA (`npx vite`, bypassing `predev`) against a real
`./gradlew run --args="7112"` server, reading every assertion **out of the rendered DOM**. It imports
nothing from `src/`.

The driver **restarts the server** rather than calling `POST /admin/bootstrap`, because
`server/docs/api-reference.md` documents that after a bootstrap hot-replace `GET /api/view` and
`GET /api/events` keep observing the *startup* game until the process restarts — and this run is
entirely about what arrives on `GET /api/events`. A restart is also the honest reproduction of what
the reporting user does to start a new game locally.

Both runs are matched: same driver, same server, same vite instance; only the `src/console/**` fix
was stashed out for the control.

### Control — pre-fix source (`/tmp/live-before.log`)

```
[1] start the server — GAME 1
    gameId 60d35ed0-b375-4ee9-b926-b695cc29c7f7
[2] play GAME 1 and watch the Log tab
    feed lines: 17
  PASS — B1: the event feed receives events during play (17 lines)
    persisted tail: {"lastSeq":17,"length":17}            ← no gameId recorded

[3] restart the server — GAME 2, same origin — and reload with its tokens
    gameId 5b1dadcd-6c6b-4622-a60b-27d8c44e9776 (was 60d35ed0-…)
    feed lines right after the new game loaded: 17
      | 1player2 was randomly determined to go first     ← GAME 1's narration
  FAIL — B2: a new game starts with a CLEARED feed (17 lines)

[4] play GAME 2 — its seqs restart at 1, under game 1's high-water mark
    played ChooseFaction as player1 → seq 1,2,3
    … 17 real events committed server-side …
    feed lines: 17
  FAIL — B1: the SECOND game's events reach the feed too (17 → 17 lines)
  FAIL — the persisted tail is re-attributed to the new gameId

FAILURES: B2: a new game starts with a CLEARED feed; B1: the SECOND game's events reach the feed too
```

Both reported symptoms reproduced in a real browser. Note step 4: the server committed 17 real
events and the feed grew by **zero** lines.

> A note on why this was hard to see by eye: both games open in SETUP and produce the *same* seq
> range (1..17) with near-identical narration. The stale feed looks like a working one. That is why
> the driver asserts **growth from a feed proven empty on load**, not a content comparison.

### After the fix (`/tmp/live-after.log`)

```
[1] start the server — GAME 1
    gameId 9c890531-92ef-4aa6-b7cc-ecccd689dd90
[2] play GAME 1 and watch the Log tab
    feed lines: 17
      | 1player1 was randomly determined to go first
      | 8planets drawn — player1: Vyctor V, Bhekar Ro; player2: Pridewater, Antiga Prime
  PASS — B1: the event feed receives events during play (17 lines)
    persisted tail: {"gameId":"9c890531-…","lastSeq":17,"length":17}

[3] restart the server — GAME 2, same origin — and reload with its tokens
    gameId 69995fe0-848e-417c-a641-61fa4e8d4a9b (was 9c890531-…)
  PASS — the restart really is a different game
    feed lines right after the new game loaded: 0
  PASS — B2: a new game starts with a CLEARED feed (0 lines)

[4] play GAME 2 — its seqs restart at 1, under game 1's high-water mark
    feed lines: 17
      | 1player2 was randomly determined to go first
      | 8planets drawn — player2: Pridewater, Antiga Prime; player1: Abaddon, Braken
  PASS — B1: the SECOND game's events reach the feed too (0 → 17 lines)
  PASS — the persisted tail is re-attributed to the new gameId (69995fe0-…)

[5] switch seat inside game 2 — the feed must NOT be wiped
    switched active seat to: player1 → player2
  PASS — a seat switch inside one game does NOT wipe the feed (17 → 17 lines)

ALL CHECKS PASSED
```

### Screenshots (`screenshots/`)

| File | What it shows |
|---|---|
| `10-event-feed-BEFORE-new-game-shows-stale-feed.png` | Pre-fix, game 2 just loaded: the Log tab still lists game 1's seq 1–17. **B2.** |
| `10-event-feed-BEFORE-after-playing-game2-unchanged.png` | Pre-fix, after 17 real game-2 events: byte-for-byte the same list. **B1.** |
| `10-event-feed-AFTER-game1-populated.png` | Post-fix, game 1 narrating normally (no regression to the working case). |
| `10-event-feed-AFTER-new-game-cleared.png` | Post-fix, game 2 just loaded: `(no events yet)`. **B2 fixed.** |
| `10-event-feed-AFTER-game2-populated.png` | Post-fix, game 2's own 17 events in the feed. **B1 fixed.** |

---

## 4. Findings worth carrying forward

- **`POST /admin/bootstrap` cannot be used to hand a *browser* a new game.** The documented
  limitation (`server/docs/api-reference.md`) means `GET /api/view` and `GET /api/events` stay bound
  to the startup game, so a freshly-minted seat token is `401` on `/api/view` while `/api/commands`
  works. Confirmed directly during this work; it cost a first attempt at the live driver. Restarting
  the process is the only way to give a browser client a genuinely new game today.
- **The reload-survival feature is intact.** A plain reload against the *same* game still restores
  the feed (asserted in `eventFeedGameChange.test.ts`); only a *different* game clears it.
- **One-time cost for existing browsers.** A tail persisted before this fix carries no `gameId` and
  therefore cannot be proven to belong to the running game, so it is cleared once. Keeping it would
  reproduce the defect; clearing it costs one reload's worth of scrollback.

## 5. Green bar

```
npx tsc -b        clean
npx vitest run    113 files, 2063 tests, all passing   (baseline: 111 files, 2043 tests)
npx oxlint        silent
```
