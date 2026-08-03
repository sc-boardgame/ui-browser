# 07 — Stream E: the bottom-centre Commands area

**Goal.** A slim bar pinned bottom-centre of the visible map. It shows, as plain buttons, the
commands that need no map integration at all — "pass mobilize step", "draw research cards",
"decline event cards" — and, behind one click, the ambient ones nobody uses often
("destroy a unit"). **When nothing it would show is legal, it does not exist.**

**What it replaces:** trips to the console panel for one-click decisions. Today `PassMobilizeStep`
is only reachable through `ConsolePanel` → Actions → `DoMenu` → drill down.

---

## 1. What it is not

Stating this first, because the console panel already exists and the temptation to grow a second
one is real:

- **Not a console-style drill-down.** No nested submenus, no `DoMenu` tree. Mostly one row of
  buttons. **A small inline menu on a single button is permitted in the rare case that needs one**
  (§4(b)) — but it opens *in the bar*, never by handing off elsewhere.
- **Never a redirect to the console.** Stated directly by the maintainer: *"the console should not
  be required anymore in a finished game."* This is a constraint on the whole iteration, not just
  this bar — see §4(b) here, doc 03 §1.1 (Retreat) and doc 08 §5 (the chooser's legacy
  "open in console ▸" row) for the three places it bites.
- **Not for build.** The Build overlay owns those, including its own Next-step button
  (`PassBuildStep`, Iteration 5 doc 09 §2). Excluded by product decision **and** because it would
  duplicate a shipped affordance.
- **Not for combat.** A dedicated combat UI is planned; every `BattleFrame` command is out.
- **Not a replacement for `CommandChooser`.** That popover disambiguates *a click or drag the
  player just made on a specific thing*; this bar surfaces commands with no target at all.
  Different jobs, both stay.
- **Not a target picker — and therefore no destroy buttons.** Anything whose payload is "which
  thing on the board" belongs to an entity click, not to this bar. Destroy was originally specified
  here and has been **moved out entirely**: clicking a unit / base / transport opens the ordinary
  chooser with a Destroy row (doc 08). The board is already the list of targets.

---

## 2. Placement and anatomy

```
                    ┌──────────────────────────────────┐
                    │  Pass mobilize step              │  ← tier 1, auto-expanded
                    │  Draw research combat cards      │
                    ├──────────────────────────────────┤
                    │  Destroy a unit                  │  ← tier 2, only after clicking ▲
                    │  Destroy a base                  │
                    └──────────────────────────────────┘
                    ╞══════════ Commands ▲ ═════════════╡  ← the collapsed bar itself
  ────────────────────────────────────────────────────────────────  ← top of the bottom bar
  [ faction ][ buildables ][ modules ][ resources ][ hand ][ piles ]
```

- **Anchored above the bottom bar**, horizontally centred, using the **same
  `--hud-safe-bottom` var doc 06 §2.2 introduces** — so the two fixes cannot drift apart, and if
  the bottom bar's height ever changes both follow.
  ```css
  .live-commands { position: fixed; bottom: var(--hud-safe-bottom); left: 50%;
                   transform: translateX(-50%); pointer-events: auto; }
  ```
  > **Assumption** (README §5.1): the brief says "centre of the screen at the bottom of the map
  > viewport"; since the bottom bar already covers the lowest ~16.5vh, this reads it as "the lowest
  > part of the map that is actually visible". If it should instead float over the bottom bar,
  > that is one CSS value.
- **It grows upward**, never downward — the bottom bar is directly beneath it.
- `.hud-overlay` is `pointer-events: none`, so the bar re-enables it **on itself**, like every
  other HUD panel (hookup guide §1.1). Do not touch the container.
- The collapsed bar is a single wide, short button labelled **Commands** with an expand caret.
  When tier 1 has entries, the panel is already open above it (§4).

---

## 3. The two tiers — and the principled basis for the split

This is the design question the brief raises, and the codebase already answers it.

### 3.1 There *is* a real "the engine is waiting on you" signal — for some frames

`src/console/contextBanner.ts` already derives exactly this from the view's top frame. Reading it
end to end gives the inventory:

| Frame | Explicit "awaiting" state it carries |
|---|---|
| `SetupFrame` | `pendingBaseDecision`, `pendingZAxisRoutePlacement[]` |
| `PlanningFrame` | `pendingPreemptiveActionChoices[]`, `pendingUnexpectedActionChoices[]` |
| `RegroupingFrame` | `pendingStrategyChoices[]`, `owesDiscard[]` |
| `BattleFrame` | `awaiting`, `pending` (+ 4 sub-facets), `mustPlayCardsFirstFaceUp`, `pendingAdaptiveDraw` |
| `ExecutionFrame` | `revealed` (an order awaiting execute-or-take) |
| `MobilizeFrame` | **none** — only `planet` + `movedThisOrder` + `recallUsed` |
| `BuildFrame` | **none** — only `planet`, `step`, `unitsBuilt` |
| `ResearchFrame` | **none** — only `planet`, `step` |

So there is no single universal flag. But the three frames with "none" are precisely the ones where
**the frame's existence is itself the prompt**: a `MobilizeFrame` is *your own* order, already
revealed and executing, and only you can act on it or close it.

### 3.2 The rule

> ```
> isPrompted(cmd) := PROMPTED_BY_FRAME[topFrame(view)['@kind']].has(cmd['@type'])
>                    && frameNamesMe(topFrame(view), activeSeat)
> ```
> Tier 2 is then just `legal ∩ { DestroyUnit, DestroyBase, DestroyTransport, UseDoubleTime }`.

`frameNamesMe` is written **per frame kind**, using the fields §3.1 inventories:

| Frame | `frameNamesMe` |
|---|---|
| `SetupFrame` | `pendingBaseDecision?.player === me` / `pendingZAxisRoutePlacement.includes(me)` |
| `PlanningFrame` | `pendingPreemptiveActionChoices.includes(me)` / `pendingUnexpectedActionChoices.includes(me)` |
| `ExecutionFrame` | `current === me` (and `revealed !== null` discriminates the follow-ups from the reveal) |
| `ResearchFrame` / `MobilizeFrame` / `BuildFrame` | `order.owner === me` — `OrderId` is `{owner, type, special, index}`, so ownership is structural |
| `RegroupingFrame` | `pendingStrategyChoices.includes(me)` / `owesDiscard.includes(me)` |

### 3.3 The one piece of logic that does not exist yet

**`contextBanner.ts` reads every one of those fields already — but never compares any of them to the
viewer's seat.** Its signature is `contextBanner(view, catalog)`; it prints rosters verbatim with
`.join(', ')`. It is presentation-only, and so is everything else: `format/legalcmd.ts` states
outright *"No client-side rulebook: this screen only DISPLAYS what the server offered. It never
judges, filters, or re-derives legality."*

So the new work is exactly one function — the same reads, plus the seat comparison:

```ts
export function promptedCommandTypes(view: PlayerView, seat: PlayerId): ReadonlySet<CommandType>
```

**Where it goes — and why *not* beside `contextBanner.ts`.** The obvious move is to put it next to
the banner and have both consume one derivation. **The import boundary forbids it:**
`contextBanner.ts` lives in `src/console/`, and `live/**` may import `console/**` only for
`consoleStore`/`connectionConfig` (`importBoundary.test.ts` rule 1), while `console/**` may not
import `live/**` at all. There is no shared directory the two can both reach.

So it lives in **`src/live/commandsArea.ts`**, with the console banner left as-is. Note the
duplication honestly in the file header: the two read the same frame fields for different purposes,
and if they ever need to be genuinely unified, the only place both sides can import from is
`sc-console/core` — i.e. it becomes an upstream change in the sibling repo, not a local refactor.
Do not weaken the boundary test to avoid the duplication.

> This is a **seat-aware read of server-provided state**, not a rule. It never decides whether a
> command is legal — `legal` has already decided that. It only decides whether to show a command
> the server offered *above* the fold or *below* it.

### 3.4 It still needs an explicit table — keyed on the frame, never on `spec.phase`

`COMMAND_SPECS` has a `phase` label, and it is **not** safe to key on: doc 01 §2 documents
`UseRecall` declared `phase: 'combat'` while the engine gates it on `MobilizeFrame`. Keying the
exclusion filter on `spec.phase === 'combat'` would therefore wrongly exclude a Mobilize command —
and `catalogOfCommands.ts:708-713` makes exactly this argument for a different family
(*"The engine code is the authority here"*) while missing `UseRecall` itself.

**Key `PROMPTED_BY_FRAME` on `Frame['@kind']` — server truth — and treat `spec.phase` as a
documentation string only.** The classification table is then:

```ts
// src/live/commandsArea.ts — PURE. A presentation classification of command TYPES.
// It decides WHERE a command is shown, NEVER WHETHER it is legal: every entry rendered by the
// Commands area comes out of `liveStore.legal` and is submitted VERBATIM. Adding a type here can
// only ever surface a command the server already offered; removing one can only ever hide it.
// That is what keeps this compatible with the no-client-side-rulebook rule (hookup guide §3.1).
export type CommandTier = 'prompted' | 'common'
export const COMMANDS_AREA_TIERS: Readonly<Record<string, CommandTier>> = { … }
```

**Everything not in the table is not shown.** An allowlist, not a denylist — so a command type the
engine adds tomorrow cannot silently appear in a bar that has no idea how to render it. This is the
one point in part two worth a maintainer's second opinion (README §5.6); it is called out as an
assumption rather than buried.

Pair it with a test that fails when `COMMAND_SPECS` gains a type the table has never classified —
the same drift-alarm discipline `ui-console`'s `wireManifest.test.ts` uses. That converts "the
table goes stale" from a silent bug into a red test.

---

## 4. What goes in it

From a full classification of all **65** command specs against the engine's own
`LegalCommandGenerator` gating. Field lists per `rulesEngine/docs/data/wire-manifest.json` (the
leading `player` is injected from the active seat and omitted from `catalogOfCommands.ts` — the two
were cross-checked and show **zero** name or field drift).

### Tier 1 — prompted (auto-expanded)

| Command | Fields beyond `player` | Detection predicate |
|---|---|---|
| `PassMobilizeStep` | `order` | `MobilizeFrame` open ∧ `order.owner === me` |
| `PassResearchStep` | `order` | `ResearchFrame` open ∧ step ≠ `SPECIAL_CAPABILITY` |
| `DrawResearchCombatCards` | `order` | `ResearchFrame.step === 'COMBAT_CARDS'` |
| `ChooseSpecialResearchCapability` | `order`, `choice` (closed 2-enum) | `ResearchFrame.step === 'SPECIAL_CAPABILITY'` |
| `DeclineEventCards` | *(none)* | `RegroupingFrame.step === 'PLAY_EVENT_CARDS'` |
| `DeclineStrategyChoice` | `card` | `RegroupingFrame.pendingStrategyChoices.includes(me)` |
| `UseProgressiveStrategy` | `card` | same roster — the "accept" side of that either/or |
| `DeclinePreemptiveAction` | *(none)* | `PlanningFrame.pendingPreemptiveActionChoices.includes(me)` |
| `DeclineUnexpectedAction` | *(none)* | `PlanningFrame.pendingUnexpectedActionChoices.includes(me)` |
| `DeclineBasePlacement` | *(none)* | `SetupFrame.pendingBaseDecision?.player === me` |

Five of these are **zero-field** — literally `{"@type": X, "player": me}` on the wire. No plumbing
at all beyond the seat injection that already exists.

**`DeclineBasePlacement` is the one Setup command admitted** (maintainer decision: zero-field Setup
commands only). It is already reachable via the Setup area-click chooser's `matchDeclineBase`, but
only if the player clicks an area — and a player who intends to decline has no reason to click one.
That is a genuine discoverability gap, and a zero-field button costs nothing. Every other Setup
command stays out (§ "Excluded").

Two notes the survey surfaced that change how these render:

- **`ChooseSpecialResearchCapability` has no pass.** `PassResearchStep` is *refused* at
  `SPECIAL_CAPABILITY` (`WrongResearchStep`) — the choice is mandatory. Render its ≤2 legal
  candidates as two buttons and **no dismiss**; this is a forced choice, not an offer.
- **`DrawResearchCombatCards` is the cleanest prompt in the game.** At `ResearchStep.COMBAT_CARDS`
  the legal set is exactly it + `PassResearchStep`, mutually exclusive, both auto-advancing the
  cursor. If one case is used to demo the feature, use this one.

### Tier 2 — common but rare (behind the Commands click)

| Command | Fields beyond `player` | Behaviour |
|---|---|---|
| `UseDoubleTime` | `order`, `card` | Plain button — **no target to pick at all** (`groupBy: []`; one revealed order, one granting card) |

> **Tier 2 is nearly empty, and that is a finding worth acting on.** The survey's Tier 2 was
> `{DestroyUnit, DestroyBase, DestroyTransport, UseDoubleTime}`. With the three destroys moved to
> entity clicks (doc 08), only `UseDoubleTime` remains — and it is *rarely* legal rather than
> always-legal-and-boring, so it inverts Tier 2's own rationale: burying it makes the player miss a
> real opportunity rather than sparing them noise.
>
> **Recommendation: keep the two-tier split in the pure classification** (it is a few lines, and
> future commands will want it) **but ship the UI as a prompt strip**: render the "Commands ▲"
> toggle *only when Tier 2 is non-empty*, and auto-expand for `UseDoubleTime`. In practice that
> means the bar today is prompts-only — which is consistent with the brief's own governing rule,
> *"only show it when it's actually needed"*, applied to the toggle itself.
>
> Do not delete the tier machinery to "simplify"; the classification is what keeps a future command
> from silently landing in the wrong place.

### Excluded, and why

| Command(s) | Why |
|---|---|
| The 6 build commands incl. `PassBuildStep` | Build overlay owns them. **Verified, not assumed:** `PassBuildStep` already has a real affordance — the Next-step button (`useCanPassBuildStep` / `submitPassBuildStep`, Iteration 5 doc 09 §2), so excluding it cannot strand a player inside an open Build order |
| The 25 `BattleFrame` commands | Combat UI is planned separately. **Note the exclusion filter must be written as a list, not `spec.phase === 'combat'`** — that would also swallow `UseRecall` (§3.4) |
| `MoveUnit`, `TransportUnit`, `LiftBase`, `UseRecall`, `RevealOrder`, `PlaceOrder`, `PlaceBase` | Map gestures (parts one and prior iterations), not buttons |
| `ExecuteOrder`, `TakeEventCardOption` | **Already have a map gesture** — the order-stack click's post-reveal follow-up (`liveGestures.handleOrderStackClick`). See the flagged counter-argument below |
| `PlayEventCard`, `DiscardCombatCards`, `PlaceStartingForces`, `PurchaseTechnology` | Have an `editable` aspect — §1's rule |
| `DestroyUnit`, `DestroyBase`, `DestroyTransport` | **Moved to entity clicks** (doc 08). Their payload is "which thing on the board", which is a click, not a button |
| `ChooseFaction`, `PlacePlanet`, `PlaceZAxisRoute`, `PlaceBase`, `UsePreemptiveAction`, `UseUnexpectedAction` | Setup / order-placement UIs of their own. Only the **zero-field** `DeclineBasePlacement` is admitted (maintainer decision) |

> **CORRECTION (iteration8, drift-alarm fix)** — `PlayEventCard`'s row above should now be read as
> also covering `ResolveDrawnEventCard`, added upstream in `ui-console`/`rulesEngine` (rulesEngine
> `cf028d6`) well after this doc was written. It is Accelerated Progress's second half — the engine
> parks a mid-resolution drawn card and this command is the only legal way to finish it — and
> ui-console's `catalogOfCommands.ts` gives it the identical `editable: ['eventCardResolution']`
> aspect `PlayEventCard` has, so it excludes for the exact same §1 reason, not a new one.
> `commandsArea.ts`'s `EXCLUDED_COMMAND_TYPES` and this table's row are both amended; no other
> `ALL_COMMAND_TYPES` entry was affected, and the `commandBridge.ts` battle-union alarm doesn't
> apply — `ResolveDrawnEventCard` is Regrouping-phase, not `BattleFrame`.

### Two decided design questions

**(a) `ExecuteOrder` / `TakeEventCardOption` — excluded, and not even bannered.** *Decided:* order
reveal, execution and placement **already have a proper UI integration** — clicking an order stack
or a planet opens the chooser dropdown (`handleOrderStackClick`, `handlePlanetClick`). Nothing about
them belongs in this bar; an earlier draft's "render a prompt banner instead" is dropped too. The
map is the affordance.

This is the same principle that moved destroy out of the bar entirely (§1): **if the command has a
thing on the board it acts on, clicking that thing is the interaction.** The bar is only for
commands with no board target at all.

**(b) The Strategy 4-way choice — bend the rule, but keep it in the bar.** `UseIndustrialStrategy` /
`UseProgressiveStrategy` / `UseSpecializedStrategy` / `DeclineStrategyChoice` are one decision;
under a strict reading two land in Tier 1 and two are excluded for having `editable` aspects,
leaving the player half a decision.

*Decided:* bend the rule **for the Strategy family only** — not for `DiscardCombatCards`, which
stands alone and whose editor exists precisely so players choose *which* cards.

The engine supplies a **canonical** payment (`UseIndustrialStrategy`) and card set
(`UseSpecializedStrategy`) with each offer, so a plain button can submit the offered command
verbatim. Where the player wants to deviate, the refinement UI must appear **somewhere in the
map/HUD** — never by handing off to the console.

**Two different answers, now that the research has landed:**

- **`UseIndustrialStrategy` needs no inline menu at all.** Its payment goes to the **build &
  resource overlay** — the same worker-staging surface every other payment uses
  ([doc 11](./11-strategy-payment.md) §3). The bar's job is one button that opens it, plus the
  paired `DeclineStrategyChoice`. That is strictly better than an inline payment widget, and it
  removes the one piece of new UI this section originally called for.
- **`UseSpecializedStrategy` still needs a card-set picker** (`editable: ['cardSet']` — recover up
  to two Combat cards from discard/draw pile). A card-set choice is not a payment, so the overlay
  is the wrong home. This is the remaining inline case: a small menu on that button reusing
  `sc-console/core`'s **pure** `recoverableCardChoices` helper (the same function
  `CardSetEditor.tsx` drives, not the component — `live/hud/**` may import `core`, and
  `ResolutionEditor`'s `InlinePaymentStep` already established reusing the pure half).
  If it does not turn out small, ship the canonical-only button and record the deviation — a button
  submitting the server's own suggestion still beats a console trip.

`UseProgressiveStrategy` carries only `card` and needs nothing (Tier 1, plain button).

---

## 5. The visibility rule

> **Render nothing at all** when neither tier has a legal command right now.

```
legal ─► filter to COMMANDS_AREA_TIERS keys ─► split by tier
   tier1 non-empty                 ⇒ bar visible, panel auto-expanded showing tier 1
   tier1 empty, tier2 non-empty    ⇒ bar visible, collapsed; click reveals tier 2
   both empty                      ⇒ render null
```

Two consequences to hold on to:

- **Tier 2 never auto-expands.** Clicking "Commands" adds tier 2 *to* whatever tier 1 is already
  showing — the brief is explicit that common commands always cost a click.
- **The expanded/collapsed flag is component-local `useState`**, not a store. It is per-view UI
  state with no other reader — the same reasoning that keeps `menuNav`'s state out of
  `consoleStore` and `CardHand`'s hover state in the component.
- **Collapse automatically when the bar goes empty**, so it does not reappear pre-expanded later
  for unrelated reasons.

Everything recomputes on `useLiveLegalSeq()`, exactly like every other legality-driven affordance.
No caching, no fetch — read `liveStore.legal` synchronously.

---

## 6. Architecture

| Piece | Lives in | Why |
|---|---|---|
| `commandsArea.ts` — the tier table + `commandsAreaEntries(legal)` | `src/live/` | Pure, unit-testable, needs `Command` types |
| `CommandsArea.tsx` + CSS | `src/live/hud/` | **Live-only** — it is driven entirely by `legal`, which does not exist in mock. Siblings: `CommandChooser`, `LiveToasts` |
| Mount | `src/live/hud/LiveHud.tsx` | Already `if (!live) return null`, so **mock mode mounts nothing new** — no listeners, no DOM, byte-identical |

`live/hud/*` may import `sc-console/core` (for `labelCommand`), and `LiveHud` is already the
established host for live-only overlays. This needs **no change to `hud/**` at all** and therefore
no new import-boundary edge — worth stating, because putting this component in `hud/bottom/` beside
`BottomBar` would have needed one and been wrong.

**Labels** come from `labelCommand(cmd, liveLabelCtx())` — the same function the chooser rows use
— never hand-written strings. A hand-written label is a second place the wire's vocabulary has to
be maintained, and it will drift.

---

## 7. Interaction

```
plain button click        → submitAndReport(cmd)   // verbatim; no editable aspect ⇒ direct submit
Strategy button click     → inline menu in the bar (§4(b)); confirm ⇒ submitAndReport
```

Every button in the bar is one of those two. There is no third shape — in particular **no button
enters a map mode**, because no command in the bar has a board target (§1).

- Submit the offered command **verbatim**. Never rebuild a field list — the same discipline
  Iteration 5 doc 09 §7 established for `PassBuildStep` after `useSpecialDiscount` bit it.
- Outcomes go through the existing `reportOutcome` (toast + `consoleStore.notices`), like every
  other gesture.
- **More than one legal candidate of the same type** (e.g. two `DeclineStrategyChoice`s differing
  by `card`) ⇒ **one button per candidate**, labelled by `labelCommand`. Do **not** open the
  chooser popover from here: the bar *is* a list of buttons, and bouncing to a popover from a
  button is the submenu §1 rules out.
- **Assumption** (README §5.2): tier-1 buttons submit **directly**, without the doc 09
  confirmation. They are prompted, expected, and part of normal play. Only destroy confirms.

---

## 8. Test bar

| Test | File | Kind |
|---|---|---|
| `commandsAreaEntries` returns `{prompted: [], common: []}` for an empty legal set | `commandsArea.test.ts` (new) | pure |
| Build and combat commands are never returned, even when legal | `commandsArea.test.ts` | pure — pins §4's exclusions |
| An editable-aspect command is never returned | `commandsArea.test.ts` | pure — pins §1 |
| Two `DeclineStrategyChoice` candidates yield two entries, not one | `commandsArea.test.ts` | pure — pins §7 |
| **Drift alarm**: every `ALL_COMMAND_TYPES` entry is either classified or explicitly excluded | `commandsArea.test.ts` | pure — pins §3.4 |
| `promptedCommandTypes` returns ∅ when the roster names **another** player, non-∅ when it names me | `commandsArea.test.ts` | pure — pins §3.3, the one genuinely new piece of logic |
| Prompted set is keyed on `topFrame['@kind']`, and `UseRecall` is never classified by `spec.phase` | `commandsArea.test.ts` | pure — pins §3.4's drift trap |
| A destroy command is **never** promoted to the prompted tier even when 30 are legal | `commandsArea.test.ts` | pure — pins §4 |
| Both tiers empty ⇒ the component renders `null` | component-level, or a pure `visibility(legal)` extraction | new — pins §5 |
| Mock mode mounts nothing (`LiveHud` already guards) | existing `LiveHud` coverage | regression proof |

Prefer extracting the visibility decision as a pure function over a component test, per the repo's
standing preference (hookup guide §4.4) — `resourceModalPolicy.ts` is the textbook example.
