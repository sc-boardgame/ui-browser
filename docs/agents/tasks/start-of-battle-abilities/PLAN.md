# Start-of-battle abilities — from an invisible button-area option to a card surface

## 0. Scope

The combat viewport's **step 2** (`START_OF_BATTLE_ABILITIES`, engine `BTL-BG-030`). Every battle
passes through it, twice — once awaiting the ATTACKER, once the DEFENDER
(`BattleDecider.java:99-112` opens it; `:394-405` hands over; there is no auto-skip). Today the only
affordance the viewport offers there is **Pass**.

---

## 1. Why "there are never options" — the actual defect

It is not a subtle predicate bug. It is a **classification** in `src/live/commandBridge.ts`:

```
CONSOLE_ONLY_BATTLE_COMMANDS = {
  UseStartOfBattleAbility:            { label: …, where: 'console' },
  UseEventCardStartOfBattleAbility:   { label: …, where: 'console' },
  UseConsume:                         { label: …, where: 'console' },
  …
  UseRetreatEventCard:                { label: …, where: 'console' },
}
```

Those four are the entire card-bearing half of step 2. Being in that table means:

1. **No gesture exists.** `VIEWPORT_DRIVEN_BATTLE_COMMANDS` has only `PassStartOfBattleAbilities`
   for step 2, and `CombatCommands.tsx` renders exactly one step-2 control (the Pass button, gated
   on `combatBattlePassCandidate() !== null`). There has never been code that could show an ability.
2. **Even the fallback notice is suppressed.** `CombatCommands`'s arm-2 filter drops every
   `CONSOLE_ONLY_BATTLE_COMMANDS` row from the stall banner whenever `combatHasDrivableAction()` is
   true — and at step 2 it always is, because `PassStartOfBattleAbilities` is always legal for the
   awaited seat. So the banner that would have said *"use a start-of-battle ability — use the
   console panel"* is filtered out by construction, in the one step where it was the only pointer to
   the feature.

Net effect on screen: a bar reading *"Defender (Arcturus): use or pass start-of-battle abilities"*
with a single **Pass** button and no trace of the abilities the server is actually offering. That is
the reported *"there are never options"*.

Which step-2 commands the engine actually offers (`LegalCommandGenerator`):

| Command | Card | Multiple options per card? |
|---|---|---|
| `UseStartOfBattleAbility` (`:1217`) | play-area Technology (`CardId`) | yes — `paymentOptions` can yield a worker payment *and* a token-assisted one |
| `UseConsume` (`:1297`) | play-area Technology (`CardId`) | yes — destroy a worker, or any own unit in the contested area |
| `UseEventCardStartOfBattleAbility` (`:1338`) | Event card in play area (`EventCardId`) | no |
| `UseRetreatEventCard` (`:1368`) | Event card in play area (`EventCardId`) | yes — one per destination area |
| `PassStartOfBattleAbilities` (`:1396`) | — | no |

Out of scope (deliberately, and recorded here): `UseGuardToken` and `UseHeroStartOfBattleAbility`
(engine `:585`/`:612`) and `ChooseStartOfBattleForcedDestroyTarget` are **not in `ui-console`'s wire
model at all** — no `Command` variant, no `COMMAND_SPECS` entry, no `commandsArea.ts` exclusion. They
cannot be matched or labelled from this repo until that model grows them, and they are not
card-shaped anyway (a token; a unit). They would surface through `undrivenBattleCommands`' arm 4 (an
unrecognised type) exactly as they do today.

---

## 2. The refactor

**Cards on screen, big and readable. Click a card = pick that ability. Button area = Cancel /
Confirm. A hide toggle at the top, modelled on `EventCardTray`'s.**

### 2.1 One tile = one command

An offer is **one legal command**, not one card. A Consume card offering "destroy a worker" and
"destroy Zergling a3" renders as two tiles of the same card, each captioned with the console's own
`labelCommand` text. This is what removes the need for any sub-chooser in the button area (the
maintainer's *"button area should only be used for Cancel / Confirm"*), and it keeps every submit
verbatim — nothing in this repo composes a step-2 command, it only selects one out of `legal`.

Two rules keep that honest:

* **Indistinguishable duplicates collapse.** Two candidates for the same card whose `labelCommand`
  text is identical are the same choice as far as any player can tell; the first is kept. In
  practice this is the `UseStartOfBattleAbility` payment pair — the engine offers the canonical
  worker payment first and the token-assisted variant second, and `labelCommand` cannot tell them
  apart (`use start-of-battle ability <name>`). **Known limitation, recorded:** this surface
  therefore always submits the canonical payment; the console panel (menu → Open Console) remains
  the way to pay with resource tokens. The alternative — pricing a `PaymentWire` client-side to
  caption the two — would be this repo's first client-side payment derivation on a combat command,
  for a Brood War-only nicety.
* **Captions only where they disambiguate.** A card contributing exactly one tile shows no caption
  (the card face already names it); a card contributing several shows each tile's own label.

### 2.2 New / changed files

| File | Change |
|---|---|
| `src/live/startOfBattleAbilities.ts` | **new, pure.** `startOfBattleOffersFromLegal(legal, ctx)` → `StartOfBattleOffer[]` (`{ key, cardId, detail, command }`), plus the `sc-console/core`-free projection `StartOfBattleAbilityCard` (`{ key, cardId, detail }`) and `offerByKey`. Owns the id mapping (`uiEventCardId` for the two Event-card commands, identity for the two Technology ones), the stable key, the dedupe and the caption rule. |
| `src/live/commandBridge.ts` | move the four types from `CONSOLE_ONLY_BATTLE_COMMANDS` to `VIEWPORT_DRIVEN_BATTLE_COMMANDS`; add `matchStartOfBattleAbilities(legal)`. The union both tables must equal is unchanged, so the standing drift alarm still holds. |
| `src/live/liveGestures.ts` | append-only section: `combatStartOfBattleAbilities()` (the projected list) and `submitCombatStartOfBattleAbility(key)` (verbatim submit, silent no-op on a stale key — the same degrade every gate-pre-checked gesture here uses). |
| `src/live/hud/startOfBattleAbilityStore.ts` | **new.** `{ selectedKey, hidden, select (toggles), clear, setHidden }` — `eventCardPlayStore`'s shape exactly, and its reasoning (two readers: the card surface and the button area). |
| `src/live/liveReact.ts` | append-only hook `useStartOfBattleAbilities()` → `readonly StartOfBattleAbilityCard[]`, empty outside live mode / off step 2 / for a spectator. |
| `src/hud/combat/combatAbilityCardLayout.ts` | **new, pure, DOM-free.** `startOfBattleCardWidthPx(vw, vh)` — the mobile/desktop sizing, with its own test (the `bottomCardSizes.ts` convention). |
| `src/hud/combat/CombatStartOfBattleAbilities.tsx` + `.css` | **new.** The card surface: a top toggle (`Start-of-battle abilities ▴ hide / ▾ show`) pinned under the header band, and a centred, wrapping, scrollable row of `<Card>`s. Selected tile is outlined. |
| `src/hud/combat/CombatChrome.tsx` | mount it as a floating sibling (no sixth band — H7 unchanged). |
| `src/hud/combat/CombatCommands.tsx` + `.css` | step 2 gains **Confirm** (a card is selected) and **Cancel** (clears the selection); **Pass** stays and is shown while nothing is selected — it is the engine's required decline and the only way the step ever closes. |

### 2.3 What the button area shows at step 2 (live, awaited seat, not spectating)

| State | Controls |
|---|---|
| a tile is selected | **Confirm** (submits that exact command) + **Cancel** (deselect) |
| tiles on offer, none selected | **Pass**, plus a one-line hint that a card above can be chosen |
| no tiles on offer | **Pass** (today's behaviour, byte-identical) |

`Cancel` never submits anything; `Pass` keeps its current verbatim-submit path.

### 2.4 Lifetime rules (all in the component, never the store — `EventCardTray`'s split)

* `hidden` resets to `false` on every empty→non-empty transition of the offer list, so a hide from
  the attacker's turn never leaks into the defender's, or into the next battle.
* the selection is dropped whenever its key is no longer in the offer list (a reseed withdrew it).
* no click-away deselect. `EventCardTray` deleted its own for a reported defect (pressing the board
  cancelled the thing being targeted); Cancel is the one way back.

### 2.5 Mobile and desktop

* `startOfBattleCardWidthPx(vw, vh) = clamp(96, min(0.34·vw, 0.30·vh), 240)` — one formula, both
  axes, so a phone in landscape (852×393 → 118px) is handled by the same `vh` term that keeps a
  short desktop window honest. 1280×720 → 216px; 1920×1080 → 240px (capped); 393×852 → 134px.
* The row wraps and the stack scrolls (`overflow-y: auto`, `touch-action: pan-y`) — the same
  mechanism, and the same reason, as `.event-card-tray__stack`.
* The stack is bounded by the header band above and the hands band + button area below, so it never
  covers the controls that act on it. The one licensed width gate (`PHONE_MEDIA_QUERY`, verbatim per
  `phoneViewport.test.ts`) tightens those insets on a phone.
* Portal-enlarge is off (`enlargeOnHover={false}`, no `forceEnlarged`): the pop layer is
  `--z-hud-pop` (40) and the combat modal is `--z-pop-raised` (45), so an enlarged card would render
  *behind* the viewport. The tiles are big in place instead — which is the ask.

---

## 3. Tests (mandatory, layered like the rest of the repo)

1. `src/live/startOfBattleAbilities.test.ts` — the pure core: all four command types map to the right
   UI `CardId` (including the `uiEventCardId` namespacing); non-step-2 commands are ignored; keys are
   stable and distinct; indistinguishable duplicates collapse; captions appear only for a card with
   several distinct tiles; `legal` order is preserved; an empty `legal` gives `[]`.
2. `src/hud/combat/combatAbilityCardLayout.test.ts` — the sizing formula at the reference viewports,
   floor and cap included.
3. `src/live/commandBridge.test.ts` — extend the existing allowlist block: the four types are now
   viewport-driven, are not console-only, and a legal `UseStartOfBattleAbility` therefore no longer
   lights the stall banner. (The union-equality alarm is untouched and must still pass.)
4. `src/hud/combat/CombatStartOfBattleAbilities.test.tsx` — renders nothing in mock mode / off step 2
   / with no offers / for a spectator; renders one tile per offer with the right card ids; clicking
   selects and re-clicking deselects; the toggle hides and restores the row; a reseed that withdraws
   the selected offer drops the selection; `hidden` self-heals on the next empty→non-empty edge.
5. `src/hud/combat/CombatCommands.test.tsx` — extend the step-2 block: Pass while nothing is
   selected; Confirm + Cancel once a tile is selected; Confirm submits the server's own command
   **verbatim** (`toBe`, not `toEqual`) and writes nothing to `combatStore`; Cancel submits nothing;
   a spectator gets none of the three.

`npx vitest run` must stay fully green — 332 files / 7358 tests at baseline.

---

## 4. As implemented

Landed as planned, with four notes where the code says something the plan did not.

1. **The button area keeps Pass.** The plan's §2.3 table already said so; recording it here because
   it is the one place the implementation reads against the maintainer's literal words (*"the button
   area should only be used for Cancel / Confirm"*). `PassStartOfBattleAbilities` is the engine's own
   decline and the ONLY way step 2 ever closes — `battleInitEvents` opens it awaiting the attacker
   and `closeStartOfBattleTurn` only advances on an act, with no auto-skip — so removing it would
   make a live battle unfinishable from the viewport. It shows while nothing is selected, steps
   aside the moment a tile is, and Cancel is what gets back to it.

2. **The hint reads the hide flag.** *"Or select the card above"* is a false statement once the
   player has put the cards away, so `CombatCommands` reads the same `hidden` bit the toggle writes
   and says *"Or show the 2 cards above"* instead.

3. **The `vh` coefficient is 0.28, not a round 0.30.** The surface floats between the header band
   and the hands band plus the button area's allowance, so the strip it gets is well under the
   viewport height; at 852×393 a 0.30 card filled that strip exactly. Both the phone and the desktop
   case are now asserted against the same insets the stylesheet uses, so a retune that makes a tile
   taller than its container fails a test rather than shipping.

4. **`CombatCommands`'s own live-import assertion was narrowed.** It allowed exactly
   `liveGestures`/`liveReact`/`commandBridge`, as a proxy for its real rule — never a live overlay
   *component* (`live/hud/CommandsArea.tsx`, which that file's H4 header argues at length is not
   reusable here). A live-local `*Store` is data, not UI, and `hud/event/EventCardTray.tsx` already
   takes exactly that edge to `live/hud/eventCardPlayStore`. The rule is now stated as what it always
   meant, with a second assertion pinning the component half directly.

Two housekeeping items the change required: the new stylesheet is registered with
`phoneViewport.test.ts`'s breakpoint sweep and `touchAction.test.ts`'s scroll-container sweep (both
are two-sided — an unregistered file fails them). And a NUL byte that had been written in place of a
space in two string separators was replaced; behaviourally identical, not something to leave in a
source file.

**Docs updated in the same change:** `docs/design/ui-design/15-combat-viewport.md` gains §15.16 and
has its §15.9/§15.11/§15.13 corrected (§15.13's console-only list was already stale about the
cloak-withdrawal pair; that is noted rather than silently rewritten), and
`docs/design/ui-design/10-known-limitations.md` records the payment limitation and the three step-2
commands `ui-console`'s wire model does not carry at all.

**Verification:** `npx vitest run` — 335 files, 7437 tests, all green (7358 at baseline);
`npx tsc` clean on both projects; `oxlint` clean. Every new behavioural test was mutation-checked —
break the id namespacing, the stale-selection drop, the hide self-heal, the selected-key validation
or the Pass gate, and a named test fails.

---

## 5. Follow-up: two maintainer questions, and the defect the second one found

**"Is there any start-of-battle ability that requires payment?"** — Yes, exactly one, and knowing
which one narrows §4's recorded limitation from "a Brood War-only nicety" to something much smaller.
`Ability.GrantsBattleWideDetectorForCost` has a single instance in the whole catalogue:
**Observers** (Protoss play-area technology, *"At the start of the battle: You may pay 1 gas…"*,
`TechCardFixtures.java`, `Cost(0, 1)`). Every other step-2 ability is free — Scanner Sweep pays by
returning its own card (`GrantsBattleWideDetectorForCardReturn`), and Consume, the forced-destroy
pair, Restoration and both Event-card abilities all carry an empty payment. So the
indistinguishable-duplicate collapse fires for **one card, under Brood War, only while that player
holds a gas resource token**. Base game: never — `paymentOptions` returns a single candidate,
because `tokenAssistedPayment` needs `Player.resourceTokens`, which has no producer there.

**"Did you account for overflow? Eg. if a user on the phone has 5 start-of-battle abilities?"** — No.
That was a real defect, now fixed.

The stack centred its content with `justify-content: center` plus a `margin: auto 0` on the row.
Centring OVERFLOWING content in a scroll container spills it out of *both* ends while only the bottom
end is reachable, because `scrollTop` cannot go negative. Measured in real Chromium against the
shipped stylesheet — **18 of 32** viewport/offer-count/caption combinations lost content:

```
FAIL phone portrait 393x852   n=5 detail=n  scroll=595/557  firstTop@0=-38.7   <- the reported case
FAIL phone portrait 393x852   n=3 detail=y  scroll=622/557  firstTop@0=-65.0
FAIL small phone 320x568      n=5 detail=y  scroll=645/331  firstTop@0=-314.3
FAIL desktop 1280x720         n=8 detail=n  scroll=529/422  firstTop@0=-107.2   <- not phone-only
```

`firstTop@0` is where the first tile sits with the stack scrolled as far up as it goes; negative
means unreachable. **Fix:** `justify-content: safe center` — the CSS Box Alignment keyword built for
exactly this — with a bare `flex-start` declaration *before* it, so a browser that doesn't know
`safe` degrades to top-aligned-but-reachable rather than back to the defect. The row's `margin: auto`
is gone (the other half of the trap). After: **0 of 32**. Five candidate fixes were compared in the
browser before picking this one; `flex-start` alone also fixes it but loses centring when content
fits, and `margin: auto` alone works in this Chromium but relies on a behaviour with a worse history.

**The wider lesson, recorded in `10-known-limitations.md`:** *no* test in this suite could have caught
this. jsdom implements no layout — `scrollHeight` and every rect are zeroes — so an unreachable scroll
container passes the entire suite. The in-suite guards added here are CSS text assertions (they stop
this specific mistake recurring silently, and both were mutation-checked); the real measurement is
`verify-overflow.mjs` beside this plan, the layout-engine sibling of the two shipped
`verify-geometry.mjs` scripts. Re-run it after touching the stylesheet or the width formula.

### Adjacent finding — since FIXED, and the earlier account of it was partly wrong

**What is true.** `PaymentWire` was `MapEntry<ResourceCardId, number>[]`, which is the shape the
engine's payment-carrying commands had *before* its BW2 milestone replaced them with
`engine.command.Payment(Map<ResourceCardId,Integer> workers, Map<ResourceType,Integer> tokens)`.
`rulesEngine/docs/api-reference.md`'s own status blockquote calls that *"the expansion's one
wire-contract break"*. The server's codec is a generic reflection pass over
`Class.getRecordComponents()`, so a two-component record encodes as `{"workers": …, "tokens": …}`
and `IdCodec.decodeRecordObject` refuses anything else — a bare array is a `DecodeError`, i.e. HTTP
400 on submit. So every payment `ui-console`/`ui-browser` composed was unsubmittable and every one
they read summed to zero.

**⚠ CORRECTION to the first account.** It said this was a `ui-console`-and-`ui-browser` problem.
The drift starts one repo earlier: **`server` has not absorbed BW2 either.** Its
`CommandCodecRoundTripTest` still constructs `Command.BuildWorkers(…, PAYMENT, …)` from a
`private static final Map<ResourceCardId, Integer> PAYMENT`, which cannot compile against the
current engine, and its `purchasePaymentMapEncodesAsArrayOfEntries` still asserts *"a Map must
encode as an array of {key,value} entries"*. Its MAIN sources are unaffected — they never name
`Payment`, because the codec is reflective — so the server still serves the new shape; it is the
tests that are stale, which is exactly why no drift alarm fired for BW2 anywhere down the chain.
**That repo needs its own pass, and this session could not do it**: the engine and server require a
Java 24 toolchain and only Java 21 is installed here, so nothing Java could be compiled or run.

The claim that `costFromOfferedPayment` *"throws on an object"* was also wrong — `for…of` over
`payment ?? []` where `payment` is an object would throw, but the call sites pass it through a
`?? []` that never fires, so it silently summed to `{0, 0}` instead. Silent, not loud, which is the
worse of the two.

**This surface was and is unaffected**, which is worth being explicit about: it submits the command
**verbatim** as it came off `legal`, so whatever shape the server sent round-trips by construction,
and the offer key goes through `idKey`, which walks an object or an array identically.

**The fix**, in the two repos with a runnable test suite:

* `ui-console` — `PaymentWire` is now `{workers, tokens}`, with a new `commands/payment.ts` holding
  the shape (`paymentOf`/`workerAssignmentsOf`/`resourceTokensOf`/`EMPTY_PAYMENT`) beside
  `paymentEditor.ts`'s semantics. Two behavioural consequences beyond the shape: `toWire` now
  carries a seeded candidate's resource tokens through an edit instead of dropping them (dropping
  them turns an accepted payment into `IncorrectResourcePayment`, since tokens shave their type off
  the cost *before* the workers cover the remainder), and `paymentTotals` counts tokens (summing
  only the workers reported a token-assisted candidate as underpaying, which printed a too-low price
  and made `discountPayment` refuse a discount it should apply).
* `ui-browser` — `stagedToPaymentWire` composes the new shape; `costFromOfferedPayment` reads the
  worker half and counts the token half through the same `{mineral,gas}` → `{crystal,gas}` bridge it
  already owns.
* `workerAssignmentsOf` also accepts the pre-BW2 bare array, documented as **transitional and
  read-only**. That is not defensive programming against a hypothetical — it is keyed to the server
  lag established above, and without it such a payload reads as `undefined → []` and prices
  everything at **zero**, a wrong number presented as fact.

**Not verified against a running server.** The deployed instance is unreachable from this
environment (the egress proxy refuses the host) and no Java toolchain is available to build one, so
the change is measured against the engine's documented contract and the server's codec rather than
against live traffic.
