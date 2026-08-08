/**
 * grantedUnits — what an Event card's unit-gift branch LOOKS like (Iteration 11, M7, doc
 * `.../iteration11/03-resolution-kinds/01-gainUnits.md`).
 *
 * ## The split this module exists to keep
 *
 * `01-architecture.md` §1's two-sources rule, applied to one gesture:
 *
 * | Source | Answers | Never answers |
 * |---|---|---|
 * | **`legal`** (`commandBridge.grantedUnitOptionIndexesFromLegal`) | WHICH branches are on offer, and which areas accept them | what a branch contains |
 * | **the card definition** (this module) | what a branch is CALLED and which models it grants | whether it may be played |
 *
 * So the tile list is `legal`-derived and the tile CONTENT is definition-derived, and neither one
 * can answer the other's question. A branch the server is not offering never gets a tile no matter
 * what the definition says; a branch the server IS offering gets a tile even if its definition is
 * unreachable (label-only, see below) — it is never silently dropped.
 *
 * ## Q2, resolved — and how (`06-open-questions.md` Q2 / `q2-answer.md`)
 *
 * `GainUnitsChoice` carries only an opaque `optionIndex`. **Nothing here ever guesses a unit type
 * from that integer, and nothing here parses a display string back into ids** — the two failure
 * modes Q2 exists to prevent. Both halves are read from the data the engine already published:
 *
 *  - **the label** comes from `sc-console/core`'s own `resolutionModelsFor` (`gainUnits`
 *    `options[].label`, built by its private `unitGiftLabel` through `catalog.unitName()`), so this
 *    repo does not reimplement the printed-name formatting — `01-architecture.md` §4.3's rule.
 *  - **the unit ids** come from the SAME source that label was built from, one level up:
 *    `CatalogIndex.eventCardDef(card).effects[].options[].units[] = {unit, count}`. Verified
 *    present in the served catalog (`rulesEngine/.../catalog.golden.json`, schema 36 — Scouting
 *    Party's three branches serialize as `{"units":[{"unit":"terran_marine","count":2}]}`), and
 *    `UnitDefId` there is the same id space as `Catalog.units`, which is what `unitModelFor` keys
 *    on. This is `q2-answer.md`'s own "Option 3 is the cleanest": the definition is already in
 *    hand, so the ids are read directly rather than reconstructed.
 *
 * **CORRECTION to the orchestrator's Q2 note.** That note says real unit ids "are NOT re-exported"
 * and concludes a real 3D model needs an upstream addition. That is true of `UnitGiftChoice`
 * (`{index, label}` — it really does discard them), but it is NOT true of the catalog: `sc-console/
 * core`'s `index.ts` does `export type * from './model/catalog.js'`, so `EventCardDefJson` /
 * `EventCardEffectJson` / `UnitGiftOptionJson` are all public, `CatalogIndex.eventCardDef()` is
 * public, and the `units` array is right there. No upstream change was needed. See this file's
 * `unitGiftUnits`.
 *
 * ## Honest degradation, three levels, never a guess
 *
 *  1. definition + ids resolve ⇒ real printed label, real 3D models.
 *  2. definition resolves but a unit id is not in the model registry ⇒ that unit contributes no
 *     model (the label still names it). `unitModelUrl`'s own race-representative FALLBACK is
 *     deliberately NOT used for this gesture: it would draw a plausible-looking wrong unit, which
 *     is exactly the "guessed unit type" Q2 forbids. That filter is applied one layer out, by
 *     `scene/map/tokens/unitModelFor.ts`'s `grantedUnitModelIds` — this module cannot apply it
 *     itself, because `live/**` may not import `scene/**` (`importBoundary.test.ts` rule 2), and
 *     that boundary is exactly why this module's output is a plain, registry-free shape.
 *  3. no definition at all (no live catalog) ⇒ `Option <n+1>`, no models. The tile still exists,
 *     because `legal` still offers it.
 */
import { resolutionModelsFor } from 'sc-console/core'
import type { CatalogIndex, EventCardEffectJson, PlayerView as WirePlayerView, ResolutionModel } from 'sc-console/core'
// [M3↔M7 merge] `wireEventCardId` is M3's, added beside its own inverse `uiEventCardId` — see its
// doc comment there. M7 originally shipped a byte-identical private copy (`wireEventCardIdOf`);
// the merge deleted THAT one rather than keeping two spellings of the same offset, which is
// precisely the drift that function was placed in `projectCatalog.ts` to prevent.
import { wireEventCardId } from './projection/projectCatalog'
// [Iteration 12, M9, doc `.../iteration12/04-milestones.md` §2 Wave 4] The transport-gift half's
// tile text reuses the SAME vocabulary a branch row uses one surface over (`eventCardBranchLabels
// .ts`'s own header: "a NEW vocabulary… never from a card name"). `branchLabel` ignores its `ctx`
// entirely today (that file's own doc comment), so this module — which has no `LabelCtx` of its
// own to build — passes `{}` rather than growing one just to satisfy a parameter nothing reads.
import { branchLabel } from './eventCardBranchLabels'

/** One unit type/count line inside a printed OR-branch (`engine.catalog.UnitGift`). */
export interface GrantedUnit {
  /** The WIRE unit id (`terran_marine`) — the same id space `Catalog.units` and `unitModelFor` use;
   *  never stripped here, so every consumer keeps comparing wire ids against wire ids. */
  unitDefId: string
  count: number
}

/** One printed OR-branch of a unit gift that `legal` is currently offering, ready to render. */
export interface GrantedUnitOffer {
  /** The ui `CardId` this branch belongs to. */
  cardId: number
  /** `GainUnitsChoice.optionIndex`, verbatim and opaque. */
  optionIndex: number
  /** `core`'s own printed label — `"2× Marine + 1× Siege Tank"`. Never parsed, only displayed. */
  label: string
  /** Every unit the branch grants, in printed order. Empty when the definition is unreachable. */
  units: readonly GrantedUnit[]
}

/** `resolutionModelsFor`'s `candidates` argument, for a call that reads only its `options` half.
 *  Frozen module constant rather than a fresh `[]` per call: this feeds a hook's return value, and
 *  a new array identity per render is a re-render loop waiting to happen (`SetupStaging.tsx`'s
 *  `NO_PLANETS_IN_HAND` documents the same hazard from the other direction). */
const NO_CANDIDATES: readonly never[] = []

export const NO_GRANTED_UNIT_OFFERS: readonly GrantedUnitOffer[] = []

/** The printed OR-branch list of a card's unit gift — `GainUnits.options`, or
 *  `GainUnitsOrTransports.unitOptions` for Invasion Preparation's unit branch (the engine feeds
 *  BOTH through the same `gainUnitsChoices` generator, so both index the same `optionIndex`, and
 *  `core`'s own `resolutionModelsFor` builds one `gainUnits` model from either). `undefined` when
 *  this effect is neither. */
function unitGiftOptionsOf(effect: EventCardEffectJson): unknown[] | undefined {
  if (effect.kind === 'GainUnits') return effect.options
  if (effect.kind === 'GainUnitsOrTransports') return effect.unitOptions
  return undefined
}

/**
 * One printed branch's `{unit, count}` lines, read defensively off the untyped `UnitGiftOptionJson`
 * bag — the SAME field path, with the same defensive narrowing, `core`'s own `unitGiftLabel` uses
 * to build the label (`resolutionEditor.ts:617-626`). Reading it here rather than parsing that
 * label back is the whole point: the label is a display string built through `catalog.unitName()`,
 * and reconstructing ids from it would be rename- and localisation-fragile guesswork over data the
 * wire already had.
 */
function unitGiftUnits(option: unknown): GrantedUnit[] {
  const units = (option as { units?: { unit?: string; count?: number }[] } | undefined)?.units
  if (!Array.isArray(units)) return []
  const out: GrantedUnit[] = []
  for (const u of units) {
    if (typeof u?.unit !== 'string' || u.unit.length === 0) continue
    out.push({ unitDefId: u.unit, count: typeof u.count === 'number' && u.count > 0 ? u.count : 1 })
  }
  return out
}

/**
 * The staging tiles for one selected card: one per printed option `legal` is offering right now,
 * in `optionIndexes`' order, each carrying its real printed label and its real granted units.
 *
 * `optionIndexes` is the caller's `legal` read (`commandBridge.grantedUnitOptionIndexesFromLegal`)
 * and is passed IN rather than derived here, so this module never touches `legal` at all — it is
 * the display half, and keeping it unable to answer a legality question is the point.
 *
 * `resolutionModelsFor` is called with NO candidates on purpose: its `gainUnits` model has two
 * halves, `options` (printed, definition-derived — what is wanted here) and `destinations` (which
 * would build a de-duplicated list of up to 200 area rows from the candidates). This surface reads
 * only the first, and the destination half of this gesture is answered by the map itself, through
 * `AreaMarkers`' ordinary `accepts` path against `legal`. Building a list nobody reads would be the
 * only effect of passing candidates in.
 */
export function grantedUnitOffers(
  uiCardId: number,
  optionIndexes: readonly number[],
  catalog: CatalogIndex | undefined,
  view: WirePlayerView | undefined,
): GrantedUnitOffer[] {
  if (optionIndexes.length === 0) return []
  const wireCardId = wireEventCardId(uiCardId)
  const def = wireCardId === undefined ? undefined : catalog?.eventCardDef(wireCardId)

  // `core` owns the printed-name formatting; this repo does not reimplement it (§4.3).
  const models =
    wireCardId === undefined ? [] : resolutionModelsFor(wireCardId, def, NO_CANDIDATES, { view, catalog })
  const gainUnits = models.find((m) => m.kind === 'gainUnits')
  const labelByIndex = new Map<number, string>()
  if (gainUnits?.kind === 'gainUnits') {
    for (const option of gainUnits.options.items) labelByIndex.set(option.index, option.label)
  }

  const printedOptions = (def?.effects ?? []).map(unitGiftOptionsOf).find((o) => o !== undefined) ?? []

  return optionIndexes.map((optionIndex) => ({
    cardId: uiCardId,
    optionIndex,
    // The fallback names the branch by its printed POSITION and claims nothing about its
    // contents — the honest degrade, never an invented unit name.
    label: labelByIndex.get(optionIndex) ?? `Option ${optionIndex + 1}`,
    units: unitGiftUnits(printedOptions[optionIndex]),
  }))
}

// ═══════════════════════════════════════════════════════════════════════════════════════════════
// [Iteration 12, M9 — doc `.../iteration12/04-milestones.md` §2 Wave 4, `07-implementation-seams
// .md` §5] The transport-gift half of a card's staging tiles — Invasion Preparation
// (`GainUnitsOrTransports`) and Emergency Rerouting's "gain" branch (`RelocatesOrGrantsTransports`).
// Own section, appended below the unit-gift code above (nothing above this line is touched).
//
// Unlike a unit gift, a transport gift has no printed OR-branch list to enumerate — `gainTransports`
// is just "gain `count` free transports", so there is exactly ONE tile, never a per-branch list.
// That is the whole reason this half's shape (`GrantedTransportOffer`, singular) is simpler than
// `GrantedUnitOffer[]`: no `optionIndexes` gate to read off `legal` here, because there is nothing
// to distinguish between. `live/liveGestures.ts`'s own M9 section is what decides WHETHER a session
// is active right now (a real `legal` presence check, plus — for Emergency Rerouting — whether the
// "gain" branch has actually been chosen); this module only answers "what does it say and how many"
// once the caller already has a `gainTransports` `ResolutionModel` in hand.
// ═══════════════════════════════════════════════════════════════════════════════════════════════

/** `resolutionModelsFor`'s `candidates` argument for a call that reads only definition-derived
 *  fields (`model.count`) — the transport-gift twin of `NO_CANDIDATES` above. Kept as its own named
 *  constant (rather than reusing that one) only because the two are conceptually independent call
 *  sites; both are the same frozen empty array. */
const NO_TRANSPORT_CANDIDATES: readonly never[] = NO_CANDIDATES

/**
 * The `gainTransports` `ResolutionModel` a card's OWN definition prints, read the same way
 * `grantedUnitOffers` above reads the unit half's `options` — `resolutionModelsFor` is
 * definition-derived, so `model.count` (`resolutionEditor.ts`'s `num(effect, 'transportRouteCount'
 * | 'grantedTransportCount', 1)`) is safe to read even with an empty candidate list; only
 * `model.routes` (the capped, candidate-derived destination list, hazard H11) would need real ones,
 * and nothing here reads it — the real, uncapped route set is `live/liveGestures.ts`'s own `legal`
 * scan.
 *
 * `undefined` when the design prints no transport gift at all — the ordinary case for every design
 * other than `GainTransports`/`GainUnitsOrTransports`/`RelocatesOrGrantsTransports` — OR when the
 * catalog doesn't know the card. This is the DEFINITION half only: whether legal is offering it
 * RIGHT NOW (and, for a split-effect design, whether the "gain" branch was actually chosen) is
 * `liveGestures.ts`'s job, mirroring this file's own header's two-source split.
 */
export function grantedTransportGiftModel(
  uiCardId: number,
  catalog: CatalogIndex | undefined,
  view: WirePlayerView | undefined,
): ResolutionModel | undefined {
  const wireCardId = wireEventCardId(uiCardId)
  const def = wireCardId === undefined ? undefined : catalog?.eventCardDef(wireCardId)
  if (wireCardId === undefined || !def) return undefined
  const models = resolutionModelsFor(wireCardId, def, NO_TRANSPORT_CANDIDATES, { view, catalog })
  return models.find((m) => m.kind === 'gainTransports')
}

/** One staging tile's worth of transport-gift text — core-free (`hud/**` may never import
 *  `sc-console/core`; this is the crossing point, mirroring {@link GrantedUnitOffer}). */
export interface GrantedTransportOffer {
  /** The ui `CardId` this gift belongs to. */
  cardId: number
  /** `branchLabel`'s own text for this model — never hand-written here (07 §4's rule: one place a
   *  branch's wording comes from, whether it's shown as a button row or, here, a staging tile). */
  label: string
  /** `model.count`, verbatim — how many routes the player must pick before this resolves. */
  count: number
}

/**
 * `model` → `GrantedTransportOffer`, pure and total. `model` is ALWAYS the caller's own — see this
 * file's header and `eventCardComposeStore.ts`'s hazard H10: a branch-chosen model
 * (`eventCardComposeStore.model`, Emergency Rerouting's "gain" branch) must reach this function
 * UNCHANGED, never swapped for a second, freshly-derived one (`grantedTransportGiftModel` above is
 * for the no-branch case, Invasion Preparation, only).
 */
export function grantedTransportOffer(
  uiCardId: number,
  model: Extract<ResolutionModel, { kind: 'gainTransports' }>,
): GrantedTransportOffer {
  return { cardId: uiCardId, count: model.count, label: branchLabel(model, {}) }
}
