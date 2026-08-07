# 09 — `PurchaseBuildingOrModuleChoice` (R4c, M6 — the sibling of a shipped flow)

```java
// EventCardResolution.java:87-88
record PurchaseBuildingOrModuleChoice(Command.PurchaseBuildingOrModule.Upgrade upgrade,
                                     Map<ResourceCardId, Integer> payment) implements EventCardResolution
```

**Form** (`needsResolutionEditor` `:551` → `true`). Milestone **M6**.

## Designs

| Design | × | Effect | Note |
|---|---|---|---|
| Base Construction (I `:93`) | 2 | `GrantsBuildingOrModule(false)` | *"at a discount of 1 resource"* |
| Brilliant Engineering (II `:142`) | 1 | `GrantsBuildingOrModule(true)` | *"one **free** building or module"* |

## This is a generalization, not a new subsystem

**One `EventCardResolution` kind has already been lifted off the console onto the board**, and this
is its structural twin. `13-build-modal.md` §13.19 (`:1436-1541`) built the card-funded *discounted
technology* purchase by reusing the Technology page **whole** — same `<Card>` tiles, same Staging
area, same worker-staging payment, same drag-out-to-submit release. What differs is entirely
underneath:

| | Ordinary purchase | Card-funded (this) |
|---|---|---|
| Command | `PurchaseBuildingOrModule` | `PlayEventCard` |
| Where the payment lives | top-level `payment` | `resolutions[].value.payment` |
| `editable` aspect | `['payment']` | `['eventCardResolution']` (`catalogOfCommands.ts:437`) |
| Discount | `useSpecialDiscount` flag exists | real, and **implicit — no flag on the wire** |
| Ends | the Build order | the event-card play |

**M6 is §13.19 with `UPGRADES` substituted for `TECHNOLOGY`.** Everything reusable is already built:

| Piece | Where | Reuse |
|---|---|---|
| `matchCardFundedTechnologyPurchase(legal, {technologyId})` | `commandBridge.ts:950` | **copy as template** → `matchCardFundedBuildingOrModulePurchase(legal, {upgrade})` |
| `cardFundedTechnologyChoiceIn(cmd, technologyId)` | `:895` (interface `:890`) | copy as template |
| `cardFundedTechnologiesFromLegal(legal)` | `:920` | copy as template |
| `cardFundedTechnologyOnOffer(techName)` | `src/live/cardFundedPurchase.ts:134` | copy as template (module also has `cardFundedTechnologyOffersFromLegal` `:72`, `cardFundedTechnologyPriceMap` `:97`, `offeredCardFundedTechnologyPrice` `:146`) |
| `PlacementDrag.funding: 'order' \| 'eventCard'` | `src/state/placementStore.ts:164` | **reuse as-is** — the fork discriminator already exists |
| The UPGRADES page, cart kind, staging, payment | `src/hud/build/**` | **reuse verbatim** — §13.12 |
| `matchPurchaseBuildingOrModule` (the plain sibling) | `commandBridge.ts:674` | untouched; the disjointness counterpart |

## The one genuine change: `withResolutionPayment` must generalize

`commandBridge.ts:970` today:

```ts
export function withResolutionPayment(cmd: PlayEventCard, card: EventCardId,
                                      technologyId: string, payment: PaymentWire): PlayEventCard
```

It names `technologyId` and therefore **cannot address a `PurchaseBuildingOrModuleChoice`**. It is
*"the nested-field analogue of `sc-console/core`'s own `withPayment`, which can only reach a command's
TOP-LEVEL `payment` field"* (`13-build-modal.md:1486-1491`), and its semantics must not change:

> *"it returns the offered command with **exactly one** resolution entry's payment substituted and
> every other field — `cards`, the other resolution entries, `techName`, `addOneToHand` — carried
> through verbatim. It is still selection in the sense every matcher in that file is; it never builds
> a command the server did not offer."*

**The change:** take a resolution *locator* (which card, which resolution kind, which identifying
field) instead of a bare `technologyId`. **The proof of faithfulness is the repo's own idiom: every
pre-existing `withResolutionPayment` test must pass UNMODIFIED through the generalization commit**,
exactly as `buildDrop.test.ts` did through the `resolveSceneDropTarget` extraction
(`14-setup-phase.md:193-196`). **This is its own commit**, ahead of the M6 feature commit.

## The discount is the server's, and this repo never computes one

Restating §13.19's rule because it applies identically here and is the thing most likely to be
"helpfully" broken: **there is no subtraction anywhere in the diff.** `free: true` needs no special
case at all — `LegalCommandGenerator.canonicalDiscountedPayment` pre-fills each offered resolution
with a payment (full price when affordable, already one short when not, and an **empty map** when the
effect is `free`), so *"the price this surface shows and pays is simply that payment, summed"*
(`13-build-modal.md:1464-1476`). Brilliant Engineering's empty payment ⇒ `{0,0}` ⇒
`stagedToPaymentWire` composes the empty payment the engine requires. **Doc 11 §5.2's requested "no
payment required" state falls out of the arithmetic; do not add a branch for it.**

The shortfall — a player who *can* afford full price is offered full price — is recorded at
`10-known-limitations.md:626-637` and stays recorded. **Claiming the discount anyway means computing
a reduced price client-side. That line is not crossed.**

## The fork lives at drag-start, not at drop

Both purchases park the identical cart item, so exactly one place decides which command a release
means: **drag-start**, in `placementDrag.ts`. It asks `legal` which of the two the server is offering
for this upgrade, and records the answer on `PlacementDrag.funding` alongside the price captured from
the *same* read — *"so the price can never belong to the other offer"* (`13-build-modal.md:1504-1514`).
`'order'` is the default and the value whenever the field is absent, so every pre-existing drag
behaves exactly as it did.

## The page, and `openConfirmFor`

Selected from `legal`, not from `overlayPageForFrame` — the `PLAY_EVENT_CARDS` step *"is open for
every player every round whether or not anyone holds a card that grants"* one, and the frame carries
no roster, so *"the honest source is the one the rest of the modal already uses for every tile list:
**ask `legal`**"* (`13-build-modal.md:1518-1526`). The page renders only where the derivation produced
no page (`page === null`) so it can never displace a real Build order's own — pinned by a test that
seeds both at once.

`openConfirmFor` is skipped, for the fourth time in the codebase and for the same reason
(`13-build-modal.md:1532-1535`); see [`01-architecture.md`](../01-architecture.md) §4.4.

## Tests

- **Disjointness in both directions**: `matchPurchaseBuildingOrModule` (`:674`) and the new matcher,
  with both commands in one legal set, each seeing only its own — the shape
  `13-build-modal.md:1493-1497` established.
- `withResolutionPayment`'s pre-existing tests pass **unmodified** through the generalization commit.
- A `free`-variant test: Brilliant Engineering's empty offered payment composes an empty
  `PaymentWire` and the submit is **not** short-circuited or special-cased.
- Under-staging is answered client-side with a toast and **no network call** (`submit` asserted not
  called) — the existing `13-build-modal.md:1357-1360` behaviour, inherited.

> **AS LANDED (M6b).** Two things this document did not anticipate, plus one line-citation note:
>
> - **Identified by the wire `Upgrade` directly, not a bare id.** `matchCardFundedTechnologyPurchase`'s
>   template takes a bare `technologyId: string`; there is no equivalent bare-id shape for an
>   `Upgrade` (a `Building` is one id, a `Module` a composite `{race, type}`), so
>   `matchCardFundedBuildingOrModulePurchase`/`cardFundedBuildingOrModuleChoiceIn` take
>   `{upgrade: Upgrade}` and compare structurally via a new `commandBridge.upgradeEquals(a, b)`
>   (keyed through a private `upgradeKey`, also used to de-duplicate
>   `cardFundedBuildingOrModulesFromLegal`'s output and — exported — to key the price-override maps
>   below). This is the predicate form `withResolutionPayment`'s `ResolutionLocator` was generalized
>   to accept; nothing here needed a SECOND change to that function.
> - **The Staging area's parked-item cost readout needed its own extension, beyond this document's
>   scope as written.** §13.19's technology sibling already had an offered-price override wired into
>   `buildCost.itemCost`/`totalCost` (from M13's `useTechnologyCosts()`); buildings/modules never had
>   one (`buildingCost`/`moduleCost` always read the catalog). Without it, a parked Brilliant
>   Engineering tile would show its full catalog price while genuinely free — the "false cost reads
>   as fact" defect class `13-build-modal.md` §13.28.4 exists to prevent. Closed by two more trailing
>   optional parameters, `cardFundedBuildings`/`cardFundedModules` (kept as TWO maps, not one merged
>   one, because `buildingCost`/`moduleCost` are themselves two catalog maps with no shared key
>   space) — see `13-build-modal.md` §13.29 for the full account.
> - Every `commandBridge.ts` line citation above (`:674`, and `01-architecture.md` §7's `:950`/`:970`
>   etc.) has drifted further since M3–M7 each appended their own matchers; re-verify from source
>   rather than trusting any digit in this document, exactly as `01-architecture.md` §0 already
>   warns for its own citations.

---

[← `RelocateUnitsChoice`](./08-relocateUnits.md) · [index](./README.md) ·
[next: `PurchaseTechnologyChoice` →](./10-purchaseTechnology.md)
