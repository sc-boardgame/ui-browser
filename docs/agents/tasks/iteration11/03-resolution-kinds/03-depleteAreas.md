# 03 — `DepleteAreasChoice` (the one kind that is BOTH a pick and a form)

```java
// EventCardResolution.java:43
record DepleteAreasChoice(PSet<ResourceCardId.AreaResourceCardId> areas) implements EventCardResolution
```

This is the **only** conditional branch in `needsResolutionEditor` (`:554-560`):

```ts
case 'DepleteAreas':
  return num(effect, 'maxAreas', 1) > 1 || bool(effect, 'optional')
```

## Designs — three of them, on two different sides of that line

| Design | × | Effect | `maxAreas` | `optional` | Classification |
|---|---|---|---|---|---|
| Refinery Bombardement (I `:111`) | 2 | `DepleteAreas(1, false)` | 1 | false | **pick** → **M3** |
| Refinery Sabotage (II `:159`) | 2 | `DepleteAreas(2, true)` | 2 | true | **form** → M8 (optional) |
| Materials Shortage (III `:205`) | 1 | `DepleteAreas(3, true)` | 3 | true | **form** → M8 (optional) |

## The pick half — Refinery Bombardement, and the defect it is named after

**This is the card the whole pick/form distinction exists because of.** From
`needsResolutionEditor`'s Javadoc (`resolutionEditor.ts:517-524`):

> *"Getting the two confused is what produced the live defect: **Refinery Bombardement**
> (`DepleteAreas(maxAreas: 1, optional: false)`) needs a resolution, so the bucket held 8 commands,
> so the collapse fired and offered an editor — but its resolution has exactly ONE component to
> choose, and the eight commands the engine already enumerated *are* the eight answers. The
> drill-down menu is that card's editor; opening a second one to re-derive the same eight areas is
> the 'resolution editor for a card that needs no editor' the user reported."*

**UI (M3):** one button per legal `PlayEventCard`, labelled by its area. Submitted **verbatim** —
nothing is composed, nothing is substituted. If the board has eight eligible areas the options row
has eight buttons. This is R4b in its purest form.

**The wrong implementation to guard against**, and its test: gating on `needsResolution` (`:507-509`)
instead of `needsResolutionEditor` (`:542-573`). Both are `true` for Refinery Bombardement; only the
second is the question being asked. `eventCardPlay.test.ts` must assert Refinery Bombardement
produces `{kind:'pick'}` **and** that it does so through `needsResolutionEditor`, with a sibling case
proving `needsResolution` alone would have misclassified it.

## The form half — and the honesty problem that makes it more than "more work"

`LegalCommandGenerator.depleteAreasChoices` (`:2158-2177`, Javadoc `:2152-2157`) offers a
**deliberately non-exhaustive sample**. Read from source, its three rules:

1. the **empty** selection — only `if (effect.optional())` (`:2166-2168`);
2. **every single eligible area** — unconditional (`:2169-2171`), where eligible = the planet is
   placed and depletion `!= FULLY_DEPLETED`;
3. **one** `maxAreas`-sized combination — only when `maxAreas > 1 && eligible.size() >= maxAreas`,
   and it is always `eligible.subList(0, maxAreas)`: the **first** N in planet-name / area-index
   order. **One arbitrary combination, not `C(n, maxAreas)`.**

Concretely, **Refinery Sabotage with 12 eligible areas: 1 + 12 + 1 = 14 candidates out of the 79
possible ≤2-subsets.** `needsResolutionEditor`'s own comment says so (`:557-559`): *"the engine's own
candidate list is deliberately a non-exhaustive sample of that set's space… so the editor is the only
way to reach the rest."*

> **The rule this forces on the plan.** *"Here are the server's candidates"* is an honest
> presentation of the complete option set **for pick cards only**. Rendering the 14 offered
> candidates as "your options" for Refinery Sabotage would be a **lie by omission**: the player can
> genuinely choose a pair the server never enumerated.

## Decision

**M3 — degrade honestly.** Refinery Sabotage and Materials Shortage classify as
`{kind:'unsupported'}`, and the words name the real reason rather than a generic apology:

> *This card lets you pick a combination the server doesn't pre-list. Choosing one isn't available
> from the board yet.* **[ open in console ▸ ]**

**M8 (optional, designated cut) — the board-click composer.** Click resource areas on the map to
build the set; a `StartingForcesConfirmRow`-shaped Confirm row
(`src/live/hud/CommandsArea.tsx:147-174`) shows "2 of up to 2 chosen" and submits. The submit takes
**one offered command from `legal`** and substitutes **only** its `areas` field via core's
`withResolution(cmd, card, toResolution(model, selection))` (`resolutionSteps.ts:103`).

**Why that is not command construction**, stated because it will be challenged in review: the
precedent chain is three deep and all three are shipped.
`RetreatPicker` submits units the server did not preselect, via `withRetreatUnits`
(`retreatPickerStore.ts:68-75`, whose own comment argues the point).
§13.19 substitutes a nested payment via `withResolutionPayment`
(`13-build-modal.md:1487-1491`: *"exactly one resolution entry's payment substituted and every other
field… carried through verbatim. It is still selection in the sense every matcher in that file is;
it never builds a command the server did not offer."*).
`StartingForcesConfirmRow` submits `matchStartingForces`'s candidate, not the local draft
(`14-setup-phase.md:541-544`).

The server adjudicates the result; a set it will not accept comes back as an ordinary rejection
toast. **No client-side depletion rule is written anywhere.**

## Tests

- `eventCardPlay.test.ts` — the three designs land in three different branches, keyed off the real
  `maxAreas`/`optional` values, with the `needsResolution`-would-have-been-wrong negative control.
- If M8 lands: a test that the composed command is `toBe`-identical to a `legal` element **except**
  its one substituted field, asserted field-by-field on everything else.

---

[← `GainTransportsChoice`](./02-gainTransports.md) · [index](./README.md) ·
[next: `UndepleteAreaChoice` →](./04-undepleteArea.md)
