# Iteration 5 — catching both consoles up to engine **M10 + M11**

The rules engine finished two whole milestones since either console last looked at it:

- **M10** — Research orders, technologies, modules, buildings, **special orders** (`SPO-BG-*`).
- **M11** — **Event-card effects**: 37 designs with real mechanical text, in six sub-milestones
  (M11.1 battle modifiers → M11.6 Planning-phase / cross-player / recursive cards).

With M11.6 closed the engine calls the **base game feature-complete**. Neither
[`ui-console`](../../../../../ui-console) nor `ui-browser`'s console panel can express any of it:
17 commands are missing outright, 7 existing commands changed shape, 32 events narrate as
`«Kind» {json}`, and 22 rejections render as raw fields.

Alongside that, the iteration carries **five defects found in live play** (doc 07) and **one new map
feature** — right-drag camera rotation (doc 08). They are unrelated to M10/M11 and independently
landable; two of them (the 4-area index transposition and the console's failure to self-refresh)
obstruct live verification of everything else, so they go early.

This iteration closes that gap in **both** consoles. `ui-browser`'s console panel consumes
`sc-console/core` directly, so **most of the work lands in `ui-console/src/core/`** and reaches the
browser for free; only the panel-specific React surface (editors, screen keys, banner) needs its
own changes.

Everything here is measured against the repos as of **2026-07-26**, not recalled from the docs —
the docs disagree with the code in several places, and where they do, this plan states the measured
number and says so.

---

## 1. The measured gap

The engine ships a machine-generated wire manifest,
`rulesEngine/docs/data/wire-manifest.json`, and `ui-console` has a drift alarm
(`src/core/model/wireManifest.test.ts`) that diffs its own rosters against it. **That alarm is
currently red** if you run it against the sibling checkout:

| Roster | `ui-console` today | Engine today | Delta |
|---|---|---|---|
| Commands | 48 | **65** | **+17 new**, **+7 changed field lists** |
| Redacted events | 83 | **115** | **+32 new**, **+3 changed field lists** |
| Rejections | 96 | **118** | **+22 new**, 0 changed |
| Catalog `schemaVersion` | 16 (per `model/catalog.ts`'s header) | **31** | 5 new/changed catalog shapes |

Plus un-alarmed state-shape drift the manifest does **not** cover (it only reflects `Command`,
`RedactedEvent`, `Rejection`): a whole new `Frame.ResearchFrame`, three new fields on
`PlanningFrame`/`RegroupingFrame`, `BuildFrame.specialDiscountUsed`, three new `BattleFrame` fields,
and four new enums. Same class of hand-reconciliation the M9 catch-up needed (see
`ui-console/docs/design/08-drift-alarm.md`'s closing paragraph).

Full itemised tables: [`01-wire-contract-catchup.md`](./01-wire-contract-catchup.md).

## 2. The blocking prerequisite — the server is older than both consoles

`server/.engine-ref` pins engine revision **`d41ff8f`**, which predates M10.2. The server's
`CommandCodec.REGISTRY` is *hand-maintained* and holds exactly **48** entries; `CodecContractTest`
fails the build when the engine grows a variant it misses. So today the server **cannot decode a
single M10.2+ command** — it would answer `400` to every one of the 17.

Nothing in either console can be tested end-to-end until that moves. The outbound direction is
fine (`OutboundJson` is fully generic — new events/rejections/views serialise for free), and so is
`GET /catalog`; it is *only* inbound commands. There is also one genuine new decoder gap:
PCollections-typed command fields (`PVector<EventCardId> cards`, `PSet<CardId> cards`) which
`IdCodec` currently reconstructs as `ArrayList`/`LinkedHashSet` — a canonical-constructor type
mismatch, not a missing registry line.

Scoped, with the exact edit list, in
[`00-prerequisites-server-and-engine-pin.md`](./00-prerequisites-server-and-engine-pin.md). It is
**not** optional and it is **not** console work — treat it as Milestone 0, done by whoever owns
`server`, before Stream C can be verified against anything real.

## 3. The documents

| # | Doc | Covers |
|---|---|---|
| 00 | [`00-prerequisites-server-and-engine-pin.md`](./00-prerequisites-server-and-engine-pin.md) | Re-pin `.engine-ref`, +17 codec registry lines, the PCollections decode gap, server api-reference |
| 01 | [`01-wire-contract-catchup.md`](./01-wire-contract-catchup.md) | `ui-console/src/core/model/**` — commands, events, rejections, frames, enums, catalog; restoring the drift alarm to green |
| 02 | [`02-research-modules-buildings-special-orders.md`](./02-research-modules-buildings-special-orders.md) | **M10** in the command layer: `ResearchFrame` commands, `special` orders, `useSpecialDiscount`, cost hints |
| 03 | [`03-event-card-effects.md`](./03-event-card-effects.md) | **M11**: `PlayEventCard`'s `cards[]`/`resolutions{}`, the 13 `EventCardResolution` variants, a **new editor aspect**, the combinatorial-collapse problem |
| 04 | [`04-screens-narration-and-rejections.md`](./04-screens-narration-and-rejections.md) | 32 event formatters, 22 rejection messages, the screens (`player`/`hand`/`battle`/`board`) + two new ones |
| 05 | [`05-ui-browser-console-panel.md`](./05-ui-browser-console-panel.md) | The React panel: new editor components, `ScreenKey`, `contextBanner`, `screenSelection`, boundaries, tests |
| 06 | [`06-milestones-testing-acceptance.md`](./06-milestones-testing-acceptance.md) | Milestone sequence, test bar, acceptance checklist, live verification |
| 07 | [`07-live-defects.md`](./07-live-defects.md) | **Five defects from live play**: 4-area index transposition, the reveal-order chooser, retreat's missing planet level, the console not self-refreshing, the parking modal's × overlapping Clear |
| 08 | [`08-camera-rotation.md`](./08-camera-rotation.md) | **New feature**: right-drag orbits the camera (azimuth only — tilt stays fixed) |
| 09 | [`09-build-overlay-step-flow.md`](./09-build-overlay-step-flow.md) | **New feature**: the Build overlay becomes the Build order's three sub-steps — a Next-step button, then Buildings/Modules, then Base |
| 10 | [`10-event-feed-defects.md`](./10-event-feed-defects.md) | **Two more defects from live play**: the console log stopped receiving events, and was not cleared when a new game started — one root cause (the persisted feed keyed on `baseUrl`, never on `gameId`), with a matched before/after live browser run |

Read first, in this order: `rulesEngine/docs/api-reference.md` §3 (commands), §4 (rejections),
§5 (events), §8.2 (frames), §9 (catalog); then
`ui-console/docs/design/{05-command-layer,06-formatting-and-screens,08-drift-alarm}.md`; then this
repo's [`../../../design/summarization.md`](../../../design/summarization.md) and
[`ui-design/11-console-panel.md`](../../../design/ui-design/11-console-panel.md).

## 4. Streams and dependency order

```
S0 server re-pin ─────────────────────────────────────────────► (blocks all live verification)

S1 wire mirror (doc 01) ──┬──► S2 M10 command layer (doc 02) ──┐
                          │                                    ├──► S5 browser panel (doc 05)
                          ├──► S3 M11 event cards  (doc 03) ───┤
                          └──► S4 screens/narration (doc 04) ──┘

S6 live defects (doc 07) ─────────────────────────────────────► independent — land B1 + B4 EARLY
S7 camera rotation (doc 08) ──────────────────────────────────► independent, file-disjoint
S8 build step flow (doc 09) ──────────────────────────────────► after S0+S1+S2 (see below)
```

- **S1 must land first and alone.** Everything else imports its types. It is mechanical, large,
  and reviewable on its own; splitting it across the feature streams would produce three
  conflicting edits to the same four model files.
- **S2 and S3 are file-disjoint** after S1 (`catalogOfCommands.ts` entries aside — S2 adds the
  4 Research + 5 discount entries, S3 the 13 event-card entries; agree the insertion points up
  front, or land S2 then S3).
- **S4 is independent of S2/S3** (formatters and screens read the wire, not the command layer) and
  can run in parallel with either.
- **S5 depends on S3** for the new editor aspect only; its `ScreenKey`/banner half depends on S4.
- **S6 and S7 are independent of everything above** and of each other. Land **B1 (area indexing)
  and B4 (console refresh) first, before or alongside S1** — B1 means the map currently shows units
  in the wrong wedge and accepts drops into the wrong one, and B4 makes the console look hung,
  so both actively obstruct the live verification every other stream ends with. B3 touches
  `catalogOfCommands.ts`, which S2/S3 also edit — sequence it against them.
- **S6's B2 is not fully fixable in the console.** Its real fix is a small engine change; the
  console-side work is an honest warning plus a known-limitation entry. See doc 07 §B2.
- **S8 is the one new feature with a hard dependency.** It submits `PurchaseBuildingOrModule` and
  `BuildBase`, both of which gained a trailing `useSpecialDiscount` field in engine M10.4 — and the
  server codec rejects a missing *or* extra field with `400`. Land it after **S0 + S1 + S2**, and
  submit the offered command **verbatim** so the field list is never hand-built. See doc 09 §7.
- **S8 also depends on doc 07's B1.** Its Base page drops into a planet *area*; with the area
  indices transposed, the base lands in the wrong wedge. B1 first.

## 5. Scope boundaries — say these out loud rather than widening silently

- **The map and HUD are out of scope *for the M10/M11 catch-up* (S1–S5).** Those streams touch
  `ui-browser/src/console/**` and `ui-console/**` only — no new map gesture, no new projection
  field, no `gameStore` change. M10/M11 *do* imply future map work (a Research order has no map
  affordance at all; buildings/modules have no HUD surface), and that is deliberately
  **Iteration 6**, sketched in
  [`06-milestones-testing-acceptance.md`](./06-milestones-testing-acceptance.md) §6.
  - **S6, S7 and S8 are the deliberate exceptions.** S6 and S7 are narrow: doc 07's B1 is a single
    wrong table in `src/scene/map/areas.ts`, its B5 is two CSS rules in
    `src/hud/common/Modal.css` + `src/hud/build/BuildOverlay.css`, and doc 08's camera rotation is
    confined to `src/scene/{camera,controls,lib}` + one `sceneConstants.ts` value — none adds a
    gesture that issues a command, none touches `live/**` or `state/**`.
  - **S8 is the genuinely wide one**: it adds three real commands to the map/HUD side
    (`PurchaseBuildingOrModule`, `BuildBase`, `PassBuildStep`) and touches `hud/build/**`,
    `state/placementStore.ts`, `live/{commandBridge,liveGestures}.ts` and `scripts/prep-assets.mjs`.
    It is the one stream that must be read against
    [`../../../ui-element-hookup-guide.md`](../../../ui-element-hookup-guide.md) end to end before
    a line is written. It is *not* a licence to widen S1–S5.
  - One exception to check, not to change: `src/live/projection/projectView.ts` reads the wire
    `PlayerView`. Confirm a `ResearchFrame` on the stack doesn't throw there; if it does, the fix
    is a defensive default, not a projection feature.
- **No client-side rulebook. Still.** Every affordance comes from a matching entry in
  `legal-commands`. The console never decides whether a special order is placeable, whether a
  module space is free, or whether an Event-card resolution is legal — it offers what the server
  offered, lets the user deviate via editors, and renders the rejection.
- **No second wire mirror in `ui-browser`.** The `importBoundary.test.ts` rule stands:
  `src/console/**` imports `sc-console/core` and nothing else from the sibling. Every new wire type
  is declared once, in `ui-console/src/core/model/**`, and re-exported through the barrel.
- **Catalog content is not this iteration's problem.** `EventCardDef.effects`/`abilities`/`strategy`
  and `SpecialVictoryObjective` get *typed* here and rendered where cheap; deciding how to *display*
  a typed `EventCardEffect` beautifully is a rendering nicety, not a blocker (see doc 04 §5).

## 6. The one genuinely hard design problem

`legalCommands` enumerates `PlayEventCard` as a **cross product**: every held revealed card ×
every candidate `EventCardResolution` for it (× every legal 2-card pair when Versatile Strategy
raises the execution limit). For Surprise Assault that is *every subset of one area's units up to
`maxUnits`* × *every friendly-or-empty area in the galaxy*; for a unit-gift card it is *every
printed OR-branch* × *every friendly-or-empty area*. Hundreds to thousands of commands, all with
the same `@type`.

`buildMenuTree` already has the answer in shape — the **combinatorial collapse** it uses for
`PlaceStartingForces`/`Retreat`/`DiscardCombatCards` (one representative leaf that opens an editor,
`collapsedCount` set) — but the collapse key here is a *nested sealed union*, not a list field.
Doc 03 designs that; it is the piece to get right before writing code, and the piece most likely
to need a decision from the maintainer (§3.7 there).

## 7. Green bar

Both repos, all clean, before anything is considered done:

```bash
# ui-console
npm run build && npm test        # tsc → dist/, vitest

# ui-browser
npm run build                    # tsc -b && vite build — exit 0
npm run lint                     # oxlint — prints nothing
npm test                         # vitest run — all pass
```

**Measured baselines at plan time.** Run these yourself before starting and record the real
numbers in the milestone doc — prior iterations shipped with stale counts in `summarization.md`
(it claims 96 files / 1614 tests for `ui-browser`; that was Iteration 4's landing figure and has
not been re-measured since). The drift alarm
(`ui-console/src/core/model/wireManifest.test.ts`) is expected **red** at the start of S1 and
**green** at its end — that transition is the objective completion signal for Stream 1.

Plus, for Stream 5, a **screenshot of the running panel** against a real server that has actually
reached Regrouping Step 8 with an Event card in hand. Iterations 3, 3.1 and 4 each shipped
"finished" work that had never been looked at in the real app; the event-card resolution editor is
exactly that class of change.

## 8. Assumptions flagged, not blocking

1. **The server re-pin target.** This plan assumes `.engine-ref` moves to the engine's current
   head (`7b5a9f4`, M11.6 close-out). If the Gitea mirror constraint documented in `.engine-ref`
   still binds, the mirrored SHA may be older — in which case pin the newest *mirrored* revision
   and note in doc 06 which sub-milestones are consequently unverifiable live.
2. **`ResearchStep` has three values, not two.** `rulesEngine/docs/api-reference.md` §8.5 lists
   `COMBAT_CARDS, TECHNOLOGY`; the actual `engine/state/ResearchStep.java` has a third,
   `SPECIAL_CAPABILITY` (M10.4), and §3.6 of the same doc describes it. **The code wins** — mirror
   all three. Worth an upstream doc fix.
3. **Whether the `RevealOrder` engine change rides along.** Doc 07 §B2 asks the engine to name the
   *planet* instead of the `OrderId`, which is the only way a per-planet reveal click can exist. If
   the engine team takes it, it should land in the **same** revision this iteration re-pins to
   (doc 00 §2.1) — the clients are already absorbing a changed field list, so the marginal cost is
   near zero; landing it later means a second catch-up round. If they decline or defer, the console
   ships the warning and the known-limitation entry, and nothing else in this plan changes.
4. **Whether the Overview tab needs new screens at all.** Doc 04 proposes two (`research`,
   `eventcards`). The cheaper alternative is folding both into the existing `player` screen. The
   recommendation and the counter-argument are in doc 04 §4; pick one before writing S4.
