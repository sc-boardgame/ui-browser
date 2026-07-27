# Live verification — Iteration 5, end-to-end against a running server

**Date:** 2026-07-26
**Server under test:** `$WS/server` at commit `3a7ed95` (`feat/iteration5`), engine-ref `bf6039b`
(`Fix Command.RevealOrder to take (player, planet), not (player, OrderId)`), started via
`./gradlew run --args="7099"` (port 7070 was occupied by an unrelated pre-existing `/opt/scboardgame`
deployment on this machine — not touched, not related to this task).

This is a real, live run: a Node.js driver script hit the actual HTTP server over `localhost:7099`,
submitting real `POST /api/commands` calls, reading real `GET /api/legal-commands` / `GET /api/status`
/ `GET /api/view` responses. All response bodies quoted below are literal, not reconstructed.

## Summary verdict

The server started, served the correct engine, and every priority check in doc 00 §3 passed against a
real, live-played hotseat game that ran from Setup through Regrouping (Step 8, event cards) to a
`GAME_OVER`. All three headline defects (17 missing codec registrations, the `IdCodec` PVector/PSet
500, and the `RevealOrder` field re-shape) are confirmed fixed by direct observation, not by reading
the diff. The one open item is the payload-size measurement (doc 00 §4): the number observed is real
but comes from an **early-round** board (the driven game reached `GAME_OVER` during round 1, before a
board state that could be called "mid-game" ever formed) — see caveat under 3d.

## 1. Server startup and engine (doc 00 §3, item 1)

```
cd server
./gradlew compileTestJava      # BUILD SUCCESSFUL, all UP-TO-DATE against the committed tree (git status clean)
./gradlew test                 # BUILD SUCCESSFUL, all UP-TO-DATE
./gradlew run --args="7099"
```

- `CodecContractTest` (the drift alarm named in doc 00): **7/7 passing, 0 failures, 0 errors**
  (`build/test-results/test/TEST-scboardgame.server.codec.CodecContractTest.xml`).
- Full `server` suite: **253 tests, 0 failures, 0 errors** (summed across
  `build/test-results/test/*.xml`), all up-to-date against the exact committed tree at `3a7ed95`
  (`git status --short` clean at time of the run — the "up-to-date" result is a genuine certification
  of this code, not stale cache from an older tree).
- `CommandCodec.REGISTRY`: `grep -c "register(registry, Command\." CommandCodec.java` → **65**,
  matching doc 00's target (48 → 52 → 65).
- `IdCodec.decodeParameterized` contains the documented fix (`PVector.class.isAssignableFrom(raw)` →
  `TreePVector.from`, `PSet.class.isAssignableFrom(raw)` → `HashTreePSet.from`, ahead of the generic
  `Collection` branch) — read directly in
  `src/main/java/scboardgame/server/codec/IdCodec.java` lines 119–124.
- `.engine-ref` pins `bf6039b7bb593146668f9fddcec771f03ae5ebce`; `rulesEngine`'s actual `HEAD` in this
  worktree is exactly that commit (`git rev-parse HEAD` in `$WS/rulesEngine`).

**`GET /api/catalog` schemaVersion:**

```
$ curl -s http://localhost:7099/api/catalog | jq '.schemaVersion'
31
```

**PASS.**

## 2. Driving a real game (doc 00 §3, item 2)

Startup output (fresh pre-provisioned two-seat game):

```
game id: 300c4afc-560c-48af-9dda-29270d47777e
seat token for "player1": bed-J4YmmzeuGLFigJ8u1FIJTNigKi9DZ0TnM2vrt08
seat token for "player2": MwJEPXt-vGzETReucNVLxBMJT-_u7D4z7LU-dTwZqrw
admin token: xflBbQGD5UkIiMaceuewV4xa_R7cViI2NO09iQc151A
```

I wrote a Node driver (`tmp/driver.mjs`, `tmp/driver2.mjs` — both under
`/home/user/.claude/jobs/42c7ff18/tmp/`, not committed anywhere) that respects the documented
"no client-side rulebook" property exactly: it does `GET /api/status` → `GET /api/legal-commands` for
whichever seat has a non-empty list → POSTs **one entry from that list, verbatim** → repeats. It has a
priority order (prefer a Research `PlaceOrder`, then `RevealOrder`, then `PassResearchStep`, then a
`PlayEventCard` whose `resolutions` is non-empty, else the first legal command) purely to steer toward
the milestones this task needed to exercise — every submitted command was still a real, server-offered,
unmodified legal-commands entry.

**Game progression actually reached, both seats, hotseat, real HTTP:**

Setup (faction choice → planet placement → base placement → z-axis routes → starting forces) →
Planning → Execution (including a Research order start-to-finish, and ordinary Build orders) →
Regrouping (Lose/Gain resource cards, retrieve workers, gain conquest points,
`CHECK_NORMAL_VICTORY`/`CHECK_SPECIAL_VICTORY`, Step 8 `PLAY_EVENT_CARDS`, discard combat cards) →
a second Planning/Execution/Regrouping cycle → **`GAME_OVER`** (`player1` won on conquest points,
confirmed via `GET /api/view`: `"stack":[{"@kind":"GameOverFrame","kind":"END_GAME","winners":["player1"]}]`,
`player1.conquestPoints: 7`).

133 driver steps in total (69 in the first pass + up to step 133 in the continuation), zero unexpected
4xx/5xx anywhere in the whole run except the deliberately-malformed probes in §3d/§4 below. Full
transcript: `/home/user/.claude/jobs/42c7ff18/tmp/logs/drive.log` and `drive2.log`.

**Observation, not a defect (out of scope for this task's checklist, noted for completeness):**
`GET /api/status.round` stayed at `1` through both Planning/Execution/Regrouping cycles in this run —
the game reached `GAME_OVER` without the round counter ever incrementing to `2`, even though a full
Regrouping cycle (including `RegroupingStepAdvanced` through all its steps) had visibly completed once
already. This may be correct (round-increment could be gated on an event that never fired because
`CHECK_NORMAL_VICTORY`/`CHECK_SPECIAL_VICTORY` ended the game first) or may not be — I did not
investigate further because it is not one of this task's checks and this task is read/run, not
refactor. Flagging so it isn't silently missed.

**PASS** (real game reached and driven to completion; both seats exercised).

## 3. The specific checks (doc 00 §3)

### 3a. M10 — `PassResearchStep`

Submitted repeatedly, always `200`, never `400`/`500`. First occurrence:

```
POST /api/commands  (player1)
{"@type":"PassResearchStep","player":"player1","order":{"owner":"player1","type":"RESEARCH","special":false,"index":0}}

-> 200
{"apiVersion":1,"events":[{"seq":84,"event":{"@kind":"ResearchStepAdvanced","owner":"player1","step":"TECHNOLOGY"}}]}
```

and again, closing the order and dropping the flow into Regrouping:

```
{"@type":"PassResearchStep","player":"player1","order":{"owner":"player1","type":"RESEARCH","special":false,"index":0}}
-> 200
{"apiVersion":1,"events":[{"seq":85,"event":{"@kind":"OrderReturned","owner":"player1","planet":"chau_sara"}},
 {"seq":86,"event":{"@kind":"RegroupingPhaseBegan","pendingStrategyChoices":[]}}, ... ]}
```

`PassResearchStep` was submitted and accepted (200) at least 6 more times across both seats over the
rest of the run (drive.log/drive2.log, `grep PassResearchStep`).

**PASS.**

### 3b. M11 — `PlayEventCard` with a `GainUnitsChoice` resolution (the `IdCodec` PVector/PSet fix)

Offered verbatim by `GET /api/legal-commands` at Regrouping Step 8, and submitted verbatim:

```
POST /api/commands  (player1)
{"@type":"PlayEventCard","player":"player1","cards":[20],
 "resolutions":[{"key":20,"value":{"@kind":"GainUnitsChoice","optionIndex":0,"planet":"chau_sara","areaIndex":1}}]}

-> 200
{"apiVersion":1,"events":[
  {"seq":98,"event":{"@kind":"EventCardExecuted","player":"player1","card":20,"resultLocation":{"@kind":"Discarded"}}},
  {"seq":99,"event":{"@kind":"UnitsGrantedByEventCard","player":"player1","card":20,
     "units":[{"type":"terran_marine","index":0},{"type":"terran_marine","index":1}],
     "planet":"chau_sara","areaIndex":1}},
  {"seq":100,"event":{"@kind":"EventCardsDiscardedUnexecuted","player":"player1","cards":[18,21]}}
]}
```

`cards` here is exactly the field the doc calls out as the first inbound `PVector<EventCardId>`, and
`resolutions[].value` is the nested `EventCardResolution` sealed union. **This is the exact code path
that, before the `IdCodec` fix, threw `IllegalArgumentException` at the canonical-constructor call and
surfaced as a `500`.** It returned a clean `200` with real game-state events (`UnitsGrantedByEventCard`
naming the real destination planet/area), confirming the fix.

A second, independent `PlayEventCard`-with-resolution submission later in the run also returned `200`
(driver2.log step 94–95, 132), and the zero-component `GainConquestPointChoice`/other resolution
variants round-tripped through the same generic sealed-union path without incident (no 500 anywhere in
either run).

**PASS.**

### 3c. `RevealOrder(player, planet)` re-shape — highest-value check

`GET /api/legal-commands` was observed offering `RevealOrder` entries **12 separate times** across the
run (every reveal step, both seats). Every single one has exactly the field list `{@type, player,
planet}` — **no `order` field, ever**:

```
{"@type":"RevealOrder","player":"player2","planet":"chau_sara"}
{"@type":"RevealOrder","player":"player1","planet":"chau_sara"}
{"@type":"RevealOrder","player":"player2","planet":"dylar_iv"}
{"@type":"RevealOrder","player":"player1","planet":"chau_sara"}
... (8 more, same shape, `grep RevealOrder drive.log`)
```

Each was submitted verbatim and accepted:

```
POST /api/commands  (player2)
{"@type":"RevealOrder","player":"player2","planet":"chau_sara"}
-> 200
{"apiVersion":1,"events":[{"seq":47,"event":{"@kind":"OrderRevealed","owner":"player2","type":"BUILD","planet":"chau_sara","special":false}}]}
```

As an extra, deliberate negative-control (also answers doc 00 §3/§4's "strict codec" question): I hand
-built the **old** shape — `{"@type":"RevealOrder","player":"player1","order":{...}}` — and submitted
it directly:

```
$ curl -X POST -H "Authorization: Bearer $P1" -H "Content-Type: application/json" \
  -d '{"@type":"RevealOrder","player":"player1","order":{"owner":"player1","type":"BUILD","special":false,"index":1}}' \
  http://localhost:7099/api/commands
{"apiVersion":1,"error":"unexpected field \"order\" for RevealOrder"}
HTTP 400
```

This confirms both halves at once: the new two-field shape works, and the old shape (an `order` field)
is explicitly rejected — the codec did not silently keep accepting the pre-`bf6039b` wire shape.

**PASS — this is the check the task called highest-value, and it is unambiguous: field list is exactly
`player`+`planet`, real submissions accepted, old shape explicitly rejected.**

### 3d. `GET /legal-commands` payload size (doc 00 §4)

Measured live, at every step of the second driver pass, tracking response byte size and
`PlayEventCard` count. Full per-step numbers: `/home/user/.claude/jobs/42c7ff18/tmp/logs/drive2.log`.

**Largest single response observed in this run:**

| Metric | Value |
|---|---|
| Array length (`commands.length`) | **40** |
| Response byte size | **6,260 bytes** |
| `PlayEventCard` entries within it | **39** (+ 1 `DeclineEventCards`) |
| Game state at that point | round 1, `REGROUPING` (Step 8, `PLAY_EVENT_CARDS`), player1 |

Saved verbatim: `/home/user/.claude/jobs/42c7ff18/tmp/logs/biggest-legal-commands.json`. Two sample
entries from it:

```json
{"@type":"PlayEventCard","player":"player1","cards":[33],
 "resolutions":[{"key":33,"value":{"@kind":"GainUnitsChoice","optionIndex":0,"planet":"chau_sara","areaIndex":2}}]}
{"@type":"PlayEventCard","player":"player1","cards":[33],
 "resolutions":[{"key":33,"value":{"@kind":"GainUnitsChoice","optionIndex":0,"planet":"dylar_iv","areaIndex":2}}]}
```

Other REGROUPING/PLAY_EVENT_CARDS observations across the run: 23 commands/3,744 bytes/22
`PlayEventCard` (drive2 step 94), 2 commands/303 bytes (step 95), 1 command/158 bytes (step 132) — size
varies a lot step to step depending on how many revealed cards + candidate destinations exist at that
instant. The largest non-event-card state seen was 24 commands/4,402 bytes during a `PassResearchStep`
-heavy `TECHNOLOGY` step (no `PlayEventCard` entries there at all).

**Correction to the static prediction, with an important caveat:** doc 00 §4 predicted "thousands" of
`PlayEventCard` entries on a mid-game board (12 planets, 2–4 areas each, more units/resource cards in
play). What was actually observed — **tens, not thousands** — is far below that. **But this game never
reached a genuine mid-game board**: it hit `GAME_OVER` during round 1 (see the round-counter
observation in §2), with only 1–2 planets settled per player and a small hand. The combinatorics the
doc worries about (`relocateUnitsChoices` over every subset of one area's units × every friendly-or
-empty area in the galaxy; `gainUnitsChoices` over every OR-branch × every area) scale with *board
development*, which this short run never produced. **So: the "thousands" prediction is not confirmed,
but it is also not disproven** — this measurement only rules out "already thousands in round 1", which
nobody claimed. A true mid/late-game measurement (many planets held, several units per area, several
cards in hand) remains unmeasured. The console's 200-item cap and lazy grouping are not shown to be
either sufficient or excessive by this data point; treat this as a partial, early-game data point, not
a final answer to doc 00 §4.

## 4. Bonus checks (time allowed)

**`PlaceOrder` round-trips its `special` field:** every `PlaceOrder` offered by `legal-commands` and
submitted in this run carried `"special":false` and was accepted `200` (e.g.
`{"@type":"PlaceOrder","player":"player1","type":"RESEARCH","planet":"chau_sara","special":false}` →
`200`, `OrderPlaced`). **PASS** for the round-trip itself. **Not verified:** `special:true` — this run
never reached a state offering a special order (needs an R&D module, which this short game never
built), so the discount branch specifically was not exercised. Flagged as unverified, not claimed.

**A deliberately wrong field list is rejected with `400`, not silently accepted (codec strictness):**
tried three independent malformations, all `400` with a specific, actionable error naming the exact
field:

```
# extra field
POST {"@type":"PassBuildStep","player":"player1","order":{...},"bogusExtraField":"nope"}
-> 400 {"apiVersion":1,"error":"unexpected field \"bogusExtraField\" for PassBuildStep"}

# missing required field
POST {"@type":"PassResearchStep","order":{...}}          # player omitted
-> 400 {"apiVersion":1,"error":"missing field \"player\" for PassResearchStep"}

# wrong field name (old RevealOrder shape, see §3c)
POST {"@type":"RevealOrder","player":"player1","order":{...}}
-> 400 {"apiVersion":1,"error":"unexpected field \"order\" for RevealOrder"}
```

**PASS.**

## What remains unverified

- **`special:true` / `useSpecialDiscount:true`** on `PlaceOrder`/`BuildWorkers`/etc. — the driven game
  never built an R&D module, so a special order was never offered. The field round-trips at `false`;
  `true` is untested.
- **A genuine mid/late-game `legal-commands` payload measurement.** This run's biggest observation (40
  commands / 6,260 bytes / 39 `PlayEventCard`) is from round 1, not a developed board. Doc 00 §4's
  "thousands" concern is neither confirmed nor refuted by this run — see the caveat in §3d.
- **Round-counter behavior**: `GET /api/status.round` never advanced past `1` even after a full
  Regrouping cycle completed once. Not one of this task's checks; flagged as an observation only, not
  investigated further, not fixed (out of scope for a read/run verification task; see §2).
- Everything in doc 06's full acceptance checklist beyond doc 00 §3/§4 (e.g. `PurchaseTechnology` with
  an edited payment, `ModuleSpaceExhausted`, Strategy cards, Preemptive/Double-Time/Adaptive Strategy,
  the console/browser UI checks, camera, build overlay) — **not attempted**, out of scope for this
  server-focused live-verification pass, which targeted specifically doc 00 §3/§4.
- No defects requiring a code fix were found during this run. The one anomaly noted (§2, round counter)
  was **not** fixed — it is out of scope for this task and wasn't confirmed to be a bug rather than
  intended behavior.

## Artifacts

- Driver scripts: `/home/user/.claude/jobs/42c7ff18/tmp/driver.mjs`, `driver2.mjs`
- Full transcripts: `/home/user/.claude/jobs/42c7ff18/tmp/logs/drive.log`, `drive2.log`
- Server build/test/run logs: `/home/user/.claude/jobs/42c7ff18/tmp/logs/compile.log`, `test.log`,
  `bqdt7btsz.output` (server stdout)
- Largest `legal-commands` response captured verbatim:
  `/home/user/.claude/jobs/42c7ff18/tmp/logs/biggest-legal-commands.json`

None of the above scratch files were written under `server/`, `ui-console/`, `rulesEngine/`, or
`ui-browser/` — only this report is committed.
