/** grantedUnits — what an Event card's unit-gift branch LOOKS like. */
import { resolutionModelsFor } from 'sc-console/core'
import type {
  CatalogIndex,
  EventCardEffectJson,
  PlayerView as WirePlayerView,
  ResolutionModel,
} from 'sc-console/core'
import { wireEventCardId } from './projection/projectCatalog'
// The transport-gift half's tile text reuses the SAME vocabulary a branch row uses one surface
// over. `branchLabel` ignores its `ctx` entirely today, so this module — which has no `LabelCtx`
// of its own to build — passes `{}` rather than growing one just to satisfy a parameter nothing
// reads.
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

/**
 * The printed OR-branch list of a card's unit gift — `GainUnits.options`, or
 * `GainUnitsOrTransports.unitOptions` for Invasion Preparation's unit branch (the engine feeds
 * BOTH through the same `gainUnitsChoices` generator, so both index the same `optionIndex`, and
 * `core`'s own `resolutionModelsFor` builds one `gainUnits` model from either).
 */
function unitGiftOptionsOf(effect: EventCardEffectJson): unknown[] | undefined {
  if (effect.kind === 'GainUnits') return effect.options
  if (effect.kind === 'GainUnitsOrTransports') return effect.unitOptions
  return undefined
}

/**
 * One printed branch's `{unit, count}` lines, read defensively off the untyped
 * `UnitGiftOptionJson` bag — the SAME field path, with the same defensive narrowing, `core`'s
 * own `unitGiftLabel` uses to build the label (`resolutionEditor.ts:617-626`).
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
    wireCardId === undefined
      ? []
      : resolutionModelsFor(wireCardId, def, NO_CANDIDATES, { view, catalog })
  const gainUnits = models.find((m) => m.kind === 'gainUnits')
  const labelByIndex = new Map<number, string>()
  if (gainUnits?.kind === 'gainUnits') {
    for (const option of gainUnits.options.items) labelByIndex.set(option.index, option.label)
  }

  const printedOptions =
    (def?.effects ?? []).map(unitGiftOptionsOf).find((o) => o !== undefined) ?? []

  return optionIndexes.map((optionIndex) => ({
    cardId: uiCardId,
    optionIndex,
    // The fallback names the branch by its printed POSITION and claims nothing about its
    // contents — the honest degrade, never an invented unit name.
    label: labelByIndex.get(optionIndex) ?? `Option ${optionIndex + 1}`,
    units: unitGiftUnits(printedOptions[optionIndex]),
  }))
}

// The transport-gift half of a card's staging tiles — Invasion Preparation
// (`GainUnitsOrTransports`) and Emergency Rerouting's "gain" branch
// (`RelocatesOrGrantsTransports`). Own section, appended below the unit-gift code above.

/** `resolutionModelsFor`'s `candidates` argument for a call that reads only definition-derived
 *  fields (`model.count`) — the transport-gift twin of `NO_CANDIDATES` above. Kept as its own named
 *  constant (rather than reusing that one) only because the two are conceptually independent call
 *  sites; both are the same frozen empty array. */
const NO_TRANSPORT_CANDIDATES: readonly never[] = NO_CANDIDATES

/**
 * The `gainTransports` `ResolutionModel` a card's OWN definition prints, read the same way
 * `grantedUnitOffers` above reads the unit half's `options`.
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

/** `model` → `GrantedTransportOffer`, pure and total. */
export function grantedTransportOffer(
  uiCardId: number,
  model: Extract<ResolutionModel, { kind: 'gainTransports' }>,
): GrantedTransportOffer {
  return { cardId: uiCardId, count: model.count, label: branchLabel(model, {}) }
}
