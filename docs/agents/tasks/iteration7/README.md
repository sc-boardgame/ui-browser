# Iteration 7 — playing the Setup phase on the board, not in the console

**The ask.** "Currently most of the Setup phase can only be done via the console. Hook it up:

1. **Choose a faction** — six big vertical portrait cards across the full width of the screen. Top
   2/3 a portrait, then the race name centred with the faction name below it in bigger text, then
   in the remaining 1/3 a very short description plus starting units / workers / transports /
   special ability. Clicking a card selects that faction. An already-taken faction is greyed out
   and shows who took it. Visible **the whole time** the choose-faction step runs, not only on your
   turn. Colour accents in the faction's own colour.
2. **Place planets** — reuse the **Staging Area**, shown at the top of the screen during planet and
   starting-unit placement. It holds the planets the player drew and his base. On his turn he drags
   a planet out of the staging area onto the map. With an empty map the dropped planet is centred
   (as today). With one or more planets already down, highlight the places it *can* go (the planet
   connectors); as the dragged planet nears an existing planet, highlight the space it would occupy,
   and dropping it there actually places it. Same for the base (and if declining is possible, show
   that in the button area). Same for the z-axis route — but that only appears in the staging area
   *after* planet placement.
3. **Starting forces** — same technique: all starting units and the transport in the staging area,
   dragged onto the map. A confirm button appears in the button area once everything is placed, and
   *that* is what sends the command."

This directory is the implementation plan. **No code has been written for it yet.**

---

## Documents

| Doc | What it covers |
|---|---|
| [`01-setup-surface-inventory.md`](./01-setup-surface-inventory.md) | The measured ground truth: every Setup command, what the engine's legal generator offers for it, what the wire view carries, and the six projection/asset gaps that must close before any of the three features can be built. **Read this first — the other docs assume it.** |
| [`02-faction-picker.md`](./02-faction-picker.md) | Part 1. The six-card faction picker: layout, data sources, the copy table, portraits, faction accent colours, the taken/greyed state, matcher + submit. |
| [`03-planet-and-base-placement.md`](./03-planet-and-base-placement.md) | Part 2a. The Setup staging area; the planet drag; candidate-driven connector highlights and the ghost preview; base placement and Decline. |
| [`04-zaxis-placement.md`](./04-zaxis-placement.md) | Part 2b. The two-ended z-axis route placement, staged after planets are down. |
| [`05-starting-forces.md`](./05-starting-forces.md) | Part 3. Roster + transport in the staging area, local composition, the Confirm button that submits one `PlaceStartingForces`. |
| [`06-milestones-testing-acceptance.md`](./06-milestones-testing-acceptance.md) | Streams, ordering, per-milestone acceptance criteria, the test bar, green gates, live-verification script, risks. |

---

## The shape of the work

Setup is **not** like the iterations before it. Every previous hookup took a gesture that already
had a home on the board (a unit already rendered, a planet already placed, an order stack already
drawn) and gave it a command. Setup's problem is the opposite: **the things you act on are not on
the board yet.** A faction is not a board object at all; a drawn planet is explicitly *excluded*
from the projection (`projectView.ts:341` skips every planet with `inPlayerHand != null`); the
starting roster exists only in the catalog, keyed by a faction the viewer may not have chosen yet.

So roughly half of this iteration is **projection and data plumbing** (doc 01's six gaps), and only
the other half is gesture work. Budget it that way. The gesture halves are, deliberately, near-copies
of shipped patterns:

- The faction picker is a **HUD panel + click → one command**, the simplest shape in the repo
  (`matchPlaceOrder`'s planet click is the reference matcher).
- The planet / base / z-axis / starting-forces drags are all the **DOM→scene drop** already built
  once for the build overlay: `src/live/buildDrop.ts` + `src/live/cameraRegistry.ts` +
  `src/hud/build/placementDrag.ts`. Hookup guide §3.7 says a *third* DOM→scene drop is the point to
  reconsider generalizing that two-function split. **This iteration adds four.** Doc 03 §2 makes
  that call explicitly rather than copy-pasting `buildDrop.ts` four more times.

---

## Cross-cutting decisions

These apply to every doc; each is argued once, here.

### D1 — The legal set is the turn signal, because nothing else is

`Frame.SetupFrame` carries exactly three fields (`step`, `pendingBaseDecision`,
`pendingZAxisRoutePlacement`). It does **not** carry "whose turn is it to choose a faction / place a
planet / place starting forces" — the engine computes those with `SetupQuery.currentFactionChooser`
/ `currentPlanetPlacer` / `currentStartingForcesPlacer`, none of which is projected onto the view.

The client must therefore answer "is it my turn?" the way hookup guide §3.1 already requires it to
answer "may I do this?": **a non-empty legal set of the relevant command type.** Every Setup legal
generator opens with exactly that turn check and returns `List.of()` when it isn't your turn
(`LegalCommandGenerator.java:189, 258, 296`), so presence *is* the answer, and it is one the client
never has to re-derive.

**Do not** ask for a `currentPlacer` field upstream to make this nicer. The presence check is
correct, already available, and cannot drift out of sync with the engine's own rule.

What this *doesn't* give us is "whose turn is it, if not mine" — useful for a "waiting for X…" line.
Doc 02 §6 and doc 06 §5 treat that as an honest-absence case (render "waiting for another player",
not a guessed name), per hookup guide §2.5 option 2.

### D2 — During `CHOOSE_FACTIONS`, `state.players` is *incomplete*, and that is not a bug

`SetupDecider.decideChooseFaction` (`rulesEngine/.../SetupDecider.java:117`) tests
`state.players().size() + 1 == turnOrder().size()` to detect the last chooser — i.e. **a seat is
added to `players` only when it chooses a faction.** Before that it exists only in
`flow.turnOrder`.

Three consequences, all load-bearing:

1. "Which factions are taken, and by whom" is exactly `state.players` — one entry per player who has
   chosen, `value.faction` naming the pick. That is the faction picker's greying-out data source
   (doc 02 §4), and it needs no new wire field.
2. `projectView.ts`'s players loop already tolerates this (`playersById.get(pid)` then `p?.faction`,
   line 486-497) — a seat with no entry gets `race: 'terran'`, `heroArt: ''`, `conquestPoints: 0`.
   **Verify, don't assume**, that `projectLocalPlayer`'s own `playersById.get(wire.player)` (line
   564) degrades the same way for a viewer who has not yet chosen — that is doc 01 §4's Gap 1 and
   the first thing to check, because *every* screen renders during `CHOOSE_FACTIONS`.
3. The `colorIndex` a player gets is their **turn-order position**, assigned in `projectView` and
   stable across seats — it exists before a faction does. The faction picker's accent colour is
   therefore a *different* colour from the seat colour, and doc 02 §5 keeps them apart deliberately.

### D3 — Faction accent colours are a new, named palette entry

`state/palette.ts` is "the only place a player/race color is decided" (hookup guide §1.2). It has
seat colours (`playerColor`) and a race default (`raceColor`) — it has **no per-faction colour**,
and the two factions of a race would collide if we reused `raceColor`.

Add `FACTION_ACCENT: Record<Faction, string>` to `palette.ts` — six values, one per faction, tuned
so the two factions of a race read as siblings but not duplicates. Nothing else in the repo may
hard-code a faction colour; the picker reads this table and so does anything later (doc 02 §5).

> **CORRECTION (post-implementation, iteration 7 as-built) — this decision's premise was false.**
> "There is no faction accent colour" is not true: `src/state/factions.ts` already exported
> `FACTION_COLOR_BY_FACTION: Record<Faction, string>` (six entries, keyed by the wire `Faction`
> name, sourced transitively from `PLAYER_COLORS` in `palette.ts` via `FACTION_COLOR_BY_SLUG`), with
> a test (`factions.test.ts`) asserting by set-equality that the six faction colors are exactly the
> six `PLAYER_COLORS` values — i.e. the six hexes are named in exactly one place, `palette.ts`
> itself. No `FACTION_ACCENT` table was added; the shipped faction picker reuses this existing
> table.
>
> What *was* new: a CSS custom property, `--faction-card-accent`, applied inline per faction card
> (`src/hud/setup/FactionCard.tsx`/`FactionCard.css`) to carry that colour into the card's border,
> name underline, and stat-row separators. It is deliberately **not** named `--faction-accent` —
> that name was already a global `:root` custom property with an established, different meaning:
> "the local player's own faction colour" (`src/hud/useFactionTheme.ts`, predating this iteration,
> consumed by `TopBar.css`'s active-phase highlight and `PlayBoundary.css`'s frame border). Reusing
> that name inside a card that renders *every* faction (not just the local player's) would have
> shadowed the global meaning with a per-card one for the duration of the picker's mount. See
> [`../../design/ui-design/14-setup-phase.md`](../../design/ui-design/14-setup-phase.md) §14.2 for
> the full as-built account, and the matching correction on doc 01's Gap 5.

### D4 — Copy that the catalog does not carry is hand-authored UI content, and says so

The card wants a "very short text describing the race" and a "special ability" line. The catalog
carries **neither**. It does carry `startingUnits`, `startingWorkers`, `startingTransports` per
faction (`Catalog.java:86`, reflected onto the wire by `CatalogExporter`, already exposed by
`sc-console/core`'s `CatalogIndex.startingUnits`/`startingWorkers`) — those three lines are real
data and must be read, never typed out.

The blurb and the ability line are **hand-authored UI copy** in one table
(`src/hud/setup/factionCopy.ts`), each ability line citing the `rulesEngine` rule ID it paraphrases
(e.g. Terran Liftoff → `MOB-BG-130`) so a reader can check it against `docs/rules.md`. This is copy,
not game logic — it is never consulted by a gesture, a matcher, or a legality check. Doc 02 §3 has
the full table and the rule-ID citations.

### D5 — One staging area, four payloads, one lifecycle owner

Parts 2 and 3 all want "a strip at the top holding things I have not placed yet." That is one
component (`src/hud/setup/SetupStaging.tsx`), whose **contents are derived from the setup step**,
not four components that each know when to mount:

| `SetupFrame.step` | Staging holds |
|---|---|
| `PLACE_PLANETS_ROUND_1` / `_ROUND_2` | my unplaced drawn planets, + my base (while a base decision is pending) |
| `PLACE_Z_AXIS_ROUTES` | my z-axis route (both ends, as one item) |
| `PLACE_STARTING_FORCES` | my faction's starting-unit roster + my one transport |
| anything else | nothing — the component renders `null` |

The user's "we only show the z-axis in the staging area AFTER planet placement" falls straight out
of that table; it is not a special case to code. Doc 03 §3 owns the component, docs 04 and 05 add
rows to the table.

### D6 — No optimistic placement, and the honest gap is accepted

The repo does no client-side event folding (hookup guide §2.4): a placed planet appears when the
re-seed lands, ~1 RTT later, not when the drop resolves. Setup makes this more visible than any
previous iteration — the very first planet placement changes the map from *empty* to *one planet*.

Do **not** close that with an optimistic planet. `placementStore`'s existing `PendingUnit`
convention (a provisional token removed the moment the submit *resolves*, `placementStore.ts`'s
"LIFECYCLE HONESTY" header) is the precedent and the ceiling: a provisional ghost may exist only
while its own submit is in flight. Doc 03 §5 specifies exactly that and nothing more.

---

## Ordering and parallelism

```
   Stream 0 — projection & asset gaps (doc 01 §4)
        │        the six gaps; nothing below compiles without gaps 1-3
        ├────────────────┬────────────────────────────┐
        ▼                ▼                            ▼
   Stream A          Stream B                     (Stream C waits)
   faction picker    setup staging + planet/base    starting forces
   (doc 02)          (doc 03)  ──►  z-axis (doc 04)  (doc 05)
```

- **Stream 0 is a hard prerequisite** and should be one commit, reviewed on its own — it touches
  `projectView.ts`/`projectCatalog.ts`/`types.ts`, the files every other stream reads.
- **Stream A is fully independent** of B/C once Stream 0 lands (different files, different frame
  step, no shared gesture) — hand it to a second worker if there is one.
- **Doc 04 depends on doc 03** (same staging component, same drop machinery, and the z-axis gesture
  is the planet gesture plus a second click).
- **Stream C (doc 05) depends on doc 03's staging + drop plumbing**, not on doc 04.

Doc 06 has the milestone-by-milestone acceptance list.

---

## What this iteration deliberately does NOT do

- **`DETERMINE_FIRST_PLAYER`, `ASSEMBLE_EVENT_DECK`, `DRAW_PLANETS`, `SPLIT_DECKS`,
  `DRAW_STARTING_HANDS`** — five of the ten `SetupStep`s have **no player command at all**; the
  engine folds them automatically (`SetupDecider.java:125`'s "zero-player-agency Setup step" fold).
  There is nothing to hook up. The UI's only job is not to look broken while they flash past (doc 06
  §5's "steps with no UI" acceptance row).
- **A second confirm/editor stack.** `PlaceStartingForces` has an `editable: ['areaList']` aspect and
  the console already has an editor for it. Doc 05 §4 argues the case for the map path submitting a
  fully-composed command *directly* — and specifies the exact-match-against-`legal` check that keeps
  that honest — rather than routing through `openConfirmFor`.
- **Mock-mode Setup.** Every gesture here is live-only, gated at the entry point per hookup guide
  §3.4. Mock mode has no `SetupFrame`, and no mock fixture gains a setup state.
- **Brood War / Leadership-card starting forces (`GAL-BW-145`).** The roster read is
  `catalog.startingUnits(faction)`; under Brood War it would come from a Leadership card instead.
  Out of scope, but doc 05 §2 notes where the read would move.
