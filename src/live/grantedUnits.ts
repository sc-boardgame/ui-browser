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
import type { CatalogIndex, EventCardEffectJson, PlayerView as WirePlayerView } from 'sc-console/core'
import { EVENT_CARD_ID_OFFSET } from './projection/projectCatalog'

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

/** The wire `EventCardId` behind a ui `CardId`, or `undefined` when the id is not in the event-card
 *  namespace at all (a combat/technology card id — `projectCatalog.ts`'s `uiEventCardId` reserves
 *  everything at or above `EVENT_CARD_ID_OFFSET`). The one inverse of that mapping in this repo. */
export function wireEventCardIdOf(uiCardId: number): number | undefined {
  return uiCardId >= EVENT_CARD_ID_OFFSET ? uiCardId - EVENT_CARD_ID_OFFSET : undefined
}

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
  const wireCardId = wireEventCardIdOf(uiCardId)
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
