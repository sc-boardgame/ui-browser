# 13 — Upstream and wire-mirror work this iteration depends on

Not everything Iteration 6 needs lives in this repo. This doc collects the changes required in
`rulesEngine` and in the `ui-console` wire mirror, plus the `ui-browser` projection gaps they
imply. **Item 1 is a latent breaking change that is already merged upstream** — read it first.

---

## 1. ⚠️ `UnitId` gained a permanent `owner`, and our mirror hasn't caught up

**Status: merged in the engine, not yet reaching us. It will break unit ownership the day the
server re-pins.**

The engine now reads:

```java
public record UnitId(PlayerId owner, UnitDefId type, int index)   // UnitId.java:15
public record Unit(UnitId id, PlanetId planet, int areaIndex)     // Unit.java:10  ← no `controller`
```

The client mirror still reads:

```ts
export interface UnitId { type: string; index: number }                    // ids.ts:13-16  ← no owner
export interface Unit { id: UnitId; controller: PlayerId; planet; areaIndex } // view.ts:281-286 ← phantom
```

### Why it hasn't broken yet — and exactly when it will

| | |
|---|---|
| Engine commit | `aaee8ec` *"Gap-fix plan Step 0: give UnitId a real, permanent owner"* — **2026-07-27 13:48** |
| `server/.engine-ref` pins | `3298dac` — **2026-07-27 12:50** |
| Relationship | The pinned revision is an **ancestor** of the change. The server builds against an engine that still emits `Unit.controller` |

So today's wire still carries `controller`, `projectView.ts` still reads it, and live play is
correct. **The moment `server/.engine-ref` moves past `aaee8ec`, `unit.controller` becomes
`undefined`** and every unit group is attributed to owner `undefined` — wrong colours, wrong
`ug-<planet>-a<area>-<controller>-<defId>` ids, and a broken ownership check everywhere downstream.

This is a one-hour-old change discovered while planning; it is not a hypothetical.

### What has to happen

1. **`ui-console` mirror** — `ids.ts`: add `owner: PlayerId` to `UnitId`. `view.ts`: drop
   `Unit.controller`. This is the sibling repo, so it is a PR there, not a local edit.
2. **`ui-browser`** — `projectView.ts:337-343` groups by `unit.controller`; switch to
   `unit.id.owner`. Note the `ug-` id format embeds the controller, so this also changes id
   *values* (not the format) — check nothing persists them across a re-seed.
3. **`ui-console` formatters** — `format/board.ts:28`, `format/battle.ts:76-77`.
4. **This plan's own docs** — doc 01 §6 and doc 08 §2/§3 describe the *old* shape (they were
   written from `api-reference.md`, which is stale here). Corrected in this pass; the correction is
   noted rather than silently applied, because "a `UnitId` carries no owner" was load-bearing for
   doc 08's argument against an ownership check.

### The silver lining

`UnitId.owner` makes `numberInPlay` (doc 12 §5.2) trivial and exact — count `state.units` where
`id.owner === me && id.type === X`, with no second lookup. Mind Control aside, ownership becomes a
mint-time fact rather than a mutable field. Sequence the mirror fix **before** doc 12's counting
work, or that work will be written twice.

> **Also verify against the same engine head**: `api-reference.md:1074/1198` and
> `server/.../IdCodec.java:43` still document the old shape. The Java records are authoritative.

---

## 2. Un-redact `Player.technologyDeck` — a rulesEngine PR

**Status (updated during Stream J6/M23): MERGED to `rulesEngine`'s `main`** —
`sc-boardgame/rulesEngine#13`, squash-merged as commit `270457c` (*"Merge pull request #13 from
sc-boardgame/feat/un-redact-technology-deck"*), the un-redaction itself landing one commit earlier
as `3998c37` (*"Un-redact Player.technologyDeck in PlayerView"*). **But `server/.engine-ref` still
pins `3298dac0490c3a96f6d193c484f3336b520986e1`, an ANCESTOR of `270457c`** (verified directly:
`git merge-base --is-ancestor 270457c 3298dac` fails, i.e. the pin predates the PR) — so **today's
live wire still redacts `Player.technologyDeck` to an empty array for every viewer, including its
own owner.** This is not a hypothetical for planning purposes; it is the exact, measured reason
Stream J6's Inventory Technology page (doc 12 §7) had to be built against a genuinely empty deck
rather than a hypothetical one.

The `ui-console` wire-mirror needed **no PR of its own**: `Player.technologyDeck: CardId[]` was
already a field on its `view.ts` `Player` interface before this PR (it always mirrored the wire
shape; only the wire's VALUES were redacted). So the only outstanding step to make the Inventory
Technology page fully live is moving `server/.engine-ref` to a `rulesEngine` commit that is a
descendant of `270457c` — no further `ui-browser` or `ui-console` change is required for real
`CardId`s to start flowing through `LocalPlayerState.technologyDeck` (`projectView.ts`'s
`projectLocalPlayer`, and `hud/build/technologyInventory.ts`'s degraded-mode check) the moment that
happens.

**Maintainer decision:** *"`Player.technologyDeck` should NEVER be redacted — actually for no
player. Every player should always be able to see the technology deck of every player."*

Before the PR (`PlayerView.java:204-221`, `withoutHiddenCards`):

```java
TreePVector.empty(),               // combatCardDrawPile — blanked for ALL viewers
player.id().equals(viewer) ? player.hand() : HashTreePSet.empty(),
player.discardPile(),              // public
HashTreePSet.empty(),              // technologyDeck — blanked for ALL viewers
player.playAreaTechnologies(),     // public
```

with the class javadoc (`:77-87`) stating the intent explicitly: *"identity is never exposed for
either `combatCardDrawPile` or `technologyDeck`, for any viewer including the pile's own owner."*

**The PR:** pass `player.technologyDeck()` through verbatim for every viewer, exactly as
`discardPile` and `playAreaTechnologies` already are. Points to raise in it:

- **Scope it to `technologyDeck` only.** `combatCardDrawPile` is blanked by the same line for a
  different reason (draw-order secrecy); leave it alone unless separately decided.
- `technologyDeckSizes` becomes redundant but should stay for compatibility.
- Update `api-reference.md`, which is **already stale in the other direction** — `:955` and `:1079`
  still describe `technologyDeck` as owner-visible, i.e. they describe neither the current
  behaviour nor the proposed one.
- The engine's own `PlayerViewTest` will pin the current blanking; that assertion is what the PR
  changes.

### What it unlocks

Doc 12 §7 (the Technology page) becomes straightforwardly buildable **and** the pricing ambiguity
disappears. Technology cost is `CardDef.TechnologyCard.cost` — a real catalog field
(`ui-console/src/core/model/catalog.ts:83-91`) — but a *name* does not determine a price (the
shipped catalog has two `Cloaking Field` designs at different costs, and the engine prices from the
lowest-`CardId` copy **in the player's own deck**). With the deck visible, the client has `CardId`s,
and `CardId → cost` is unambiguous. **The un-redaction is what makes catalog pricing correct**, not
merely convenient.

**Built against the un-redacted shape, degrading honestly until the server re-pins** (Stream J6,
M23): `hud/build/technologyInventory.ts` treats an empty `technologyDeck` as the degraded state
doc 12 §7 describes — it still shows `playAreaTechnologies` (never redacted, so always accurate)
but shows no "Available" roster and prices nothing by name as a fallback, since that is precisely
the ambiguity the un-redaction exists to remove. See that module's own header for the exact
degrade/undegrade contract, and `docs/design/ui-design/10-known-limitations.md`'s Technology-deck
row for the player-facing summary.

---

## 3. Client-mirror gaps to fix in `ui-console`

| Gap | Where | Why this iteration cares |
|---|---|---|
| **5 rejections missing** — `UnitComponentLimitExceeded`, `ModuleComponentLimitExceeded`, `BaseComponentLimitExceeded`, `TransportComponentLimitExceeded`, `WorkerComponentLimitExceeded` | in `wire-manifest.json`, absent from `model/rejections.ts` | These are exactly the *"you hit the `totalNumber` cap"* refusals the Inventory's counts are about. Without them the rejection renders as a raw field |
| **No `factionCardPool` accessor** | `catalogIndex.ts:49-53` loads it but exposes nothing; `startingTransports` likewise | Doc 12 §7's technology roster needs it. `projectCatalog.ts:85` already reaches around via `catalog.raw` |
| **Catalog `schemaVersion` drift** | header says 31; engine is at 33 | Standard catch-up; may be carrying other shape changes |

**Check the drift alarm.** `ui-console/src/core/model/wireManifest.test.ts` should already be red on
the missing rejections — it resolves the manifest via `MANIFEST_PATH` and **skips silently when the
sibling checkout isn't found** (`:28-32`). If it is skipping in CI, that is its own bug and worth
fixing first: an alarm that silently passes is worse than no alarm.

---

## 4. `ui-browser` projection gaps

All of these are *"the data exists on the wire and in the client mirror; our projection drops it"* —
one-line additions in `projectCatalog.ts` / `projectView.ts`, needed by doc 12's annotations.

| Number | Wire source | Our gap |
|---|---|---|
| Unit max | `UnitDef.componentCount` | `BuildableUnitDef` (`engine/types.ts:99-108`) and `Catalog.units` both drop it |
| Module per-type max | `ModuleDef.componentCount` | `ModuleCatalogEntry` carries only `{race, type, cost}` |
| Module race cap | `Catalog.moduleSpaceLimit` (Protoss 5 / Terran 5 / Zerg 3) | Not projected at all |
| Modules in play | `Player.moduleCounts` | **Collapsed to a boolean** `filled: count > 0` in `projectView.ts:626-629` — and that code's comment, *"The wire view / catalog carry no true per-track slot capacity"*, **is now false**. Fix the comment with the code |
| Worker / transport / base max | `WorkerDef`/`TransportDef`/`BaseDef.componentCount` (15 / 7 / 6) | `RaceBuildCosts` carries costs only |
| Tech-unlocked units (Archon, Guardian) | `TechnologyOutcome.PermanentPlayAreaEffect.unlock` over `playAreaTechnologies` | Not projected — these two units have **no unlocking building**, so doc 12 §3.2's building-level check alone will mark them permanently locked |

The last row is a real correctness trap, not just a missing number: Zerg Guardian and Protoss Archon
appear in **no** `BuildingDef.unlocksUnit`. `ConstructionQuery.unitTypeUnlocked` falls through to a
technology check for exactly these. Doc 12 §3.2's unlock rule must include that second path, and
`playAreaTechnologies` (already public) is all it needs.

---

## 5. Sequencing

```
§1 UnitId mirror fix  ──► doc 12 §5.2 numberInPlay        (hard blocker)
§4 projection gaps    ──► doc 12 §5 annotations           (hard blocker)
§2 technologyDeck PR  ──► doc 12 §7 Technology page       (blocker for the full page only)
§3 mirror gaps        ──► rejection rendering, tech roster (quality, not blocking)
```

**§1 is the urgent one** — it is a correctness regression waiting on an unrelated server re-pin,
independent of whether any of Iteration 6 ships. Raise it as its own PR now rather than folding it
into feature work.
