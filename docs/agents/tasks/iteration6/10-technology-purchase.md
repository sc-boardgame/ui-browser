# 10 — Stream H: technology purchase through the build overlay

**Goal.** During a Research order's `TECHNOLOGY` step, the right-hand modal lists the technology
cards on offer. Drag one into the parking space, pay for it by staging workers onto resource cards
exactly as for a unit, drag it out of the parking space, and a real `PurchaseTechnology` is
submitted. One overlay, one cart, one payment system — for builds *and* research.

**The thesis:** this is mostly a **generalization**, not a new subsystem. The overlay already
has a page cursor derived from the engine, a drag-to-park cart with six item kinds, a worker-staging
payment composer, a "drag out of parking = submit" release rule, and a Next-step button. Technology
adds a seventh kind and a second frame that can drive the page. The genuinely new work is
**the art manifest** (§8), which is bigger than it looks.

---

## 1. What already exists, and is reused unchanged

| Piece | File | Reused for technology as-is? |
|---|---|---|
| Overlay open/close + resource-modal coupling | `hud/build/BuildOverlay.tsx` | **Yes** — including doc 06 D1's auto-open (§2.3) |
| The cart (add / move / remove / restore) | `hud/build/buildStore.ts`, `buildComposition.ts` | One new `PlacedItemKind` — but **single-slot on this page**, see §3.3 |
| Drag a tile → parking | `buildDragApi.ts` / `BuildDragContext.tsx` (`target: 'toParking'`) | **Yes**, no new controller |
| Draggable source tile with flat art | `hud/build/ImageTile.tsx` | **Yes** — it already accepts every non-`unit` kind plus a `src` |
| Parked-item rendering | `buildModels.tsx`'s `ModelView` | One new early-return branch, same shape as `'building'` |
| Worker staging → payment | `state/buildStagingStore.ts`, `live/buildPayment.ts`'s `stagedToPaymentWire` | **Yes, unchanged** |
| "Released outside the parking rect ⇒ submit" | `hud/build/placementDrag.ts`'s `isSubmitRelease` | **Yes** — technology has no map target, so it is the `BuildWorkers`/building/module shape, not the unit/base one |
| Cart rollback on rejection | `buildStore.restoreItem` | **Yes** |
| Page-change clearing | `live/buildStepFlow.ts`'s `handleBuildStepChange` | **Yes**, once the page type widens |

**No new drag controller, no new payment editor, no new modal.** If a stream finds itself adding
any of those, it has diverged from this plan.

---

## 2. The one structural change: the overlay's page is no longer Build-only

### 2.1 Today

`live/buildStepFlow.ts`:

```ts
export type BuildPage = 'UNITS' | 'UPGRADES' | 'BASE'

export function buildPageForStep(view: WirePlayerView): BuildPage | null {
  const top = topFrame(view)
  if (!top || top['@kind'] !== 'BuildFrame') return null
  if (top.order.owner !== view.player) return null   // ← load-bearing, see §2.2
  return top.step
}
```

### 2.2 The generalization

```ts
/** The overlay's page. `UNITS`/`UPGRADES`/`BASE` are verbatim the engine's `BuildStep`; `TECHNOLOGY`
 *  is the Research order's own purchasing step. Absence of a page is still `null` from the deriving
 *  function, never a member of this union. */
export type OverlayPage = 'UNITS' | 'UPGRADES' | 'BASE' | 'TECHNOLOGY'

export function overlayPageForFrame(view: WirePlayerView): OverlayPage | null {
  const top = topFrame(view)
  if (!top) return null
  if (top['@kind'] === 'BuildFrame' && top.order.owner === view.player) return top.step
  if (top['@kind'] === 'ResearchFrame' && top.order.owner === view.player) {
    return top.step === 'TECHNOLOGY' ? 'TECHNOLOGY' : null
  }
  return null
}
```

Three things to preserve, each already load-bearing in the existing function:

1. **The `order.owner === view.player` guard.** `flow.stack` is global — a frame on top may belong
   to *another* player's order. The existing comment says so explicitly. **Replicate it for
   `ResearchFrame`**, or the overlay will open on an opponent's research turn.
2. **`topFrame`, not `findFrame`.** Only the innermost, currently-resolving frame can be awaiting
   this player's next command.
3. **Return `null` for the other Research steps.** `COMBAT_CARDS` and `SPECIAL_CAPABILITY` have no
   purchasing UI — `COMBAT_CARDS` is the Commands-area prompt (doc 07 §4) and
   `SPECIAL_CAPABILITY` is a mandatory two-way choice. The overlay must **not** open for them.

Renaming the type and function is the honest move (they are no longer Build-specific); do it
wholesale in one commit rather than leaving a `BuildPage`-named thing that also means research.
The call sites are `liveReact.useBuildPage`, `BuildOverlay.tsx:88` **and `BuildingModal.tsx:346`**
— three, not two.

### 2.2.1 The coupling that will break if you only widen the page function

`buildStepFlow.ts` has a **second** frame reader with a deliberately identical null contract:

```ts
export function buildSpecialOrderInfo(view: WirePlayerView): BuildSpecialOrderInfo | null
```

Its doc comment states the invariant explicitly: *"`null` under the exact same conditions
`buildPageForStep` returns `null` (no open frame, or it isn't the viewer's own), **so a caller can
gate rendering on `page !== null` and this together without them ever disagreeing**."*
`BuildingModal.tsx:346-348` consumes both in exactly that way.

**Widening the page function alone breaks that invariant.** On a `ResearchFrame` the page would be
`'TECHNOLOGY'` (non-null) while `buildSpecialOrderInfo` returns `null`, so a caller relying on
"they never disagree" gets a null it never had to handle before.

The fix is one line and one comment, not a refactor: make the special-order info's own contract
explicit — *"non-null only for a `BuildFrame`; `null` on any other page"* — and have
`BuildingModal` gate its special-order banner on `specialOrderInfo !== null` rather than on
`page !== null`. **Do this in the same commit as the widening**, and update that doc comment, or
the next reader inherits a stale invariant that used to be true.

### 2.3 What the generalization gets for free

- **Auto-open.** Doc 06 §1.2's one-line addition keys on `page` transitioning `null → non-null`.
  Widen the derivation and a Research order opens the overlay by itself, with the resource modal
  alongside it — exactly the behaviour the user asked for on the build side, now consistent.
- **Cart clearing on step change.** `handleBuildStepChange` fires on any page transition, so
  moving `TECHNOLOGY → null` (order closed) clears the cart, pending placement and staged workers,
  and closes the overlay. No new lifecycle code.
- **The step-derived discipline.** The page is still never a local counter (Iteration 5 doc 09's
  central decision). Research inherits that for free.

> ⚠️ **Superseded on that last point by [doc 12](./12-inventory-overlay.md) §1.2.** The Inventory
> has **three fixed pages with manual navigator arrows**, so the visible page *is* local state after
> all. The reconciliation: the engine-derived value here still exists and still auto-**selects** a
> page when the step changes, and it remains the sole authority for what the Next Step button acts
> on — but the player may then navigate away. Build `overlayPageForFrame` exactly as specified
> below; just do not wire it as the *only* input to which page renders. Doc 12 §1.2 has the full
> policy.

---

## 3. The Technology page

> **Restructured by [doc 12](./12-inventory-overlay.md) §7.** The right-hand modal becomes the
> unified **Inventory** with three fixed pages, and Technology is page 3 — split into
> "In Deck" and "Available" areas with `<inPlay>/<total>` and cost annotations. **Doc 12 §7 also
> records a hard data problem with that split** (the technology deck is redacted), which must be
> resolved before the page is built. Everything below about *where the tile list comes from*, the
> single-slot cart, cost resolution and submit is unchanged by that restructuring.

### 3.1 Tiles come from `legal`, never the catalog

Mirror `purchasableBuildingsFromLegal` / `purchasableModulesFromLegal` (`commandBridge.ts`) exactly:

```ts
/** Distinct technologies currently on offer via a legal `PurchaseTechnology` — the Technology
 *  page's ENTIRE source of truth. Rendering the catalog and filtering client-side would
 *  re-implement the engine's own "which technologies has this player not yet bought, and can they
 *  afford the prerequisites" logic; enumerating `legal` implements none of it. Preserves `legal`'s
 *  order; de-duplicates. */
export function purchasableTechnologiesFromLegal(legal: readonly Command[]): string[]
```

plus the reactive `useTechnologiesOnOffer()` in `liveReact.ts`, mirroring `useBuildingsOnOffer`.

**Here it is not merely the right pattern — it is the only possible one.**
`Player.technologyDeck` is **redacted to empty for every viewer, including its own owner**
(`rulesEngine/.../view/PlayerView.java:77-88`: *"identity is never exposed for either
`combatCardDrawPile` or `technologyDeck`, for any viewer including the pile's own owner — both are
blanked to empty uniformly"*; only the opaque `technologyDeckSizes` survives). `ui-console`'s own
`playerTechnologyDeck` helper says so in its doc comment: *"**Expect `undefined` against a real
server.** … production must not depend on it."*

So there is no catalog-plus-view path to "which technologies can I buy" even if someone wanted one.
`legal` is the only source that exists.

### 3.2 `techName` is a printed **name**, not an id

`PurchaseTechnology.techName` is a bare `String` — the printed design name, shared by every physical
copy of that design (`CardDef.java:93-97`: *"a non-implying bundling tag only … never used to infer
shared cost or effect"*). `catalogOfCommands.ts:311-327` declares it an open catalog-driven enum with
no `enumValues`, and warns: *"Do NOT invent a `techNameId` kind."*

One consequence worth surfacing in the UI: **buying a name buys every copy of it in your deck**,
paying once (`RCH-BG-050`; `Command.java:337-341`). The tile represents a design, not a card.

### 3.3 The parking space is SINGLE-SLOT here — the sharpest difference from a Build order

**A successful `PurchaseTechnology` closes the Research order.** `ResearchDecider.java:133-138`
emits the purchase, then either `OrderReturned` (ordinary order) or `ResearchStepAdvanced` to
`SPECIAL_CAPABILITY` (special order). `ResearchStep.java:14` calls it *"a single, all-or-nothing
action"*, and there is **no counter and no limit field on `ResearchFrame`** — the step cursor is the
limit.

So, unlike the Build cart which accumulates many items across a step:

- The Technology page's parking space holds **at most one** technology.
- Dragging it out submits, and the order ends. There is no "buy three technologies then done".
- **Enforce this by construction, not by a rule check**: when a technology is dragged into the
  parking space, replace any technology already there rather than appending. That is a cart-shape
  decision (`buildStore`), not a legality judgement — the server would reject the second purchase
  anyway, but letting the player park two and then discover only one can be bought is a bad
  gesture.

### 3.4 One page, so the page strip is trivial

The Build order has three sub-steps and therefore a real Next-step flow. Research's purchasing step
is **one page**. The overlay's existing page rendering handles this without special-casing. There is
no "Technology page 1 of 1" chrome to build.

### 3.3 The tile

`<ImageTile kind="technology" src={<card art>} label={<printed name>} technologyId={…} />`.

`ImageTile` already takes `kind: Exclude<PlacedItemKind, 'unit'>` plus `src`/`label`/`color`, and
already carries per-kind id props through the drag (`buildingDefId`, `moduleDefId`). Add
`technologyId?: string` alongside them, following that file's existing convention.

**Technologies are cards, not markers** — so unlike a building's cropped front face, the art is a
whole card image with the standard card aspect. Consider whether the tile should render via
`hud/common/Card.tsx` instead of a bare `<img>`: the hookup guide §1.5 says *"any card-shaped
surface reuses `<Card>` — do not build a second preview/enlarge/load path."* **Recommendation: use
`<Card>` for the tile** so the player gets the same hover-enlarge they get everywhere else and can
actually read the technology's text before buying it. That is a real usability win for a card the
player has never seen, and it is the repo's stated rule. If `<Card>`'s drag ergonomics fight the
`BuildDragContext` pointer-down, fall back to `ImageTile` and record why.

---

## 4. The cart

```ts
export type PlacedItemKind =
  'worker' | 'transport' | 'unit' | 'building' | 'module' | 'base' | 'technology'

export interface PlacedItem {
  …
  /** `kind: 'technology'` only — the technology the offering `legal` `PurchaseTechnology` names,
   *  carried verbatim so the submit never re-derives it. */
  technologyId?: string
}
```

Exactly the pattern Iteration 5 used when it added `'building' | 'module' | 'base'`: one flat
interface, one optional field per kind, the real typed payload rather than a stringified id
(`buildComposition.ts`'s header explains why, citing the id-space postmortem).

`ModelView` gains a `technology` early-return rendering a flat textured quad — same shape as the
existing `'building'` branch, which already renders a cropped card-like face.

---

## 5. Cost

> ⚠️ **Read [doc 12](./12-inventory-overlay.md) §7.2 alongside this section — it changes the
> answer once the `technologyDeck` engine PR lands.** The rule below ("never price by name; take the
> cost from the offered command's payment") is correct **today**, and is the only correct rule while
> the deck is redacted. After the PR, the client holds real `CardId`s and prices from
> `CardDef.TechnologyCard.cost` **by `CardId`**, which is exact and works outside a Research order
> too. Both rules exist for the *same* reason — the ambiguity below — so understand it either way;
> only the lookup key changes. **The payment sent at submit time still comes from the offered
> command, in both worlds.**

`buildCost.ts`'s `itemCost` gains a `'technology'` case — but **it must not be a catalog lookup by
name**, and this is the single most counter-intuitive fact in the stream:

> **A technology's name does not determine its price.** The cost is that of the **lowest-`CardId`
> matching copy in the player's own deck** (`ResearchDecider.classifyTechnologyPurchase`,
> `:212-222`), and the shipped catalog contains two distinct `Cloaking Field` designs at different
> costs (0m/1g and 0m/2g). A `techName → cost` lookup is therefore *wrong*, not merely indirect —
> and the deck it would need to disambiguate against is redacted anyway (§3.1).

**Take the cost from the offered command's own `payment`.** `legalPurchaseTechnology`
(`LegalCommandGenerator.java:743-780`) pre-fills a `canonicalPayment` for exactly this technology's
cost, so summing that payment *is* the cost. `ui-console` already has the resolver, with the
same three-source precedence:

```ts
technologyCostFor(techName, catalog, { offeredPayment: cmd.payment })   // paymentEditor.ts:361-375
```

**Also bridge the naming.** The engine's `Cost` is `{ mineral, gas }`
(`rulesEngine/.../catalog/Cost.java`); this repo's `ResourceCost` is `{ crystal, gas }`
(`engine/types.ts:75-78`) — and the *player-facing* label is already "Minerals"
(`hud/common/resourceLabels.ts`, Iteration 4). Convert at one point, in `live/**`, and do not let
`{mineral}` leak into `hud/**` or `{crystal}` into a wire payload.

### 5.0 There is no discount on this command

`PurchaseTechnology` carries **no `useSpecialDiscount` field** — unlike `BuildUnit`, `BuildBase`,
`BuildTransport`, `BuildWorkers` and `PurchaseBuildingOrModule`, which all do. `ResearchDecider.java:125-126`
calls the **no-discount** `classifyPayment` overload, so `SPO-BG-060`'s special-order discount does
**not** apply to a technology purchase even on a special Research order.

**Render no discount affordance on this page.** Payment is an exact match: `BuildDecider.paysCost`
is an equality, so **overpaying is rejected exactly as underpaying is**
(`IncorrectResourcePayment`) — the same hazard `live/buildPayment.ts`'s header already documents
from live play. (A discounted technology purchase *does* exist in the game — it is a different
command; see doc 11 §5.)

### 5.1 The id-space trap — and here there are genuinely THREE spaces

Iteration 4's postmortem (`summarization.md`, "The id-space bug") was exactly this shape:
`buildTracks`' units keyed on a stripped id while every other consumer used the raw wire id, which
made a parked unit permanently undraggable **while every unit test passed**. This stream is more
exposed than that one, because a technology is named three different ways:

| # | Space | Used by |
|---|---|---|
| 1 | `techName` — a bare `String`, the printed design name | `legal`'s `PurchaseTechnology`; the matcher; the cart item |
| 2 | `CardId` — a bare int | `catalog.cards` (`projectCatalog.ts:250-261`), `Player.playAreaTechnologies` (§9), therefore `<Card id={…}>` |
| 3 | **printed name** | the art manifest, and `combatCardArtById`'s by-name resolution (§8.0) |

**An offered technology gives you only space 1.** There is no `CardId` in a `PurchaseTechnology`,
and `CatalogIndex` has **no `technologyByName()` accessor** — the only way from a `techName` to a
card is to scan `catalog.raw.cards` for a `TechnologyCard` whose `techName` matches.

The saving grace: **spaces 1 and 3 are the same string in the shipped data.**
`CatalogFixtures.java:326-329` constructs each card as
`new CardDef.TechnologyCard(id, spec.name(), spec.name(), …)` — `printedName === techName`. So
1 → 3 is identity today, and 1 → 2 is one scan.

**Do the scan once, in `projectCatalog.ts`, beside the art resolution — never per component.** Emit
a `techName → CardId` map into the projected catalog (or into `ProjectionIndex`, whichever the
consumer needs), and pin it:

- a test asserting `printedName === techName` for every technology card, so the day that stops
  being true it fails loudly rather than silently mis-resolving art;
- a `unitDefSpaces.test.ts`-style test that a technology offered by `legal` resolves to exactly one
  `CardDef` and exactly one art-manifest entry.

That pair is the whole defence against repeating a bug that once survived a full green suite.

---

## 6. Submit

`live/liveGestures.ts` gains `submitPurchaseTechnologyPlacement(technologyId, staged, cost)`,
copied from `submitPurchaseBuildingOrModulePlacement` — which is already the "no map target,
composed payment, reports the outcome to the caller so the cart can roll back" shape:

```
release outside the parking rect (isSubmitRelease)
  → matchPurchaseTechnology(legal, { technologyId })     // select, never construct
  → 0  ⇒ honest toast, item restored
  → >1 ⇒ chooser (defensive only — one id names one technology)
  → 1  ⇒ stagedToPaymentWire(staged, cards, cost, index)
          insufficient ⇒ honest toast, item restored
          ok           ⇒ withPayment(chosen, wire) → submitDirect → report
```

and the matcher:

```ts
export function matchPurchaseTechnology(
  legal: readonly Command[],
  gesture: { technologyId: string },
): GestureMatch
```

**Do not** route this through `openConfirmFor`. `PurchaseTechnology` has `editable: ['payment']`,
so `commandTypeNeedsConfirm` is `true` and `submitAndReport` would hand it to the console panel —
which is both the wrong flow (the payment was already composed on the resource cards) and a console
redirect (README §5, decision 5). This is the **same documented deviation** `submitBuildPlacement`'s
header already records: *"the resource modal IS this gesture's payment editor."* Cite that header
rather than re-arguing it.

---

## 7. The Next-step button

The overlay's Next-step button currently submits `PassBuildStep` (`matchPassBuildStep` /
`useCanPassBuildStep` / `submitPassBuildStep`). On the Technology page it must submit
**`PassResearchStep`** instead.

Add `matchPassResearchStep` (presence-only, identical shape) and make the button's matcher
selection depend on the current page. Two confirmed engine facts:

- `PassResearchStep` is **refused** at `ResearchStep.SPECIAL_CAPABILITY` (`WrongResearchStep`) —
  that step's choice is mandatory, not declinable. The overlay never opens for that step (§2.2), so
  this shouldn't arise; still gate on the presence check as the Build button already does, rather
  than assuming legality.
- **Passing at `TECHNOLOGY` ends the order** exactly as buying does — either action closes an
  ordinary order or advances a special one to `SPECIAL_CAPABILITY`. So on this page the button is
  "skip the purchase and finish", not "next page". **Label it accordingly** (the Build overlay's
  "Next step" wording would be actively misleading here), and let the page vanish because the
  re-seeded frame says so — never because the button decided it.

Submit the offered command **verbatim** (Iteration 5 doc 09 §7's `useSpecialDiscount` lesson).

---

## 8. The art — the genuinely new work

This is the largest and least-obvious part of the stream. Measured on disk, not assumed:

| Leader | Dir | Files | Naming |
|---|---|---|---|
| `protoss/aldaris` | `cards/technology` | 21 | `Title Case With Spaces.jpg` |
| `protoss/tassadar` | `cards/technology` | 21 | `squashedlowercase.jpg` |
| `terran/jimraynor` | `cards/technology` | 22 | `Title Case With Spaces.jpg` |
| `terran/arcturusmengsk` | — | **0 — the directory does not exist** | — |
| `zerg/queenofblades` | `cards/technology` | 21 | `Title Case With Spaces.jpg` |
| `zerg/theovermind` | `cards/technology` | 20 | `Title Case With Spaces.jpg` |

Four problems, each needing a decision rather than a guess:

1. **Technologies are race-level; the art is filed per leader.** The two protoss leaders hold the
   same 21 technologies under two *different naming conventions* (`Cloaking Field.jpg` vs
   `cloakingfield.jpg`). Pick **one leader per race as the art source** and use it for both that
   race's leaders.
2. **`arcturusmengsk` has no technology art at all.** With rule 1 this is a non-issue — terran art
   comes from `jimraynor` — but it must be an explicit, commented decision, not an accident that
   happens to work.
3. **Numeric-suffix variants.** `Yamato Gun 10-8.jpg` / `Yamato Gun 9-9.jpg`,
   `Siege Mode 8-9` / `9-8`, `Stim Packs 7-3` / `7-4`, `Burrow 0-5` / `0-6`,
   `Increased Carrier Capacity 10-9` / `9-8` / `9-9`. These are almost certainly printed combat-value
   variants of one technology, and the counts (20–22 files) exceed the number of distinct
   technologies. **Hand-verify which file is the one to ship per technology** — do not pattern-match
   the filename.
4. **`!Psionic Storm and Cloaking 1.jpg`** (queenofblades) has a leading `!` and no counterpart in
   the overmind directory — one of the two sources is anomalous. Resolve by inspection.

### 8.0 Where the art plugs in — an existing seam, not a new one

`projectCatalog.ts` already has exactly the right hook. `combatCardArtById(catalog)`
(`:74-90`) walks `catalog.raw.factionCardPool` — *"each faction's own card-id list … combat cards
come first, **followed by that faction's technology cards**"* — and resolves art **by printed
name**, deliberately so that *"a Technology/Event card interleaved in the same pool … can never
collide with a combat-card art path."*

So the technology cards are **already enumerated, already name-resolved, and already deliberately
skipped** by the combat resolver. Add a sibling `technologyCardArtById(catalog)` in the same file,
matching printed names against the new manifest, and merge its results into the `art` lookup at
`:259`. Same pattern, same file, one more map. **Do not** build a second resolution strategy —
by-printed-name is what that header commits to, and the whole reason technology art can be added
without touching combat art.

### 8.1 The mechanism: a hand-verified manifest, like the two before it

This repo has solved this exact problem twice, and the solution is a **hand-authored table plus an
on-disk cross-check test**:

- `live/projection/cardArtManifest.ts` — per-leader combat-card ordinal → printedName/art, with
  `cardArtManifest.test.ts` verifying every entry exists on disk.
- `live/projection/resourceArtManifest.ts` — per-(planet, area) resource card → art, same shape.

Build `technologyArtManifest.ts` the same way: **technology id → source file**, per race,
with its own on-disk cross-check. The test must **self-skip when `../assets` is absent** — commit
`5faa30f` established that convention so the suite stays green in checkouts without the asset tree.

Then add the copy step to `scripts/prep-assets.mjs` (hand-maintained on purpose — *"so it's obvious
what ships"*) and re-run `npm run prep-assets`.

**Note how that script consumes the existing manifests** (`prep-assets.mjs:143-155`): it *imports
the manifest modules directly* — `cardArtManifest.ts`'s `combatCardSourceFile`,
`resourceArtManifest.ts`'s `RESOURCE_ART_ENTRIES`/`resourceArtSlug`,
`eventCardArtManifest.ts`'s entries. So the manifest is the **single source of truth for both the
build-time copy and the runtime lookup**, and the two can never disagree about a filename. Export
`TECHNOLOGY_ART_ENTRIES` + a `technologyArtSlug()` in the same shape and the copy step is a dozen
lines, not a second hand-maintained list.

### 8.2 The policy if art is missing

**Never guess a path and render a possibly-broken `<img>`** (hookup guide §1.4). A technology with
no verified art renders `<Card>`'s data-driven placeholder face — the same honest fallback
Technology and Event cards already use today (`projectCatalog.ts` leaves their `art` unset). A page
of placeholder-faced technologies with correct names is a shippable increment; a page of broken
image icons is not.

This also means **§8 can be split out and landed after the rest of the stream** — the flow works
end to end with placeholder faces. If the manifest work threatens the iteration, ship the mechanism
and land the art separately. Say so rather than half-verifying 60 filenames.

---

## 9. Purchased technologies that live in the play area

Some technologies, once bought, stay on the table as a permanent effect rather than disappearing
into a deck. They must be rendered in the play area beside the cards already shown there.

### 9.1 The engine already models this — so the client never classifies

Two facts, both already in the client-side wire mirror:

- **`Player.playAreaTechnologies: CardId[]`** (`ui-console/src/core/model/view.ts:277`, beside
  `technologyDeck: CardId[]` on :276). This is the authoritative list.
- The catalog's `TechnologyCard` carries an **`outcome`**, and the engine's sealed
  `TechnologyOutcome` has a **`PermanentPlayAreaEffect`** kind
  (`ui-console/src/core/model/catalog.ts:32,45-52,84-89`).

> **Read `playAreaTechnologies`; never inspect `outcome` to decide where a card goes.** The
> temptation is to look at the outcome kind and route the card yourself — that is a client-side
> rulebook (hookup guide §3.1) and it will be wrong the first time an effect moves a card in or out
> for a reason the client can't see. The server publishes the list; render the list.

This also means **there is no placement gesture to build**. Buying the technology (§6) is the whole
interaction; the card appearing in the play area is a *consequence*, observed on the next re-seed
like every other state change. No optimism, no client-side move (hookup guide §2.4).

### 9.2 What has to be added

Technologies are `CardId`s, so they fit the existing card model with no new component type.

1. **Contract (`src/engine/types.ts`)** — `LocalPlayerState` gains
   `playAreaTechnologies: CardId[]`, beside the existing `eventCardsInPlay: CardId[]` (:400).
   **This is a frozen-contract touch**, so per hookup guide §1.2 the mock fixtures and the
   projection move in **lockstep** — extend `engine/fixtures/playerView.ts` with a couple of
   entries in the same commit, or mock mode renders an empty region forever and nobody notices the
   component is broken.
2. **Projection (`live/projection/projectView.ts`)** — `projectLocalPlayer` maps the wire
   `playAreaTechnologies` straight through, right beside where it already builds
   `eventCardsInPlay` (:640/:656). A one-field addition in an existing function, no new traversal.
3. **Catalog — mostly already done.** `projectCatalog.ts:250-261` iterates `catalog.raw.cards` and
   emits a `CardDef` for **every** card, technology cards included, with `name: c.printedName` and
   `art: undefined` (its header: *"Technology/Event cards (no factionCardPool printed-name match)
   stay undefined"*). So a technology `CardId` **already resolves through `<Card>` today**, showing
   its real printed name over the placeholder face.
   **No new id offset, and no namespacing work.** `EVENT_CARD_ID_OFFSET` exists for the separate
   event deck; technology cards arrive with their native ids in the same `catalog.raw.cards` list
   as combat cards. The only missing field is `art` — which is §8's manifest, and nothing else.
4. **Render** — the play area today is `hud/bottom/EventCardsInPlay.tsx`, a bottom-bar segment
   rendering `localPlayer.eventCardsInPlay` as `<Card width={CARD_W_INPLAY}>`. Add a sibling
   `TechnologiesInPlay.tsx` in the same region rather than widening `EventCardsInPlay` — that
   component's name, `aria-label` ("Event cards in play") and doc comment are all event-specific,
   and two lists with different semantics reading from one component is how a display grows a
   `kind` prop it shouldn't have. Both are display-only `<Card>` lists; the shared model is
   `<Card>` itself, which is exactly the reuse the hookup guide §1.5 asks for.

> **Assumption flagged.** The brief says these go "next to technology cards in playarea (existing
> system)". **There is no technology-in-play display in this repo today** — the nearest existing
> system, and the one I read this as meaning, is the event-cards-in-play region of the bottom bar.
> If a different surface was meant, this is a mount-point change only; everything in §9.1–9.2
> stands regardless.

### 9.3 Tests

| Test | File | Kind |
|---|---|---|
| `projectLocalPlayer` passes `playAreaTechnologies` through verbatim | `projectView.test.ts` | pure, extend |
| Nothing anywhere reads `TechnologyOutcome` to decide placement | review check | pins §9.1 |
| Fixtures populate `playAreaTechnologies`, so mock renders the region | `fixtures.test.ts` | extend |
| A technology `CardId` resolves to a `CardDef` with no id collision against combat/event ids | `projectCatalog`-adjacent | new — §9.2(3) |

---

## 10. What this stream does not change

- **No new payment system.** `stagedToPaymentWire` + `withPayment`, untouched.
- **No client-side legality.** `legal` decides what is purchasable, always (§3.1).
- **Mock mode.** The Technology page is live-only for the same reason the Buildings/Modules pages
  are (doc 09 §8 of Iteration 5): there is no `legal` list and no `ResearchFrame` without a seat.
  `useTechnologiesOnOffer()` returns `[]` in mock, and the page never renders.
- **The Build pages.** `UNITS`/`UPGRADES`/`BASE` must render byte-identically. The page-type
  widening is additive; if a Build-page test changes, the widening was done wrong.

---

## 11. Test bar

| Test | File | Kind |
|---|---|---|
| `overlayPageForFrame` returns `TECHNOLOGY` only at `ResearchFrame.step === 'TECHNOLOGY'` | `buildStepFlow.test.ts` | pure, extend |
| …and `null` for `COMBAT_CARDS` / `SPECIAL_CAPABILITY` | same | pure — pins §2.2's third rule |
| …and `null` for a `ResearchFrame` owned by **another player** | same | pure — pins §2.2's first rule, the one most likely to be dropped |
| Every existing `BuildFrame` case still returns its old value | same | regression proof for §9 |
| `purchasableTechnologiesFromLegal` enumerates `legal` only, de-duplicates, preserves order | `commandBridge.test.ts` | pure, new |
| `matchPurchaseTechnology` selects by id; `needsConfirm === true` (it has a payment aspect) | `commandBridge.test.ts` | pure, new |
| `itemCost` for a `technology` sums the **offered command's payment**, not a name→cost lookup | `buildCost.test.ts` | pure, extend — pins §5's counter-intuitive rule |
| Two same-named technologies at different costs resolve to their **own** offered costs | `buildCost.test.ts` | pure, new — the shipped `Cloaking Field` case |
| `printedName === techName` for every technology card in the catalog | `projectCatalog`-adjacent | new — pins §5.1's identity assumption |
| Parking a second technology **replaces** the first rather than appending | `buildComposition.test.ts` | pure, new — pins §3.3 |
| No discount affordance renders on the Technology page; no arithmetic subtracts from a cost | review check | pins §5.0 |
| **Id-space pin (1→2)**: a technology offered by `legal` resolves to exactly one `CardDef` | new, mirroring `unitDefSpaces.test.ts` | pure — §5.1's trap |
| **Id-space pin (2→3)**: that `CardDef`'s printed name matches exactly one art-manifest entry | same file | pure — §5.1 |
| Every manifest entry exists on disk; self-skips without `../assets` | `technologyArtManifest.test.ts` | new |
| Mock mode: no Technology page, `useTechnologiesOnOffer()` is `[]` | `liveReact.test.ts` | new |
