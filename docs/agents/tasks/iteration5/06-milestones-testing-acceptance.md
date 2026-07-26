# 06 — Milestones, testing, acceptance

## 0. Measure the baseline before writing a line

Prior iterations shipped with stale numbers copied out of `docs/design/summarization.md`. Run
these first and record the real output in the PR description:

```bash
cd ui-console && npm ci && npm run build && npm test        # file/test counts; drift alarm status
cd ../ui-browser && npm ci && npm run build && npm run lint && npm test
cd ../server && ./gradlew compileTestJava test              # current, pre-re-pin
```

Expected at plan time (2026-07-26), unverified counts aside:

- `ui-console`'s `wireManifest.test.ts` is **red** — it names the 17 missing commands, 32 missing
  events, 22 missing rejections and the 7 field-list mismatches. That red is Stream 1's to-do list;
  copy it verbatim into the PR.
- `ui-browser` is green (it consumes `core`'s current types; nothing forces it to know the engine
  moved).
- `summarization.md` claims 96 files / 1614 tests for `ui-browser` — Iteration 4's landing figure,
  not re-measured since. Where it disagrees with the run, **the run wins**.

## 1. Milestones

Each is a landable, green commit. Do not batch.

| M | Scope | Doc | Done when |
|---|---|---|---|
| **M0** | Server: `.engine-ref` re-pin, +17 codec registry lines, the PCollections `IdCodec` fix, server api-reference | [00](./00-prerequisites-server-and-engine-pin.md) | `./gradlew test` green; a `PassResearchStep` and a `PlayEventCard`-with-resolution both accepted by a running server |
| **M1** | The wire mirror: commands/events/rejections/frames/enums/catalog + barrel | [01](./01-wire-contract-catchup.md) | drift alarm green at 65/115/118; both repos build |
| **M2** | M10 command layer: 4 specs, 6 changed specs, labels, cost hints, composer, TUI banner | [02](./02-research-modules-buildings-special-orders.md) | a Research order playable start-to-finish from the TUI menu |
| **M3** | M11 ordinary commands: the 13 specs, `recoverableCardChoices`, labels | [03](./03-event-card-effects.md) §2 | Strategy / Preemptive / Double Time / Adaptive all reachable as menu leaves |
| **M4** | `PlayEventCard` reshape + collapse + `resolutionEditor.ts` | [03](./03-event-card-effects.md) §3–§7 | a unit-gift card executed with a chosen destination, from the menu |
| **M5** | Narration, rejections, screens, fixtures | [04](./04-screens-narration-and-rejections.md) | exhaustiveness tests green; new screens render against the new fixtures |
| **M6** | The browser panel: `ResolutionEditor`, wiring, tabs, docs | [05](./05-ui-browser-console-panel.md) | full Step-8 flow driven from the panel; screenshot committed |
| **M7** | Live defects B1 (area indexing) + B4 (console refresh) | [07](./07-live-defects.md) | a unit renders and drops in the wedge the server named; the menu opens itself on your turn and returns to root after a send |
| **M8** | Live defects B3 (retreat planet level), B2 (reveal chooser honesty + engine request), B5 (parking modal × / Clear) | [07](./07-live-defects.md) | a cross-route retreat shows planet names; the chooser no longer implies planet scope; the `RevealOrder` engine change is filed; × and Clear sit side by side |
| **M9** | Right-drag camera rotation | [08](./08-camera-rotation.md) | orbit works at any azimuth with pan/zoom/drag/drop intact; screenshot committed |
| **M10** | Build overlay step flow: Next step → Buildings/Modules → Base | [09](./09-build-overlay-step-flow.md) | all three pages driven by `BuildFrame.step`; a building, a module and a base each purchased by drag against a real server; screenshots committed |

M1 gates M2–M6. M2/M3 and M5 can run in parallel after M1. M4 needs M3. M6 needs M4 + M5.
**M0 gates every *live* acceptance check** but not the code: M1–M5 are testable against fixtures
without it. Do not let M0 block the start.

**M7 is not sequenced after M6 — it should land first.** It gates nothing formally, but B1 puts
units in the wrong wedge and B4 makes the console look hung, so every live acceptance check in
M0–M6 is harder to trust until both are fixed. M8 and M9 are genuinely independent and can land
whenever. M9 touches no file any other milestone touches.

**M10 is last by dependency, not by importance.** It submits two commands whose field lists change
in M1/M2 and whose server-side decoding needs M0, and its Base page drops into a planet area, which
M7's B1 fixes. Sequence it after **M0, M1, M2 and M7**.

## 2. Test bar

### 2.1 Both repos, always

```bash
# ui-console
npm run build && npm test

# ui-browser  (rebuild ui-console FIRST — the file: dependency resolves dist/core/)
npm run build && npm run lint && npm test
```

### 2.2 What each stream must add, not just keep green

| Stream | Required new coverage |
|---|---|
| 1 | drift alarm green both directions; the un-alarmed frame/enum/catalog additions each exercised by at least one fixture-based test |
| 2 | `serialize.test.ts` goldens for `PurchaseTechnology` and `PlaceOrder{special:true}`; `buildCostOf` for a technology; the discount hint's either-or wording |
| 3 | `grouping.test.ts` for the list-valued `cards` key, the collapse, and the *no*-collapse single-candidate case; `resolutionEditor.test.ts` one test per model kind incl. the `null` and no-fields wire shapes; a golden for a two-card, two-resolution `PlayEventCard` |
| 4 | exhaustiveness at 115/118; the three **changed** formatters; `describeEffect` per variant + fallback; screens against a new Regrouping-Step-8 fixture |
| 5 | `screenBuilders`/`screenSelection`/`contextBanner` extensions; `importBoundary.test.ts` still green |
| 6 | `areas.test.ts` asserting the clockwise convention *by meaning*, not by coordinate literals; `grouping.test.ts` + `labels.test.ts` for the retreat route level; a pure `shouldAutoRefresh(screen, lastSeq, builtAtSeq)` helper with its own test |
| 7 | pure azimuth math tests — azimuth 0 is today's vector, ±π/2 swaps X/Z with the right sign, **the Y component is invariant under every azimuth** (that assertion is "the tilt never changes"), and `rotateBy` wraps |

### 2.3 The property this codebase relies on, restated

Every command the console offers came from `legal-commands`; every command it *sends* is either
that command verbatim or a user edit of it. There is **no client-side rulebook** — no legality
check, no cost validation, no "can I place a special order" arithmetic. If a reviewer sees a new
`if` that decides whether the server would accept something, that is the bug.

## 3. Live acceptance checklist

Against a real server (post-M0), two seats, hotseat, from a fresh game. Tick each in the PR:

**M10**
- [ ] Place a **normal** Research order; execute it; the mandatory Event draw narrates.
- [ ] `DrawResearchCombatCards`, then `PurchaseTechnology` with an edited (non-canonical) payment;
      the `TechnologyPurchased` line names the destination and the reshuffle.
- [ ] `PassResearchStep` at `COMBAT_CARDS`, then again at `TECHNOLOGY`, closing an ordinary order.
- [ ] With ≥1 R&D module: place a **special** order; the menu shows the normal/special drill level.
- [ ] A special Build order using `useSpecialDiscount`; the two sibling leaves are distinguishable.
- [ ] A special Research order reaching `SPECIAL_CAPABILITY`; both branches offered, `PassResearchStep`
      refused there with `WrongResearchStep` and the message explains it's mandatory.
- [ ] Purchase a module until `ModuleSpaceExhausted`; the message names the limit.
- [ ] Attempt a wrong-race upgrade; `WrongRaceUpgrade` names both races.

**M11**
- [ ] Regrouping Step 8 with a **no-resolution** card: plain leaf, no editor, executes.
- [ ] With a **unit-gift** card: collapsed leaf → editor → branch + destination → units land, and
      `UnitsGrantedByEventCard` narrates with the real planet/area.
- [ ] With a **Strategy** card: the pre-Step-1 choice appears (`pendingStrategyChoices` non-empty),
      `UseIndustrialStrategy` pays, `StrategyChoiceResolved` closes it; a second Strategy card
      supersedes the first and `StrategyCardSuperseded` narrates.
- [ ] `DeclineStrategyChoice` path.
- [ ] A **Preemptive Action** at Planning open: `PlaceOrder` is refused with
      `PreemptiveActionChoicePending` until the roster clears.
- [ ] **Double Time** between `RevealOrder` and `ExecuteOrder`; workers return to available.
- [ ] **Adaptive Strategy** in a battle: two candidates drawn (own view names them, the opponent's
      does not), one chosen.
- [ ] A **deliberately illegal** resolution → `IllegalEventCardResolution` renders with the new
      message and the rule id, and the editor stays open for a retry (the `reject-editable` path).

**Live defects (doc 07)**
- [ ] On a 4-area planet, a unit the `player` screen reports in area 2 renders in the **bottom-right**
      wedge and area 3 in the **bottom-left**; dragging into each submits that same index (check the
      accepted command in the Log, not just the render).
- [ ] 2- and 3-area layouts re-checked against the printed tiles and either confirmed or fixed.
- [ ] Retreating across a route shows a **planet-named** first menu level; staying put reads
      `stay on <planet>`.
- [ ] Clicking one order stack with two revealable orders shows a chooser that says plainly it lists
      *all* of your face-down orders — and the known limitation is filed.
- [ ] Sitting on "Nothing to do", the Actions menu comes alive by itself when your turn arrives,
      untouched.
- [ ] Passing a build step returns to the **root** of the Actions menu, not the sub-level.
- [ ] In the Build overlay's Parking Space modal, the close `×` and `Clear` sit side by side on one
      line, neither clipped; the Building / Resource summary / Resource detail modals are visually
      unchanged (the `Modal.css` custom-property extraction is meant to be pixel-identical).

**Build overlay step flow (doc 09)**
- [ ] The overlay opens on the page matching `BuildFrame.step` — including a frame that opens
      straight at `UPGRADES` because you hold no base on the active planet (`BLD-BG-070`).
- [ ] Next step passes, clears the parking space, the cart **and** the staged workers.
- [ ] The Buildings section lists only levels the engine currently offers — a track at max level
      shows nothing; a full module space shows no modules; another race's upgrades never appear.
- [ ] Drag a building out over the map → purchased, paid from staged workers, `BuildingPurchased`
      narrates. Repeat for a module.
- [ ] Drag one out over the Resources modal → snaps back, nothing spent.
- [ ] After the upgrades pass: the Base page appears when `BuildBase` is offered and the overlay
      closes when it is not — verified in **both** directions, on two different planets.
- [ ] Drag the base into an area → built there (check the area, post-B1).
- [ ] The final Next step closes the order and the overlay.

**Camera (doc 08)**
- [ ] Right-drag orbits; the horizon/tilt is visibly unchanged at every azimuth.
- [ ] At ~90° and ~180°: pan still tracks the grabbed point, zoom still homes on the cursor, a unit
      drag still drops in the wedge under the pointer, and a parking→map placement still lands.
- [ ] Right-drag starting **on an order stack** rotates (it must not be swallowed by that mesh's
      `stopPropagation`), and no browser context menu appears over the canvas.
- [ ] Left-drag on a token still drags the token; right-drag never does.

**Redaction (do this as a two-seat check, both directions)**
- [ ] Another player's `DrawnUnread` cards appear only as a count, never a name — in the feed, the
      `eventcards` screen, and the menu.
- [ ] Your **own** `DrawnUnread` cards are also nameless until Step 8.
- [ ] Play-area cards are named for everyone (correct — they are public), including in
      Saboteur/Informant's target list.
- [ ] An opponent's Adaptive Strategy candidates are not named in your feed.

## 4. Rollback / partial-landing story

If M4 (the resolution editor) proves bigger than budgeted, the honest partial landing is:
**M0–M3 + M5**, with `PlayEventCard` restricted to the cards whose candidate list is a single
command (every Strategy, battle-modifier, and marker design — a majority of the 37). Those become
plain leaves and work fully. The resolution-bearing designs then show a collapsed leaf whose editor
is not built; **make that leaf say so** (`— resolution editor not implemented, use \`compose
PlayEventCard\``) rather than opening a broken editor. Record it in
`ui-design/10-known-limitations.md`. Do not ship a silently non-functional leaf.

## 5. Documentation updates that are part of "done"

- `ui-console/docs/design/05-command-layer.md` — 48 → 65, the new `research` phase, the new editor
  aspect, the extended collapse.
- `ui-console/docs/design/06-formatting-and-screens.md` — 83 → 115 formatters, 96 → 118 messages,
  the new screens.
- `ui-console/docs/design/08-drift-alarm.md` — the third run of the loop, and the un-alarmed
  frame/enum/catalog reconciliation done beside it.
- `ui-browser/docs/design/ui-design/11-console-panel.md` + `summarization.md` + `08-deviations.md`
  — per doc 05 §7.
- This directory: any deviation, written down where it happened, in the established form ("the code
  wins; here is the difference and why").

## 6. What this iteration deliberately leaves for Iteration 6

Write these into `ui-design/10-known-limitations.md` so they are tracked, not forgotten:

1. **No map/HUD surface for M10/M11.** A Research order cannot be placed or executed from the map;
   modules/buildings have no HUD panel; an Event card cannot be played from the map. Everything
   M10/M11 is console-only this iteration.
2. **No recursive resolution editor** (The End Draws Near → execute another card that itself needs
   a resolution) — doc 03 §7.4.
3. **`Ability` stays `unknown[]`** in the catalog mirror; only `EventCardEffect` is typed.
4. **The `legal-commands` payload size** for `PlayEventCard` is measured but not solved (doc 00 §4).
   If the measurement is bad, the fix is upstream and is its own piece of work.
5. **Brood War (M12) is not started** and nothing here should anticipate it — the `Ruleset` flag
   already exists on the wire and stays untouched.
6. **`RevealOrder` cannot be scoped to a clicked planet** until the engine names the planet instead
   of the `OrderId` (doc 07 §B2). The console ships an honest warning, not a guess.
7. **The camera tilt stays fixed.** Doc 08 adds azimuth only; a free-orbit camera (variable polar
   angle) was not asked for and is not built.
