# 11 — Stream I: event-card payments through the same overlay

**Depends on:** doc 10 §2 (the page-cursor generalization) and, for §5, doc 10's Technology page.

---

## 1. A premise correction, up front

The brief says:

> *"regarding the payment triggered by a strategy — this should probably open our building &
> resource overview modal … the building modal on the right needs to be more dynamic — it should
> show only the build options that the event card provides. Then we use the same payment mechanism
> as during a building command — adding the potential discount that an event card may provide."*

That describes **two different cards**, and only one of them is a Strategy:

| | The card | What it is |
|---|---|---|
| **A** | **Industrial Strategy** — `UseIndustrialStrategy` | Pay a flat **1 mineral + 1 gas → gain 1 conquest point**. **No item is bought. No options to show. No discount.** |
| **B** | **Technological Advance** (and its family) — `PlayEventCard` + a resolution | *"Immediately purchase the technology of your choice **at a discount of 1 resource**."* This is the one with build options and a discount |

So: **A** is worth doing and is much smaller than the brief imagines; **B** is what the brief
actually describes, and is the more valuable of the two. Both belong in the overlay. This doc covers
A in §2–§4 and B in §5.

---

## 2. What Industrial Strategy actually is

Printed text (`EventCardFixtures.java:149-151`):

> *"Strategy. Place in your play area. At the start of each Regrouping Phase: You may spend
> 1 mineral and 1 gas to gain 1 conquest point. You must discard this card if you execute another
> Strategy Event card."*

Effect (`EventCardEffect.java:59-65`):
`OffersConquestPointForResourceCostAtRegroupingOpen(Cost cost, int conquestPoints)`.

Wire: `UseIndustrialStrategy { player, card, payment }`, `editable: ['payment']`, `groupBy: []`.
The decider (`EventCardDecider.java:127-150`) classifies the payment against the effect's own
`cost` and emits `IndustrialStrategyUsed` + `ConquestPointsGained` + `StrategyChoiceResolved`.

Three facts that collapse the design:

1. **There is nothing to choose.** `EventCardTurnQuery.activeStrategyCard` yields **at most one**
   card, so `card` is never a real drill level. `legalUseIndustrialStrategy`
   (`LegalCommandGenerator.java:2384-2414`) returns **exactly one command** with a canonical
   payment. `catalogOfCommands.ts:738-750`: *"the whole choice is 'pay the printed cost or not',
   plus the payment editor."*
2. **There is no discount.** The decider calls the **no-discount** `classifyPayment` overload
   (`EventCardDecider.java:140-141`). Payment must match `Cost(1,1)` exactly — and `paysCost` is an
   equality, so overpaying is rejected exactly as underpaying is.
3. **The cost is not a literal.** Read it off the card's own effect
   (`catalog.eventCardDef(card).effects.find(e => e.kind === 'OffersConquestPointForResourceCostAtRegroupingOpen')?.cost`),
   never a hard-coded `1,1` — `paymentEditor.ts:416-423` is the precedent.

## 3. So the page is degenerate — and that is the right answer

> **Note against [doc 12](./12-inventory-overlay.md).** The Inventory has **three fixed pages**
> (Units / Buildings & Modules / Technology). Industrial Strategy adds no fourth page — it has
> nothing to put on one. It uses the **Staging area and the Resources modal only**, with the cost
> readout and Pay/Decline rendered there. Do not add a page for it.

The right-hand modal has **no tile list to render**: nothing is being bought. What the player needs
is the thing the overlay is actually good at — *staging workers onto resource cards to compose an
exact payment* — plus a way to say no.

**Recommended shape:** a single non-draggable tile reading *"1 conquest point — 1 mineral, 1 gas"*,
the resource modal beside it for staging, and two buttons: **Pay** and **Decline**
(`DeclineStrategyChoice`, which the server offers alongside whenever the player is on the roster).

- **Do not** build a drag-to-staging gesture for it. There is no item to park, and inventing one to
  force symmetry with the Build flow would be ceremony, not consistency.
- **Do not** hard-code the tile's text. Derive the cost per §2.3 so a future card with a different
  cost renders correctly.

> This is a genuine simplification of the brief, taken because the engine leaves no room for the
> richer version — not a scope trim. Say so in the write-up rather than letting it read as an
> unfinished page.

## 4. The trigger and timing — different from every other page

Industrial Strategy fires at **`RegroupingFrame.step === 'DESTROY_BASES_AND_TRANSPORTS'`** with
`pendingStrategyChoices` naming this player (`EventCardDecider.java:236-246`) — and per
`api-reference.md:373-374` **Regrouping Steps 1–7 wait** for that choice.

Two consequences:

- **It is a hard block, not an offer.** The player cannot proceed until they pay or decline. That
  argues for the overlay opening **automatically** here, exactly like doc 06 §1's Build auto-open —
  and it makes the Decline button load-bearing, not decorative.
- **`overlayPageForFrame` gets a `RegroupingFrame` branch**, keyed on
  `step === 'DESTROY_BASES_AND_TRANSPORTS' && pendingStrategyChoices.includes(view.player)`. Note
  this is a **roster membership test, not an `order.owner` test** — `RegroupingFrame` has no order.
  It is the first page whose derivation needs the viewer's own seat, so thread `view.player` (which
  `buildPageForStep` already reads for its ownership guard).

Because the frame itself says whether the choice is still owed, the earlier draft's "trigger flag"
is **unnecessary** — the page opens and closes purely from re-seeded state, with no client-held
bit to go stale. That is strictly better than what this doc proposed before the research landed.

## 5. Where the discount actually lives: card-funded purchases

This is the flow the brief describes, and it is the more valuable half.

**`Technological Advance`** (`EventCardFixtures.java:130-132`): *"Immediately purchase the
technology of your choice at a discount of 1 resource…"*, effect
`EventCardEffect.GrantsTechnology(free: false)`. It reaches the wire as
**`PlayEventCard` + `EventCardResolution.PurchaseTechnologyChoice(techName, payment, addOneToHand)`**
— *not* `PurchaseTechnology`.

Its siblings form a small family, all card-funded purchases:

| Effect | Cards | Payment |
|---|---|---|
| `GrantsTechnology(free: false)` | Technological Advance | discounted by 1 resource |
| `GrantsTechnology(free: true)` | Technological Breakthrough | **free** — cost forced to 0, payment must be **empty** |
| `GrantsBuildingOrModule(free: false)` | Base Construction | discounted by 1 resource |
| `GrantsBuildingOrModule(free: true)` | Brilliant Engineering | free |

### 5.1 How the discount works — and who computes it

`BuildDecider.paysCost` (`:590-601`) accepts a payment that totals the printed cost **exactly**, or
— only when a discount is in force — **exactly one mineral OR one gas less, never both, never two
off one side**. So:

- **A discount is never a requirement.** Full price stays legal. The UI must not force the reduced
  payment.
- **The discount here is implicit — there is no flag on the wire.** Unlike the five construction
  commands' explicit `useSpecialDiscount`, the resolution carries nothing; `EventCardDecider`
  passes `!effect.free()` straight into `classifyPayment`. The client learns of it by reading the
  **typed catalog effect** (`effect.free`), which is exactly what `ui-console`'s
  `grantedPurchaseDiscount()` does (`paymentEditor.ts:479-491`) — *"reads the catalog's typed
  `effect.free`, never the printed name."*
- **The server is always the authority.** It also offers a discounted candidate
  (`canonicalDiscountedPayment`, `LegalCommandGenerator.java:2038-2049`). A client may compose its
  own — `ui-console` does, via `discountPayment()` — but no client computation is authoritative.

> **The one rule to hold:** reading `effect.free` off the typed catalog to *allow* a one-resource-
> short payment is fine and has precedent. Computing a cost by subtracting from a printed price and
> presenting that as *the* price is not. The overlay should show the printed cost and accept a
> payment the server will accept, not redefine the cost.

### 5.2 What it reuses

Almost everything from doc 10: the same Technology page, the same tiles, the same parking space,
the same worker staging. Two differences:

1. **`free: true` means the payment must be empty** — so the page must render a "no payment
   required" state rather than an unpayable zero cost, and submit an empty `payment`.
2. **It is a `PlayEventCard` resolution, not a standalone command.** The submit builds an
   `EventCardResolution.PurchaseTechnologyChoice` inside a `PlayEventCard` — which has
   `editable: ['eventCardResolution']` and is otherwise `ResolutionEditor`'s territory
   (Iteration 5, doc 03). **This is the real cost of §5**, and it is why it is scoped as its own
   milestone: the overlay has to hand a completed resolution back into a `PlayEventCard`, and the
   combinatorial-collapse machinery Iteration 5 built for that flow must not be bypassed.

### 5.3 Recommendation

**Land §2–§4 (Industrial Strategy) first** — it is small, self-contained, and unblocks a hard stop
in the Regrouping phase. **Scope §5 as its own milestone** and be honest that it is the larger of
the two despite being the one the brief described; if the iteration is full, it is the better thing
to defer, because the console's `ResolutionEditor` already handles it today (imperfectly, but it
works) whereas Industrial Strategy's payment currently has no map/HUD surface at all.

---

## 6. Submit

```ts
export function matchUseIndustrialStrategy(legal: readonly Command[]): GestureMatch   // presence-only
export function matchDeclineStrategyChoice(legal: readonly Command[]): GestureMatch   // presence-only
```

Both presence-only — no gesture shape at all, exactly like `matchBuildWorkers`/`matchPassBuildStep`.
Then `submitUseIndustrialStrategyPayment(staged)`, copied from
`submitBuildWorkersPlacement` (the "no map target, composed payment, report the outcome" shape):
`stagedToPaymentWire` → `withPayment(chosen, wire)` → `submitDirect` → report.

**Not** `openConfirmFor` — same documented deviation `submitBuildPlacement` records (the resource
modal *is* the payment editor), and the same no-console-redirect rule (README §5, decision 5).

The payment composer generalizes with **no change to its shape**: `BuildUnit`,
`PurchaseTechnology` and `UseIndustrialStrategy` all carry
`payment: Map<ResourceCardId, Integer>` and all funnel into the *same* `BuildDecider.classifyPayment`.
`BuildDecider.java:514-518` states the intent outright: *"there is no second payment mechanism
anywhere in the rules to reimplement."* `ui-console` already unified them under one `BuildCommand`
union (`paymentEditor.ts:288-299`) — **that existing generalization is the strongest evidence this
whole overlay-reuse plan is well-founded.**

---

## 7. Test bar

| Test | File | Kind |
|---|---|---|
| `overlayPageForFrame` returns `STRATEGY` only when the `RegroupingFrame` is at `DESTROY_BASES_AND_TRANSPORTS` **and** the roster names me | `buildStepFlow.test.ts` | pure — pins §4 |
| …and `null` when the roster names another player | same | pure — the seat test, easy to omit |
| The tile's cost is read from the card's typed effect, never a literal `1,1` | pure cost resolver test | pins §2.3 |
| `matchUseIndustrialStrategy` / `matchDeclineStrategyChoice` are presence-only and select, never construct | `commandBridge.test.ts` | pure |
| The submitted command is the offered one with only `payment` substituted | `liveGestures.test.ts` | new |
| No arithmetic anywhere subtracts a discount from a printed cost | review check | pins §5.1 |
| Mock mode: no Strategy page | `liveReact.test.ts` | new |
