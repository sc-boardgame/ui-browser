# 2. The faction picker — six portrait cards, full width

**Step:** `SetupStep.CHOOSE_FACTIONS`. **Command:** `ChooseFaction { player, faction }`.
**Stream:** A (independent of B/C once doc 01's Stream 0 lands).

---

## 1. What it is

A full-width row of six tall portrait cards, one per `Faction`, mounted for the whole duration of the
choose-faction step — **for every seat, not only the seat whose turn it is**. Clicking an available
card submits `ChooseFaction` for that faction. A faction someone has already taken is greyed and
marked with the name of the player who took it.

```
┌───────────────────────────────── viewport width ─────────────────────────────────┐
│ ┌────────┐ ┌────────┐ ┌────────┐ ┌────────┐ ┌────────┐ ┌────────┐               │
│ │        │ │        │ │        │ │        │ │        │ │        │  ← 2/3 portrait │
│ │portrait│ │portrait│ │portrait│ │portrait│ │portrait│ │portrait│    (object-fit  │
│ │        │ │        │ │        │ │        │ │        │ │        │     cover, top) │
│ ├────────┤ ├────────┤ ├────────┤ ├────────┤ ├────────┤ ├────────┤               │
│ │ TERRAN │ │ TERRAN │ │  ZERG  │ │  ZERG  │ │PROTOSS │ │PROTOSS │  race, small    │
│ │ Mengsk │ │ Raynor │ │Overmind│ │Kerrigan│ │Tassadar│ │Aldaris │  faction, big   │
│ │ blurb… │ │ blurb… │ │ blurb… │ │ blurb… │ │ blurb… │ │ blurb… │  ← 1/3 body     │
│ │ units  │ │ units  │ │ units  │ │ units  │ │ units  │ │ units  │               │
│ │ workers│ │ …      │ │ …      │ │ …      │ │ …      │ │ …      │               │
│ │ transp.│ │        │ │        │ │        │ │        │ │        │               │
│ │ ability│ │        │ │        │ │        │ │        │ │        │               │
│ │        │ │        │ │╌╌╌╌╌╌╌╌│ │        │ │        │ │        │               │
│ │        │ │        │ │ player2│ │        │ │        │ │        │  ← taken marker │
│ └────────┘ └────────┘ └────────┘ └────────┘ └────────┘ └────────┘               │
└──────────────────────────────────────────────────────────────────────────────────┘
```

Card order is **fixed** — the `Faction` union's own order, grouped by race
(`MENGSK, RAYNOR, OVERMIND, KERRIGAN, TASSADAR, ALDARIS` reordered to race-grouped
`MENGSK, RAYNOR | OVERMIND, KERRIGAN | TASSADAR, ALDARIS`). Never sorted by availability: a card
must not move under the cursor when another player takes one.

---

## 2. Files

| File | What |
|---|---|
| `src/hud/setup/FactionPicker.tsx` | The row. Mounted unconditionally by `HudOverlay`; renders `null` unless the step is `CHOOSE_FACTIONS`. |
| `src/hud/setup/FactionCard.tsx` | One card. Pure presentation — every fact arrives as a prop. |
| `src/hud/setup/FactionPicker.css` | Grid + card styling, accent-colour custom property. |
| `src/hud/setup/factionCopy.ts` | Decision **D4**'s hand-authored blurb + ability table. |
| `src/hud/setup/factionPickerModel.ts` | **The pure module** — `(catalog, view, legal) → FactionCardModel[]`. All logic lives here. |
| `src/hud/setup/factionPickerModel.test.ts` | Its colocated test (hookup guide §4.4 — a pure module beats a DOM test). |
| `src/live/commandBridge.ts` | `matchChooseFaction` + its case-set in `commandBridge.test.ts`. |
| `src/live/liveGestures.ts` | `handleFactionCardClick(faction): boolean`. |
| `src/live/liveReact.ts` | `useFactionPickerActive()`, `useChoosableFactions()`. |
| `src/state/palette.ts` | `FACTION_ACCENT` (Gap 5). |
| `scripts/prep-assets.mjs` | Portrait copy list (Gap 4). |

`hud/**` never imports `sc-console/core` — `FactionPicker` reaches the bridge only through
`liveReact`/`liveGestures` (hookup guide §4.1). `factionPickerModel.ts` therefore takes the **ui**
`Catalog`/`PlayerView` shapes from `src/engine/types.ts`, not wire types.

---

## 3. The card's six content rows, and where each comes from

| Row | Source | Notes |
|---|---|---|
| Portrait | `/assets/portraits/<slug>.jpg` | Gap 4. Slug from the shared faction→slug table. `[PLACEHOLDER]` block if the file is missing — **never** a broken `<img>` (hookup guide §1.4). |
| Race name | `FACTION_RACE[faction]` from `sc-console/core`, via the projection | Already imported by `projectView.ts:16`. |
| Faction name | Printed leader name | Hand-authored in `factionCopy.ts` — the wire carries the enum (`MENGSK`), not "Arcturus Mengsk". |
| Blurb | `factionCopy.ts` | **D4.** One or two sentences, ≤120 chars. |
| Starting units / workers / transports | `catalog.startingForces[faction]` (Gap 3) | **Real data, confirmed on the wire** — doc 01 §3.5 traces all three from `Catalog.java` through `catalog.golden.json` to `CatalogIndex`. Workers are 8 and transports 1 for every faction today; render the value, never the constant. Units are `UnitDefId` strings → printed names via `CatalogIndex.unitName`, grouped and counted (`2× Marine, 1× Wraith`). A stub catalog yields `[]`/`undefined` ⇒ render the honest absence, never a guessed default. |
| Special ability | `factionCopy.ts`, each entry citing a rule ID | **D4.** e.g. Terran → "Liftoff — relocate your base during a Mobilize order (`MOB-BG-130`)". |

`factionCopy.ts` shape:

```ts
/** Hand-authored UI copy — NOT game data and never consulted by a gesture, matcher, or legality
 *  check (iteration7 README decision D4). The catalog carries starting units/workers/transports
 *  (read those; see factionPickerModel) but has no blurb and no ability text. Each `ability` cites
 *  the rulesEngine rule ID it paraphrases so a reader can check it against docs/rules.md. */
export interface FactionCopy { leaderName: string; blurb: string; ability: string; ruleId: string }
export const FACTION_COPY: Record<Faction, FactionCopy> = { /* six entries */ }
```

Write the six entries against `rulesEngine/docs/rules.md`'s racial-ability rules; do not invent an
ability a rule ID does not back. If a faction's two leaders share their race's only printed ability,
say the same thing on both cards — that is the truth, and inventing a per-leader difference would be
worse than repetition.

---

## 4. Availability, taken-ness, and whose turn it is

Three independent facts. Keep them independent — conflating them is the likeliest bug here.

| Fact | Source | Why not the other one |
|---|---|---|
| **Taken by whom** | `view.players` — every seat that has chosen has an entry with `faction` | The legal set is empty for every non-chooser (decision **D1**), so it can never answer this |
| **Choosable right now** | a `ChooseFaction` candidate exists in `liveStore.legal` for that faction | The only legality authority (hookup guide §3.1) |
| **It is my turn at all** | *any* `ChooseFaction` candidate exists | Decision **D1**; `SetupFrame` has no current-chooser field |

Note the asymmetry this produces, and render it deliberately:

- **My turn:** untaken cards are clickable; taken cards are greyed with a name.
- **Not my turn:** *every* card is inert, but taken cards still show their name and untaken cards
  still render fully (the ask: "shown at all times"). Untaken-and-inert must look different from
  taken — dim the whole row with a "waiting for another player" caption rather than greying the
  individual cards, so "greyed" keeps exactly one meaning: **taken**.
- We cannot name who we are waiting for (decision **D1**). Write "waiting for another player to
  choose", not a guessed name (hookup guide §2.5 option 2).

`factionPickerModel.ts` returns exactly this, one entry per faction:

```ts
export interface FactionCardModel {
  faction: Faction
  race: Race
  leaderName: string
  blurb: string
  ability: string
  portraitUrl: string | undefined     // undefined ⇒ render the [PLACEHOLDER] block
  startingUnits: { name: string; count: number }[] | undefined
  startingWorkers: number | undefined
  startingTransports: number | undefined
  takenBy: string | undefined         // a PlayerId — greyed when set
  choosable: boolean                  // a legal ChooseFaction exists for this faction
  accent: string                      // FACTION_ACCENT[faction]
}
export function factionCardModels(
  catalog: UiCatalog, view: UiPlayerView, choosable: ReadonlySet<Faction>,
): FactionCardModel[]
```

`choosable` arrives as a plain `Set<Faction>` so the model function stays free of any bridge/wire
import and its test needs no fake legal set — the set is built in `liveReact.ts`'s
`useChoosableFactions()` from `matchChooseFaction`.

**Invariant worth a test:** `takenBy !== undefined ⇒ choosable === false`. The engine guarantees it
(`FactionAlreadyClaimed`), and asserting it locally catches a projection mix-up early.

---

## 5. Accent colours (decision D3)

`FACTION_ACCENT: Record<Faction, string>` in `state/palette.ts`, beside `PLAYER_COLORS`, with a
header note that it is **not** a seat colour and must never be used as one:

- the two Terran factions read as two reds, the two Zerg as two greens/purples, the two Protoss as
  two blues/golds — siblings, not duplicates;
- values are chosen for contrast against the portrait's bottom edge and against
  `PLAYER_COLORS` (a taken-marker showing a seat colour must not be mistaken for the accent).

Applied as **one CSS custom property** set on the card root (`--faction-accent`), consumed by the
card's border, the faction-name underline, and the stat-row separators. One property, not six
hard-coded rules — a later theming pass then has a single lever.

A greyed (taken) card **desaturates its accent** rather than dropping it, so the row still reads as
six factions rather than six holes.

---

## 6. The gesture

```ts
// commandBridge.ts — a plain structural filter, the matchPlaceOrder shape (hookup guide §3.2)
export function matchChooseFaction(legal: readonly Command[], gesture: { faction: string }): GestureMatch {
  return match(legal.filter((c): c is ChooseFaction =>
    c['@type'] === 'ChooseFaction' && c.faction === gesture.faction))
}
```

`ChooseFaction` has no `editable` aspect ⇒ `commandTypeNeedsConfirm` is `false` ⇒ **`submitDirect`**
via the shared `submitAndReport` (hookup guide §3.3). There is never more than one candidate for a
given faction, so **no chooser** — `handleFactionCardClick` submits on 1 and returns `false` on 0
(the same "did I act" convention `handleSetupAreaClick`/`handleBaseClick` already use).

A rejection (someone took it between render and click) surfaces through the ordinary
`reportOutcome` toast path — `FactionAlreadyClaimed` already has a formatter message. **Do not**
pre-empt that race client-side; the re-seed will grey the card a moment later anyway.

### Confirmation

Choosing a faction is irreversible and sets the tone of the whole game. Route the click through
`state/confirmStore.ts`'s `requestConfirm()` → `hud/common/ConfirmModal.tsx` (the existing
request/render split, hookup guide §1.6) with a one-line "Play as <Leader> (<Race>)?" body, rather
than submitting on the first click. This is a **UI** confirmation, not the console's
`pendingConfirm`/editor path — `ChooseFaction` has nothing to edit.

---

## 7. Mounting and lifecycle

- `HudOverlay.tsx` mounts `<FactionPicker />` **unconditionally**; the component itself returns
  `null` unless `useFactionPickerActive()` (live mode **and** top frame is a `SetupFrame` with
  `step === 'CHOOSE_FACTIONS'`). Same discipline as `BuildOverlay`'s unconditional mount — a
  component that must *observe* a step transition cannot be mounted behind that step.
- It re-enables `pointer-events: auto` on itself, never on `.hud-overlay` (hookup guide §1.1).
- It is a full-width overlay: while it is up it necessarily covers the (empty) board. That is fine —
  there is nothing on the board yet. It must **not** be dismissible, and it must disappear on its
  own the moment the step advances.
- Mock mode: `useFactionPickerActive()` returns `false` unconditionally (gated at the hook entry,
  hookup guide §3.4). No mock fixture gains a setup state.

---

## 8. Tests

| Test | Asserts |
|---|---|
| `factionPickerModel.test.ts` | six entries in fixed race-grouped order; `takenBy` from `view.players`; `choosable` from the passed set; the `takenBy ⇒ !choosable` invariant; missing portrait ⇒ `undefined`, not a guessed path; missing catalog starting data ⇒ `undefined`, not `0` |
| `commandBridge.test.ts` | `matchChooseFaction` selects only the named faction; empty legal ⇒ empty; never constructs a command |
| `liveReact.test.tsx` | `useFactionPickerActive()` false in mock mode; false on a non-`CHOOSE_FACTIONS` frame; true on the real one |
| `factionCopy.test.ts` | every `Faction` has an entry; every `ability` cites a rule id matching `/^[A-Z]{3,4}-B[GW]-\d{3}$/` |
| `prep-assets` | after `npm run prep-assets`, six files exist under `public/assets/portraits/` (a script-level check in the existing asset test if there is one; otherwise a manual step in doc 06 §4) |

No DOM test for `FactionCard` — all decisions are in the pure model.
