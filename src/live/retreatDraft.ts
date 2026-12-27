/**
 * A retreat put together on the map: the player drags the units there one by one, and the retreat is
 * sent once all that must leave have a place. All of them go to one area (`BTL-BG-300`).
 */
import { idKey } from 'sc-console/core'
import type { Command, Retreat, UnitId } from 'sc-console/core'
import { create } from 'zustand'
import { matchRetreatDrop, sourceUiPlanetOf } from './commandBridge'
import type { ProjectionIndex } from './projection/projectView'

export interface AreaRef {
  uiPlanetId: string
  areaIndex: number
}

export interface RetreatDraft {
  /** In the order they were dragged. The first ones get the room, the rest is lost (`BTL-BG-310`). */
  units: readonly UnitId[]
  to: AreaRef | null
  /** Sent, and the server has not answered yet. */
  sending: boolean
}

export const NO_RETREAT_DRAFT: RetreatDraft = { units: [], to: null, sending: false }

export const useRetreatDraftStore = create<RetreatDraft>(() => NO_RETREAT_DRAFT)

export function clearRetreatDraft(): void {
  if (useRetreatDraftStore.getState() !== NO_RETREAT_DRAFT)
    useRetreatDraftStore.setState(NO_RETREAT_DRAFT, true)
}

export interface OwedRetreat {
  offers: readonly Retreat[]
  /** Every unit that may be among those that leave. */
  units: readonly UnitId[]
  required: number
  /** The area they leave. */
  from: AreaRef
}

/** The retreat this player owes, or null. The server offers it to nobody else. */
export function owedRetreat(legal: readonly Command[], from: AreaRef | null): OwedRetreat | null {
  const offers = legal.filter((c): c is Retreat => c['@type'] === 'Retreat')
  if (offers.length === 0 || from === null) return null
  const units = new Map<string, UnitId>()
  for (const offer of offers) for (const u of offer.units) units.set(idKey(u), u)
  return { offers, units: [...units.values()], required: offers[0]!.units.length, from }
}

const sameArea = (a: AreaRef | null, b: AreaRef): boolean =>
  a !== null && a.uiPlanetId === b.uiPlanetId && a.areaIndex === b.areaIndex

const has = (units: readonly UnitId[], unit: UnitId): boolean => {
  const key = idKey(unit)
  return units.some((u) => idKey(u) === key)
}

/** The server's own offer for this area. Several routes may lead there; it does not matter which. */
export function retreatOffer(
  owed: OwedRetreat,
  index: ProjectionIndex,
  to: AreaRef,
): Retreat | undefined {
  return matchRetreatDrop(owed.offers, index, {
    draggedUnit: undefined,
    sourceUiPlanetId: owed.from.uiPlanetId,
    toUiPlanetId: to.uiPlanetId,
    toAreaIndex: to.areaIndex,
  }).candidates[0] as Retreat | undefined
}

/** The draft after `unit` was dropped on `to`, or null where it cannot go. */
export function draftAfterDrop(
  owed: OwedRetreat,
  index: ProjectionIndex,
  draft: RetreatDraft,
  unit: UnitId,
  to: AreaRef,
): RetreatDraft | null {
  if (draft.sending || !has(owed.units, unit)) return null
  const placed = has(draft.units, unit)
  const everyone = owed.required === owed.units.length
  const key = idKey(unit)
  const others = draft.units.filter((u) => idKey(u) !== key)
  if (sameArea(owed.from, to)) {
    if (!placed) return null
    return everyone || others.length === 0 ? NO_RETREAT_DRAFT : { ...draft, units: others }
  }
  if (sameArea(draft.to, to) ? placed : others.length > 0) return null
  if (others.length >= owed.required || !retreatOffer(owed, index, to)) return null
  const units = [...others, unit]
  if (everyone) units.push(...owed.units.filter((u) => !has(units, u)))
  return { units, to, sending: false }
}

/** Takes the last unit back; all of them where they only go together. */
export function draftAfterUndo(owed: OwedRetreat, draft: RetreatDraft): RetreatDraft {
  if (owed.required === owed.units.length || draft.units.length <= 1) return NO_RETREAT_DRAFT
  return { ...draft, units: draft.units.slice(0, -1) }
}

/** Where the board draws `unit`'s token: its group and its place in it. */
export function tokenOfUnit(
  index: ProjectionIndex,
  unit: UnitId,
): { groupId: string; memberIndex: number } | null {
  const key = idKey(unit)
  for (const [groupId, members] of index.unitsByGroup) {
    const memberIndex = members.findIndex((u) => idKey(u) === key)
    if (memberIndex >= 0 && sourceUiPlanetOf(index, groupId) !== undefined)
      return { groupId, memberIndex }
  }
  return null
}
