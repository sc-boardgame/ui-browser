# Iteration 17 — Brood War in the live UI

**STATUS: plan only.** The *wire* catch-up to rulesEngine `0e05081` has landed (see §"What already
landed"); none of the UI work described in this folder has been written.

Baseline: `iteration17` at `c3301ff`, which is `main` plus the wire catch-up. Engine pin:
`server/.engine-ref` = `0e05081c783a3cfcfb6cf92a4374d1ac47d2005c`.

---

## ▶ If you are an implementing agent, start here

1. **Get a working checkout first.** `npm install` **and** a sibling `../ui-console` checkout on
   `iteration17` — `predev`/`prebuild` run `npm --prefix ../ui-console run build`, and nothing here
   builds or tests without it. You also need `../rulesEngine` on `0e05081` if you want to
   regenerate the catalog (see step 3).
2. **Measure the baseline before you touch anything.** `npx vitest run` and write the number into
   [`05`](./05-testing.md) §1. At the time of writing it is **332 files / 7629 tests, all passing**;
   do not quote that figure once the branch has moved.
3. **Get a real Brood War catalog to work against.** `cd ../rulesEngine && ./gradlew catalogExport`
   writes `build/generated/catalog/catalog.json` — the actual schema-65 payload the server serves.
   Every count in this folder was read out of it, not estimated. Read it rather than trusting a
   number here that may have drifted.
4. **Read [`01`](./01-current-state.md) §3 before anything else.** It is the list of places that
   already compile against the new engine but deliberately render nothing — each one is a `// see
   the iteration-17 task folder` comment in source, and each is a place where "do nothing" was the
   honest choice rather than an oversight. That list, not the new features, is where the risk of
   accidentally un-doing a deliberate decision lives.
5. **Take one milestone.** [`04`](./04-milestones.md) §2 gives each one its owned files and a
   falsifiable *done when*; §4's collision map says who may run beside whom. **M1 runs alone** — it
   adds the ruleset flag every other milestone reads.
6. **Do not wait on an open question.** [`06`](./06-open-questions.md) has no blockers; every one of
   Q1–Q6 states a default to build today.

---

## The ask

Carried over from the iteration-17 wire catch-up, whose instruction was:

> Note on Broodwar: Most changes in rulesEngine (but not all) are in regards to broodwar (an
> optional mode of starcraft boardgame). For most things, the clients don't need to differentiate
> between these modes (as broodwar just changes / adds certain things that the ui just uses / not
> uses accordingly). However some things (eg. leadership cards) will require some more heavy changes
> / new features in the ui. For these "new" things, write them down but don't start actual
> implementation yet. However for other things (eg. that just add something new of an existing type
> - eg. a new unit / new event card or similar), these shall be implemented already (as all assets &
> Co should be present).

This folder is the "write them down" half, plus the parts of the "implement already" half that
turned out **not** to be free — see [`02`](./02-assets-and-manifests.md) for why the new combat and
technology cards need hand-verification rather than a script.

---

## What already landed (do not redo it)

All three client layers speak rulesEngine `0e05081`. Command 66→99, RedactedEvent/Event 117→173,
Rejection 130→191, catalog schema 36→65.

- **`server`** (`iteration17`, `0be5931`) — serves the new engine; the reflective codecs handled
  events/rejections/view/catalog for free, so the whole production change was 33 `CommandCodec`
  registry lines.
- **`ui-console`** (`iteration17`, `9c0a0e9`) — the cross-repo drift alarm against the engine's own
  generated `wire-manifest.json` is green. Every new command has a spec, a label and an editor;
  every new event has a formatter; every new rejection has a message.
- **`ui-browser`** (this repo, `c3301ff`) — compiles, lints, and passes its full suite against all
  of it.

**The browser console panel can already drive a full Brood War game today.** It is
`COMMAND_SPECS`-driven, so nothing in this folder is a blocker for *playing* — it is a blocker for
playing on the map.

Two things people expect to be missing that are **already done**, because the assets were already in
place:

- the **8 Brood War units** (Corsair, Dark Archon, Dark Templar, Medic, Valkyrie, Devourer, Infested
  Terran, Lurker) — models present and already in `unitModels.ts`'s registry with heights;
- **every Event card** — `eventCardArtManifest.ts` already covers all 70 in the catalog;
- **5 of the 6 Brood War planets** — the marker filenames already encoded directions and area
  count, and the engine's own numbers agree with them exactly. Only Moria remains, and only
  because its moon is a genuine fifth area. See [`02`](./02-assets-and-manifests.md) §3.3.

---

## Contents

| # | File | Covers |
|---|---|---|
| 01 | [`01-current-state.md`](./01-current-state.md) | What the wire catch-up delivered, the exact seams that compile-but-render-nothing, and the source pointers for each |
| 02 | [`02-assets-and-manifests.md`](./02-assets-and-manifests.md) | The "new thing of an existing type" work: BW combat/technology/Leadership card art, the 6 BW planets, buildings and modules |
| 03 | [`03-new-surfaces.md`](./03-new-surfaces.md) | The genuinely new features: Leadership cards, heroes, installations, guard tokens & the Defend order, resource tokens, off-board holding areas, the Star order, area restrictions, the new combat pauses |
| 04 | [`04-milestones.md`](./04-milestones.md) | M1–M11, each with owned files, a falsifiable *done when*, and the collision map |
| 05 | [`05-testing.md`](./05-testing.md) | Baseline, the drift alarms that already guard this work, and what each milestone must add |
| 06 | [`06-open-questions.md`](./06-open-questions.md) | Q1–Q6, each with a default to build today |

Its companion in source is `src/live/commandsArea.ts`'s `EXCLUDED_COMMAND_TYPES` table, which names
the surface each of the 33 new commands will need and is enforced by a drift alarm. That table and
[`03`](./03-new-surfaces.md) must stay in agreement.
