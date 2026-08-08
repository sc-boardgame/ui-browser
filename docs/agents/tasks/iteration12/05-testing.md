# 05 — Testing

The suite this iteration inherits is large and green (230 files / 5476 tests) and it **shipped a
totally inert feature**. So this document leads with the reason, because it decides what the new
tests must look like.

---

## 1. The lesson the last defect taught, stated as a testing rule

`EventCardOptionsRow.test.tsx` drove every button with `HTMLElement.click()`. The defect lived
entirely in the event that call does *not* dispatch: the tray's click-away fires on `pointerdown`,
clears the selection, unmounts the row, and the `click` then lands on nothing. Fully green suite,
completely dead button.

> **Rule: a gesture is tested as a gesture.** Any test whose subject is *"the player presses this"*
> dispatches a real `pointerdown` before the click, and asserts on **both** the submit **and** the
> survival of the element. `src/hud/event/EventCardTray.execute.test.tsx` is the template; a future
> "simplification" of those dispatches back to `.click()` re-opens the defect and silences its own
> alarm.

Its sibling rule, from the combat card-outline defect: **pin the property that can actually break.**
A test asserting an outline and a card share a *width* stayed green through them disagreeing about
*orientation*. Applied here: a test asserting "a depletion marker renders for a depleted area" stays
green through a fully-inverted asset. Assert the **rotation constant per state**.

---

## 2. Per-milestone test bar

### M0 — depletion marker

| Test | Asserts |
|---|---|
| `depletionMarkerGeometry.test.ts` | `depletionMarkerPosition` arithmetic; the offset actually displaces from the centroid; **`depletionMarkerRotationX('PARTIALLY_DEPLETED') !== depletionMarkerRotationX('FULLY_DEPLETED')`** — the two states can never converge on one face (H5) |
| `projectView.test.ts` (extend) | `PlanetArea.depletion` is the wire `Planet.depletion[index]` verbatim, for a planet the viewer holds **no** resource card on — the whole point is that it is a global board fact, not owner-scoped |
| `projectView.test.ts` (extend) | absent wire cell ⇒ `undefined`, **never** `'NONE'` guessed into existence |
| `Planet` render test | one marker per non-`NONE` area; **zero nodes** for an all-`NONE` planet (the ordinary board stays byte-identical) |
| `prep-assets` manifest test | both new asset entries resolve to files that exist on disk — the `technologyArtManifest` exhaustiveness test is the precedent |

**Not testable here, and must be done by looking:** which face is yellow. §3.5 of
[`03-new-surfaces.md`](./03-new-surfaces.md).

### M1 — the targeting layer

| Test | Asserts |
|---|---|
| **every pre-existing `eventCardPlay.test.ts` case passes UNMODIFIED** | the proof-of-faithful-extraction idiom, and the reason `WIRED_TARGET_KINDS` starts empty. **This is M1's acceptance criterion** |
| `eventCardTargets.test.ts` — one case per **all 13** `@kind`s | the projection table, exhaustively. A 13-case switch deserves a 13-case test |
| `eventCardTargets.test.ts` — negative | an unrecognised `@kind` returns **`null`**, not `[]`. Paired with a named comment tying it to `needsResolution(undefined) === false`, the polarity inversion this mirrors |
| `eventCardTargets.test.ts` — abstention | `UndepleteAreaChoice{area: null}` and `DepleteAreasChoice{areas: []}` both project to `{kind:'none'}`, i.e. a **button**, not a missing target |
| `eventCardPlay.test.ts` — identity | every command reachable from a `target` plan is `toBe`-identical to an element of the input `legal`. The whole-taxonomy loop already exists; extend it to the new shape |
| `eventCardPlay.test.ts` — gating | with `'area'` **not** in `WIRED_TARGET_KINDS`, Refinery Bombardement still returns `pick`; with it in, `target`. One test, both directions |
| `importBoundary.test.ts` (extend) | the three new rows in [`02-architecture.md`](./02-architecture.md) §6 — `eventCardTargets.ts` imports no React/store; `eventCardComposeStore.ts` imports no `sc-console/core` |
| `EventCardTray` test | selecting a board-target card sets `trayHidden`; selecting a bucket-A card does **not** |

### M2 / M3 — area and route targeting

| Test | Asserts |
|---|---|
| highlight ≡ acceptance | for a seeded `legal`, the set of areas/routes that highlight is **exactly** the set the click handler accepts. Compare the two sets directly, not each against a fixture — this is the one-function property |
| click → submit | a click on an accepted target submits the offered command by `toBe` identity |
| click → no submit | a click on a **non**-accepted area/route submits nothing and does not clear the selection |
| `stopPropagation` | both `onPointerDown` and `onClick` stop propagation, `onClick` as its first statement (H4). Three existing files have this exact test — copy one |
| mock mode | with no seat connected, zero handlers attached; the board is byte-identical |

### M4 — the multi-area composer

| Test | Asserts |
|---|---|
| `compose.max` source | derived from the catalog def's `maxAreas`, **not** from the candidate count. Seed a `legal` with fewer candidates than `maxAreas` and assert `max` still equals the printed number (H6) |
| accumulate + toggle | clicking an area adds it; clicking it again removes it; the Confirm row is disabled below `min` |
| the substitution | the submitted command is the offered one with **only** its `areas` field replaced — assert every other field is `toBe`-identical to the carrier's |
| clear-down | a selection change or a phase close empties `picked` |

### M5 / M6 — the card surfaces

| Test | Asserts |
|---|---|
| **the six-location redaction fixture** | one card seeded at each of the six `EventCardLocation` variants, two seats. Seat 1's view of seat 2 contains the `InPlayArea` card and **none** of the other five — in particular not `Revealed(p2)` and not `DrawnUnread(p2)`. This is iteration 11's M1 test one player over, and it is the one a careless filter fails |
| M6 exclusivity | a common-area card appears in `eventCardsInCommonPlay` and **not** in `localPlayer.eventCardsInPlay` (H8) |
| M6 empty gate | zero common cards ⇒ the component renders `null`, not an empty box |
| M5 dimming | an in-play card that is **not** a legal target still renders, `aria-disabled`, non-clickable — honest degradation, not omission |
| M5 gesture | **a real `pointerdown` + `click`** on a target card submits, and the picker survives the `pointerdown` (H1) |

### M7 — Surprise Assault

| Test | Asserts |
|---|---|
| matcher disjointness | `matchRelocateUnitsDrop` returns candidates only for its own `@type`; the four existing matchers are unaffected by seeding a `RelocateUnitsChoice` into `legal` |
| accumulate ≤2 | two units compose one command; a third is refused by the composer, **not** by a client-side rule about the game |

### M8 / M9 / M10 — branch and transports

| Test | Asserts |
|---|---|
| branch derivation | a card whose candidates project to two target kinds yields `{kind:'branch'}` with one row per kind; a card with one kind never does |
| branch does not submit | pressing a branch row sets `compose.branch` and sends **nothing**. Assert `submit` was not called |
| M9 reuse | the transport→route accept predicate answers identically to the shipped Setup one for the same `legal` shape — the point of reusing it |
| M10 drag gate | `routeMarkerDraggable()` is `true` **only** during an active `transportMoves` session, and `false` again the moment the selection clears |

---

## 3. The load-bearing assertions

If time is short, these are the ones that must exist. Each pins something whose failure is silent:

1. **Highlight set ≡ acceptance set** (M2, M3, M9) — the one-function property. Everything else about
   targeting is cosmetic if these can disagree.
2. **`toBe`, not `toEqual`, on every submitted command** — distinguishes "selected from `legal`" from
   "constructed and coincidentally right".
3. **Real `pointerdown` before every button/card press** (M1, M4, M5, M8) — the defect class this
   iteration starts from.
4. **The six-location redaction fixture** (M5) — the only test that catches a one-character filter
   mistake that leaks a hidden card.
5. **`compose.max` from the def, not from `legal`** (M4, M7, M10) — the non-exhaustive-candidates
   trap, restated as an assertion.
6. **Unknown `@kind` ⇒ `null` ⇒ `unsupported`** (M1) — the fail-safe polarity.
7. **`depletionMarkerRotationX` differs per state** (M0) — the inverted-asset trap.

---

## 4. Grep list

Run before declaring done; each should return exactly what the plan says it should:

```
rg "data-event-card-surface" src/              # every selection-driven surface root, and nothing else
rg "\.click\(\)" src/hud/event src/live/hud    # any gesture test still faking a press
rg "WIRED_TARGET_KINDS" src/                   # one definition, one read site
rg "eventCardsInPlay|eventCardsInCommonPlay" src/live/projection/projectView.ts
rg "maxAreas" src/live/                        # only in the compose derivation, never near `legal`
rg "DoubleSide" src/scene/map/tokens/          # must not appear in the new marker
```

---

## 5. The live-verification script

**Run it. Iteration 11 did not, by instruction, and this repo has a three-iteration history
(4, 7, 8) of live checks catching what a fully-green suite could not.** Two items in this plan are
*only* verifiable this way.

Against a real server, two seats, reaching Regrouping Step 8:

1. **M0** — deplete an area partially: the marker appears **beside** the base in that area, in
   **yellow**. Deplete it fully: it turns **red**. *(If reversed — one rotation constant, §3.5.)*
2. **M0** — an area with no base still shows its marker at the right offset, not floating off-wedge.
3. **M3** — select Stellar Maelstrom: the tray hides, routes highlight, a click on a route
   destroys its transports. **Check the pick radius is comfortable** — this is the one thing a unit
   test cannot judge.
4. **M2** — select Refinery Bombardement: areas highlight; the depletion marker from (1) makes it
   obvious which areas are already spent.
5. **M4** — select Refinery Sabotage: pick two areas, Confirm. Then repeat picking **one** and
   confirming — the optional case.
6. **M5** — select Saboteur: the opponents' cards appear with the opponent's name above them; a
   non-target card is visibly dimmed; clicking a target discards it.
7. **M6** — play The End Draws Near: the card appears top-left and **not** in the bottom strip.
8. **M8/M9/M10** — select Emergency Rerouting: two branch buttons appear. *Gain* → the staging area
   opens with a transport, drag it to a route. *Move* → drag an existing transport to another route,
   twice, Confirm.
9. **Cancel** from every targeting mode returns to the tray with the cards visible.
10. **A bucket-A card is untouched**: select Stalling Tactic, one button, one click, done.

Record the outcome in an `acceptance-report.md` beside this file, naming what was checked and what
was not — iteration 7's is the format.
