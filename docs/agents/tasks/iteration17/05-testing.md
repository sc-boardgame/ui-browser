# 05 — Testing

## 1. Baseline

Measure it yourself before you touch anything, and write the number here:

```
npx vitest run
```

At the time this folder was written: **332 files / 7629 tests, all passing**, plus `npm run build`
and `npm run lint` clean. Do not quote that figure once the branch has moved.

Sibling repos, for a full-stack check:

```
cd ../ui-console && npm test          # 53 files pass, 1 skipped by design
cd ../server     && ./gradlew build   # 340 tests
```

## 2. The drift alarms that already guard this work

Four exist, in three repos. None of them needs writing; all of them need *keeping green*, and each
will fail loudly rather than silently if the engine moves again.

| Alarm | Where | Catches |
|---|---|---|
| Wire manifest | `ui-console`, `src/core/model/wireManifest.test.ts` | Any command / event / rejection variant or field the client roster does not match, diffed against the engine's own generated `docs/data/wire-manifest.json` |
| Codec contract | `server`, `CodecContractTest` | A `Command` with no registry entry; a `RedactedEvent`/`Rejection`/raw `Event` the reflective serializer cannot walk; the four surface counts |
| Commands-area coverage | this repo, `src/live/commandsArea.test.ts` | A command classified into neither `COMMANDS_AREA_TIERS` nor `EXCLUDED_COMMAND_TYPES` |
| Catalog schema | `server`, `CatalogJsonTest` | The catalog schema version, asserted as a literal alongside the engine constant so a bump cannot silently satisfy it |

**When a milestone moves a command out of `EXCLUDED_COMMAND_TYPES`,** it must either move it into
`COMMANDS_AREA_TIERS` or leave it excluded with a *rewritten reason*. A reason that has stopped being
true is exactly the drift the alarm cannot catch — this repo has that discipline recorded in
`commandsArea.ts` already (see `PlayEventCard`'s and `DiscardCombatCards`'s own notes).

## 3. Fixtures

`src/engine/__fixtures__/baseRuleset.ts` holds the base-ruleset empties every widened wire shape
carries — `BASE_RULESET_PLAYER`, `_STATE`, `_EXECUTION`, `_PLANNING`, `_BUILD`, `_MOBILIZE`,
`_BATTLE`, `_REGROUPING`, `_SKIRMISH`, `_SKIRMISH_RESOLUTION`, plus `forcedDestroyPause()`.

Spread them; do not repeat the fields. A fixture that genuinely exercises a Brood War field overrides
it *after* the spread — which also makes the Brood War intent visible in the diff.

**Every milestone needs at least one fixture that is genuinely Brood War**, not a base-ruleset
fixture with one field flipped. `ruleset.broodWar` must be `true`, because M1 makes the catalog
index depend on it and a base-ruleset fixture will silently exercise the wrong Faction Sheet.

## 4. What each milestone must add

- **M1** — one test per ruleset off the *same* raw catalog, proving the Archon overlay applies under
  Brood War and not under base, and that `handLimit`/`moduleSpaceLimit` read the right sheet.
- **M2** — the redaction test named in [`04`](./04-milestones.md): "waiting on N" is driven by
  `awaiting`, never by `committed.length`. Assert it with a fixture where the two disagree.
- **M4/M5** — a gesture test per placement, and for M5 a test that `DefendFrame` during PLANNING does
  not get labelled as an Execution sub-frame.
- **M6** — one test per hero card's own extra, and one for the `HERO-BW-050` destroy-to-free path.
- **M8** — that `stagedToPaymentWire` still emits `tokens: []` when the player did not choose to
  spend one. The existing `buildPayment.test.ts` already pins this; keep it.
- **M11** — one prompt test per `AbilityPause.Kind`, and an actor test proving the chooser is derived
  from `legal` rather than from `AbilityPause.side`.

## 5. The manual check no test can close

Whether a Brood War game is *playable on the map* end to end — Setup Leadership choice, a Defend
order, a hero placed, a battle that hits a Brood War pause, and a Regrouping phase that drains all
nine rosters — without ever opening the console panel. Run a two-seat game against a local server
(`npm run dev`) and play it. That is the acceptance criterion for the iteration as a whole; no
individual milestone can assert it.
