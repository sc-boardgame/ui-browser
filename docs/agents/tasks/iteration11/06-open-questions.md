# 06 — Open questions for the maintainer

Eight questions. **Q1, Q2 and Q7 block work**; the rest have a stated default that the plan proceeds
on if nobody answers. Each says what happens if the answer never comes.

---

## Q1 — Is the options row *inside* the Commands bar, or a separate strip? **(blocks M3)**

R4 says *"options in the button area (the existing bottom-centre Commands area, or a documented
sibling of it — the plan must justify which)"*.

**The plan's answer** ([`01-architecture.md`](./01-architecture.md) §2.2): a **new sibling
component** — `EventCardOptionsRow` in `src/live/hud/`, owning its own store and its own tests, and
therefore *not* an entry in `commandsAreaEntries`' flat list — but **rendered by `CommandsArea.tsx`
as a gesture-owned row**, exactly as `StartingForcesConfirmRow` is
(`src/live/hud/CommandsArea.tsx:147-174`). One bar on screen, one anchor.

**Why the alternative was rejected**: a fully separate `position: fixed` strip would anchor to the
same `bottom: var(--hud-safe-bottom)` (`src/index.css:47`; `12-live-map.md:711-715`) and overlap the
Commands bar. R4's own words are *"options in the button area"*, singular.

**This is a judgment call.** If the maintainer wants a visually distinct second strip — say, a wider
row so long option labels fit — the change is one mount point and one CSS rule;
`EventCardOptionsRow` is written position-agnostic for exactly this reason.

**If unanswered:** the plan's answer is taken.

---

## Q2 — Can a printed `UnitGiftOption` be **labelled** client-side? **(blocks M7's tile design — resolve on day one)**

`GainUnitsChoice` carries only `optionIndex: int` (`EventCardResolution.java:28`) — an opaque
integer. The units a branch grants live in `UnitGiftOption` on the **engine** side. Whether
`sc-console/core`'s `resolutionModelsFor`'s `gainUnits` model (`resolutionEditor.ts:665-691`) exposes
a per-option label or unit list **was not verified for this plan.**

It reads the card def, so it very likely does — but *"very likely"* is not good enough to design a
tile around.

| Answer | M7's tile |
|---|---|
| **Yes** — the model carries units/labels | Real unit names and a real 3D model via `unitModelFor`. Preferred, and M7 is worth its position |
| **No** | *"Option 1" / "Option 2"* with a `[PLACEHOLDER]` model — honest, ugly, correct. **Never guess a unit type from an index.** The real fix is an upstream label accessor, and M7's value drops enough to reconsider it against M6 |

**This is a read, not a build.** Open `resolutionEditor.ts:657-691` and the `ResolutionModel` union
at `:164-210`. **Do it before writing a line of M7.**

**If unanswered:** the placeholder path, and M7 slips behind M6.

---

## Q3 — Does the engine enumerate a **nested** resolution for Informant?

`StealsAndExecutesOpponentsEventCard` (Informant, III `:202`) steals **and executes** the chosen card.
If that card needs a resolution of its own, the submitted `PlayEventCard.resolutions` map would need
a second entry — the wire supports it (`Map<EventCardId, EventCardResolution>`, `Command.java:383`),
but whether `LegalCommandGenerator` enumerates the cross product **was not verified**.

**The plan's default** ([`03-resolution-kinds/11`](./03-resolution-kinds/11-chooseOpponentsEventCard.md)):
the conservative split. Targets needing no resolution become buttons; targets needing one are
reported as filtered out rather than silently dropped. This mirrors what `endDrawsNearModel` already
does (`resolutionEditor.ts:963-972`).

**Worth answering because it may be free.** If the engine *does* enumerate them, Informant becomes a
full bucket-B card with no extra client work — the candidates already carry both entries and the
button submits the whole command verbatim.

**If unanswered:** the conservative split. Correct either way, just possibly narrower than it needs
to be.

---

## Q4 — `addOneToHand`: two buttons, or one button plus a toggle?

`PurchaseTechnologyChoice{techName, payment, addOneToHand}` (`:96-97`). The engine enumerates each
design **twice**, once per flag value. Today the map gesture always names `false`, and *"a player who
wants the card in hand still uses the console's `ResolutionEditor`"*
(`10-known-limitations.md:621-625`).

The tray finally gives the flag a home, but the flag must be decided **before the drag** and carried
on `PlacementDrag` beside `funding` (`src/state/placementStore.ts:164`) — a real edit to a shared drag
shape for two designs.

| Option | Cost | Reads as |
|---|---|---|
| **Two buttons** — *"Buy a technology…"* / *"Buy and add one to hand…"* | lower | two distinct intents, which is what they are |
| **One button + a sticky toggle** in the options row | higher (a second piece of persistent state) | a modifier on one action |

**The plan's default:** M8, optional, designated cut, two buttons if it lands. If cut,
`10-known-limitations.md:621-625` **stays and is re-dated** — not deleted, and not left implying
iteration 11 covered it.

**If unanswered:** M8 is cut and the limitation row is re-dated.

---

## Q5 — Should the `ui-console` nested-resolution gap be raised upstream? **(raise on day one if yes)**

**Verified**: `endDrawsNearModel` (`resolutionEditor.ts:944-980`) does **not** recurse, by design
(`:968-970`), *and* it gates on the broad `needsResolution` rather than `needsResolutionEditor`
(`:971`) — so even a *pick*-shaped nested card (Refinery Bombardement, Rich Vein, Saboteur, Stellar
Maelstrom) is excluded, though its answer is one button. And `ResolutionSelection.endDrawsNear`
(`:232`) has **no field** to carry a nested resolution at all; `toResolution` (`:296-300`) emits only
the two no-nesting shapes.

**So this is a `sc-console/core` model gap, not a front-end gap.** No `ui-browser` change closes it.

Two upstream asks, in dependency order:

1. `ResolutionSelection.endDrawsNear` gains a nested-resolution field, and `toResolution` learns to
   emit it. *(Necessary precondition.)*
2. `endDrawsNearModel` gates on `needsResolutionEditor` rather than `needsResolution`, so pick-shaped
   nested cards become composable. **Cheap, and independently valuable to `ui-console` itself** — it
   removes the same over-filtering from the TUI and the console panel, not just from this tray.

**The plan's default:** file the ask, ship the partial pick with the honest line, record the row.
**Item 2 is worth raising even if item 1 is declined** — it is a small fix that makes the *console*
better today.

**If unanswered:** ship the partial, keep the row. **Raise it on day one regardless** — it is
someone else's review cycle (iteration6 doc 05 §0's standing advice).

---

## Q6 — Should `resolutionSteps.ts`'s pure step machine move to `sc-console/core`?

`src/console/resolutionSteps.ts`'s `buildResolutionSteps` (`:74-89`) and `applyResolutionStep`
(`:97-104`) are pure and UI-agnostic. But **`live/**` may import `console/**` only for
`consoleStore`/`connectionConfig`** (`src/live/importBoundary.test.ts:66-69`), so they are **not
reachable** from `src/live/hud/`.

Three options:

1. **Re-derive from `resolutionModelsFor` in `eventCardPlay.ts`.** *(The plan's default.)* Iteration
   11 needs far less than the step machine: it needs *classify*, not *walk a wizard*. Duplicating the
   walk would be the second-implementation defect; deriving a classification from the same upstream
   helper is not.
2. **Move it to `sc-console/core`.** Correct long-term, another repo's review cycle, and premature
   until a second consumer genuinely needs the whole machine.
3. **Relax the import boundary.** No. That test exists for a reason and `01-architecture.md` §8 lists
   what it protects.

Two facts worth knowing before revisiting this: `buildResolutionSteps` skips a card only on the exact
`{kind:'none'}` sentinel (`:85`) and **does not consult `needsResolutionEditor` at all** — the
pick/form decision lives upstream in `grouping.ts`. And it builds its `ResolutionCtx` without
`player` (`:84`), which disables `techCost`'s own-deck pricing path (`resolutionEditor.ts:879`) for
this frontend.

**If unanswered:** option 1.

---

## Q7 — Confirm the R6 reading. **(blocks M2's acceptance, not its code)**

R6: *"The toggle vanishes when an event card (or no event card) has been selected."*

**The plan reads this as:** the toggle exists only while the *"play an event card?"* decision is
still pending. Once the player has either selected a card **or** declined (chosen to play none), the
toggle disappears along with the card row, because there is no longer anything to show or hide.

**The alternative reading:** the toggle persists after selection, so the player can hide the row while
working through a selected card's options in the button area. This is arguably more useful for R4c/R4d
(the overlay and the staging area both want screen space that the row is occupying).

**The design makes either cheap.** The whole rule is `eventCardTrayVisibility.ts`, a pure function
with its own truth-table test, mirroring `commandsAreaVisibility`'s pure-policy split
(`12-live-map.md:701-703`). Switching readings is **one line plus one test row** — not a rewrite.

**If unanswered:** the plan's reading, with the acceptance box in
[`05-testing.md`](./05-testing.md) §6 flagged as *assumption-dependent* rather than passed.

---

## Q8 — Is `EventCardsInPlay.tsx` really finished for this iteration's purposes?

R8: *"There already is a mechanic for event cards that are placed in the playarea — so I guess this
is fulfilled already."* The plan takes that literally and **does not touch the file** (20 lines,
read-only, hover-only).

One consequence worth surfacing rather than discovering on screen: after M3, a played Strategy card
lands in the play area and renders at `CARD_W_INPLAY = 72` (`src/hud/common/cardSizes.ts:18`) in the
bottom bar, while the tray it just left rendered at whatever R2's constraint produces. **Two sizes
for the same card, half a second apart.** That may read as a glitch or as a deliberate "it moved to
the play area" — it is a visual judgement nobody can make from source.

**Check it in live verification step 4** ([`05-testing.md`](./05-testing.md) §7) and report back. If
it reads badly, the fix is one constant, not a redesign — but it should be a decision, not a
discovery.

**If unanswered:** nothing changes; the file stays untouched.

---

## Q9 — Known inherited defect: the reveal-log guard is a substring scan, not an import check

**Not an iteration-11 defect** — it arrived on `fix/combat-live-play-defects` (the combat live-play
fix branch that precedes this iteration) and is recorded here because iteration 11 will touch the
same guard family, and because it is currently **red on that branch**.

`src/live/skirmishRevealLog.test.ts:425-449` — the guard named *"⭐ specifically: no store,
projection, gate, gesture or command builder imports it"* — asserts, over a hardcoded file list:

```ts
expect(text.includes('skirmishRevealLog'), `${rel} must not read the battle log`).toBe(false)
```

That is a **substring scan of the file's whole text, not an import check**, so it fails on any file
that merely *names* the module in prose. `src/hud/combat/combatCardFace.ts:21` now does exactly
that — an accurate comment explaining how the per-row reveal composes with the new `ownerConfirmed`
rule introduced by the "hide own placed cards after confirm" fix. **There is no import**;
`combatCardFace.ts:255` is that file's only import (`CardId`, from `engine/types`).

**The invariant itself is intact.** The adjacent exact-set importer guard at
`skirmishRevealLog.test.ts:419-422` — which resolves real importers rather than scanning text, and
is the genuine structural check — **passes**. The failing assertion is the deliberately redundant
belt-and-braces sibling, whose own comment describes it as *"Named explicitly (and so redundantly
with the test above) so a failure says WHY."* So this is a false positive, not a leak of the battle
log into the face decision.

**Status: left unfixed by maintainer instruction.** Consequence: `npm test` on
`fix/combat-live-play-defects` is **1 failed / 5290 passed (220 files)** and any PR from that branch
shows a red check.

**Two ways out, when someone chooses to take them:**

1. **Tighten the guard to match import syntax** — static `from '…skirmishRevealLog'`, dynamic
   `import('…')`, and `require('…')`. Preserves the comment's documentation value and still forbids
   every real import. Costs a little regex care: a naive `from` match would miss the dynamic forms,
   which would weaken an alarm this repo relies on.
2. **Reword the comment** to avoid the literal token. Preserves the guard's bluntness exactly, at
   the cost of a vaguer cross-reference — the comment's value is precisely that it names the module.

**Why it matters to iteration 11 specifically:** this plan adds new pure `legal`-reading modules
(`eventCardPlay.ts` and the matchers in `01-architecture.md`) that will want the same
"read-only display path, never a second writer" protection. Copying this guard's substring form
would propagate the same false-positive class. Prefer form (1) for any *new* guard, whichever way
the existing one is ultimately resolved.

---

[README](./README.md) · [01 — architecture](./01-architecture.md) ·
[02 — card taxonomy](./02-card-taxonomy.md) ·
[03 — resolution kinds](./03-resolution-kinds/README.md) · [04 — milestones](./04-milestones.md) ·
[05 — testing](./05-testing.md)
