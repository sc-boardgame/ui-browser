# 04 — `UndepleteAreaChoice` (pick, M3)

```java
// EventCardResolution.java:50
record UndepleteAreaChoice(Optional<ResourceCardId.AreaResourceCardId> area) implements EventCardResolution
```

**Pick** (`needsResolutionEditor` `:561` → `false`). One component, so every candidate is already a
complete answer.

## Design — one, and it is the deck's best trap

| Design | × | Effect |
|---|---|---|
| Rich Vein (II `:171`) | 2 | `GrantsWorkersAndOptionallyUndepletesArea(2)` |

Printed text: *"Immediately gain 2 free workers and place them in your Worker Pool area. You may then
remove a partially depleted token from one resource of your choice."*

> **Rich Vein grants two workers and is deliberately NOT a placement card.** The workers land
> automatically in the Worker Pool with **no placement choice at all** — the only choice in the whole
> card is the *optional* undeplete. A heuristic of the form *"it grants something, therefore it needs
> a staging area"* files this card wrong. **Do not write that heuristic. Call
> `needsResolutionEditor`.**

## What the server enumerates

`LegalCommandGenerator.undepleteAreaChoices` (`:2184-2197`). The field is `Optional`, so the
candidate set includes a **"no area"** answer alongside one candidate per undepletable area. Both are
complete answers; both become buttons.

## UI (M3)

One button per legal `PlayEventCard` for the card, submitted **verbatim**. The empty-`Optional`
candidate needs a label that reads as a deliberate choice rather than a cancel — *"gain the workers
only"* — because it is the option the player takes when nothing on the board is worth undepleting,
and it is **not** the same thing as `DeclineEventCards` (which declines the whole card).

Labelling comes from `sc-console/core`'s existing labeller. `labelCommand` is already imported in
this folder (`src/live/hud/CommandsArea.tsx:48`, `CommandChooser.tsx:23`) and is the safe default.
`describeResolution` — named in `needsResolutionEditor`'s Javadoc (`:534-537`) as producing labels
like `deplete Torus/a1` — would give a tighter row, **if it is exported from the package entry
point**; that was not verified. Check at implementation time and fall back to `labelCommand` rather
than writing a label function here. (`placePlanetAttachmentSides`,
`commandBridge.ts:1146`, is this repo's precedent for a core helper that exists but is not
re-exported — see `14-setup-phase.md:352-362`.)

## Submitted

The offered command, by reference, through `submitEventCardOption` → `submitDirect` + `reportOutcome`.
Nothing composed, nothing substituted.

## Tests

- `eventCardPlay.test.ts` — Rich Vein produces `{kind:'pick'}` with `options.length === legal
  candidates for the card`, and every `option.command` is `toBe` an element of the input legal array.
- A named case asserting the empty-`Optional` candidate is present and labelled distinctly from the
  area candidates — the row a careless `filter(Boolean)` would drop.

---

[← `DepleteAreasChoice`](./03-depleteAreas.md) · [index](./README.md) ·
[next: `RelocateTransportsChoice` →](./05-relocateTransports.md)
