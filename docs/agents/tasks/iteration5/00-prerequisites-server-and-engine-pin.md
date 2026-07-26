# 00 — Prerequisite: move the server onto an M11 engine

**Owner: whoever owns `server/`. Blocks every live verification in this iteration.**
Not console work — but no console work can be *confirmed* without it, so it is Milestone 0.

## 1. What is actually wrong

`server/.engine-ref` pins:

```
d41ff8f25050343dfe74b9631040f368b663ac8e
```

In `rulesEngine`'s history that commit is `ci: mirror every push to the self-hosted Gitea`, which
sits **immediately before `323abd7` "M10.2: Research order, start to finish"**. So the server
builds against an engine that has M10.1 and nothing after it.

Consequences, measured:

| Direction | State | Why |
|---|---|---|
| **Inbound commands** | **Broken for all 17 new commands** | `CommandCodec.REGISTRY` is hand-maintained; it holds exactly 48 entries. An unknown `@type` throws `DecodeError` → HTTP **400**. |
| **Inbound field changes** | **Broken for 7 existing commands** | The codec is strict: a missing *or extra* field is a `400`. A console that starts sending `PlaceOrder.special` against the old engine gets 400; one that omits it against the new engine also gets 400. There is no compatible middle. |
| **Outbound events/rejections/view** | Fine, no work | `OutboundJson` is a fully generic reflection pass over records/sealed unions/enums/`Optional`/collections/maps. New variants serialise for free — this is exactly the failure mode it was made generic to avoid. |
| **`GET /api/catalog`** | Fine, no work | Served from the engine's own `CatalogExporter` output. New catalog fields flow through; only the *client's* typing of them (doc 01 §6) needs work. |
| **`GET /legal-commands`** | Fine mechanically, see §4 | Serialised through `CommandCodec`'s symmetric outbound encoder, which is generic. |

## 2. Edit list

### 2.1 `.engine-ref`

Move the SHA to an engine revision that contains M11.6 (`7b5a9f4` is the current head:
`M11.6: close out in the plan doc, CLAUDE.md, and API reference`).

Read the long comment block already in that file before doing it: the SHA is pinned rather than
named as a branch because the engine only reaches the self-hosted Gitea via
`push-to-gitea.yml` on the branch it is pushed on, and today that is `ci/gitea-mirror` only.
**The target revision must exist on the Gitea mirror**, or CI fails in the sibling-checkout step.
If it does not, mirror it first (push the engine's head to the mirrored branch) — or pin the
newest revision that *is* mirrored and record, in
[`06-milestones-testing-acceptance.md`](./06-milestones-testing-acceptance.md), which
sub-milestones are consequently unverifiable end-to-end.

### 2.2 `CommandCodec.REGISTRY` — 17 new lines

`src/main/java/scboardgame/server/codec/CommandCodec.java`. Add under new headings, following the
existing "Combat (M8)" / "Combat abilities (M9)" precedent — the class Javadoc records each
milestone's growth and should record these two as well (48 → 52 → 65):

**Research & special orders (M10.2/M10.4)** — 4:
`DrawResearchCombatCards`, `PassResearchStep`, `PurchaseTechnology`,
`ChooseSpecialResearchCapability`.

**Event-card effects (M11.1–M11.6)** — 13:
`UseEventCardStartOfBattleAbility`, `UseRetreatEventCard` (M11.1);
`UseAdaptiveStrategy`, `ChooseAdaptiveStrategyCard`, `UseIndustrialStrategy`,
`UseProgressiveStrategy`, `UseSpecializedStrategy`, `DeclineStrategyChoice` (M11.2);
`UsePreemptiveAction`, `DeclinePreemptiveAction`, `UseUnexpectedAction`,
`DeclineUnexpectedAction`, `UseDoubleTime` (M11.6).

`CodecContractTest` names any variant you miss.

### 2.3 `IdCodec` — the PCollections gap (**the real bug, not just a registry line**)

`IdCodec.decodeParameterized` handles `Collection`-typed fields by building a `java.util.ArrayList`
(or `LinkedHashSet` when the raw type is a `Set`). Every inbound command field up to M10.1 was
declared as `java.util.List`/`java.util.Set` (`Retreat.units`, `DiscardCombatCards.cards`), so that
worked.

M11 introduces the first **PCollections-typed inbound fields**:

| Where | Field | Declared type |
|---|---|---|
| `Command.PlayEventCard` | `cards` | `PVector<EventCardId>` |
| `Command.UseSpecializedStrategy` | `cards` | `PSet<CardId>` |
| `EventCardResolution.GainTransportsChoice` | `routes` | `PSet<RouteId>` |
| `EventCardResolution.DepleteAreasChoice` | `areas` | `PSet<ResourceCardId.AreaResourceCardId>` |
| `EventCardResolution.RelocateUnitsChoice` | `units` | `PVector<UnitId>` |

`org.pcollections.PVector extends java.util.List` and `PSet extends java.util.Set`, so the current
code *type-checks* and then fails at construction time: the canonical record constructor is invoked
reflectively with an `ArrayList` where a `PVector` is declared → `IllegalArgumentException:
argument type mismatch`. It will look like a mysterious 500, not a 400.

**Fix:** in `decodeParameterized`, before the generic `Collection` branch, convert by raw type:

```java
if (PVector.class.isAssignableFrom(raw)) return TreePVector.from(items);
if (PSet.class.isAssignableFrom(raw))    return HashTreePSet.from(items);
```

Add a unit test in the codec suite that round-trips a `PlayEventCard` carrying two cards and a
`GainUnitsChoice`, and one carrying a `RelocateUnitsChoice` — those two cover both container kinds
and the nested-sealed-union path at once.

### 2.4 `EventCardResolution` needs no special handling

It is a sealed interface of records, and `IdCodec.decodeSealed` already drives off
`getPermittedSubclasses()` + `@kind`. `GainConquestPointChoice()` (zero components) and
`PurchaseBuildingOrModuleChoice` (which nests `Command.PurchaseBuildingOrModule.Upgrade`, itself an
already-handled sealed union) both fall out for free. **Verify with a test rather than assuming**;
the zero-component variant is the one most likely to trip a "records must have components" branch.

### 2.5 `server/docs/api-reference.md`

The server doc mirrors the engine's command list and the wire envelope. Bring its discriminator
list to 65, note the two new nested unions (`EventCardResolution`, and `Upgrade` now appearing
*inside* a resolution as well as inside a command), and re-state the payload-size caveat from §4
below on `GET /legal-commands`.

## 3. Verification

```bash
cd server
./gradlew compileTestJava      # must be clean against the new engine
./gradlew test                 # CodecContractTest is the drift alarm; must be green
```

Then, manually, against a running server: submit one M10 command (`PassResearchStep`) and one M11
command carrying a resolution (`PlayEventCard` with a `GainUnitsChoice`) and confirm neither
returns 400/500. Doc 06 folds this into the acceptance checklist.

## 4. Flag while you are in here: `GET /legal-commands` payload size

Not a blocker for this iteration, but measure it and write down what you see, because the console
UX in doc 03 depends on the answer.

`LegalCommandGenerator.legalPlayEventCards` crosses every held revealed card against every
candidate `EventCardResolution`, and (when the execution limit is 2) every 2-card pair against the
cross product of *both* cards' candidates. `relocateUnitsChoices` alone enumerates *every subset up
to `maxUnits` of one area's units* × *every friendly-or-empty area in the galaxy*; `gainUnitsChoices`
enumerates *every printed OR-branch* × *every friendly-or-empty area*. With 12 planets of 2–4 areas
each, a mid-game board plausibly yields **thousands** of `PlayEventCard` entries in one response.

Record: the observed array length and response byte size during a real Regrouping Step 8 with a
unit-gift or Surprise Assault card in hand. If it is large enough to be a problem, that is an
*engine/server* conversation (a candidate-cap or a "resolutions are client-composed, like payments"
carve-out — exactly the documented exception the five construction commands already have for
`payment`), **not** something the console should paper over. Doc 03 §7 sketches the console-side
mitigation either way.
