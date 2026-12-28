/**
 * Ultimate Sacrifice on the map: a click on one of your units, then a click on the area of its
 * planet to wipe. Sent only after a confirmation, because it can't be taken back.
 */
import { idKey, unitArea } from 'sc-console/core'
import type { PlayerId, Unit, UnitId, UseUltimateSacrifice } from 'sc-console/core'
import { create } from 'zustand'
import { requestConfirm } from '../state/confirmStore'
import { namePlayers } from '../state/playerNames'
import { unitTokenId } from './fx/boardPieces'
import { liveLabelCtx, liveModeActive, submitAndReport } from './liveGestures'
import type { LiveDragPayload } from './liveGestures'
import { useLiveStore } from './liveStore'

interface AreaRef {
  planetId: string
  areaIndex: number
}

/** The unit picked to be sacrificed, while its area is still to be chosen. */
export const useSacrificePickStore = create<{ unit: UnitId | null }>(() => ({ unit: null }))

export function clearSacrificePick(): void {
  useSacrificePickStore.setState({ unit: null })
}

const isSame = (a: UnitId, b: UnitId): boolean => idKey(a) === idKey(b)

/** What the server offers this player, empty when no Ultimate Sacrifice is owed. */
export function sacrificeOffers(): UseUltimateSacrifice[] {
  if (!liveModeActive()) return []
  return (useLiveStore.getState().legal ?? []).filter(
    (c): c is UseUltimateSacrifice => c['@type'] === 'UseUltimateSacrifice',
  )
}

useLiveStore.subscribe(() => {
  const { unit } = useSacrificePickStore.getState()
  if (unit && !sacrificeOffers().some((c) => isSame(c.sacrificed, unit))) clearSacrificePick()
})

/** Every unit on the board as the server sees it, also those under Mind Control. */
function boardUnits(): Unit[] {
  return (useLiveStore.getState().wireView?.state.units ?? []).map((u) => u.value)
}

/** The offer to wipe this area with the picked unit. */
function offerFor({ planetId, areaIndex }: AreaRef): UseUltimateSacrifice | undefined {
  const { unit } = useSacrificePickStore.getState()
  const { index } = useLiveStore.getState()
  if (!unit || !index) return undefined
  const home = boardUnits().find((u) => isSame(u.id, unit))
  const at = home && unitArea(home)
  if (!at || index.planetIdMap.toUi(at.planet) !== planetId) return undefined
  return sacrificeOffers().find((c) => isSame(c.sacrificed, unit) && c.areaIndex === areaIndex)
}

export function sacrificeAcceptsArea(planetId: string, areaIndex: number): boolean {
  return offerFor({ planetId, areaIndex }) !== undefined
}

/** The tokens a click can pick, by `unitTokenId`, and which of them is picked. */
export function sacrificeTokens(): ReadonlyMap<string, 'offered' | 'picked'> {
  const tokens = new Map<string, 'offered' | 'picked'>()
  const offers = sacrificeOffers()
  const { index } = useLiveStore.getState()
  if (offers.length === 0 || !index) return tokens
  const { unit: picked } = useSacrificePickStore.getState()
  const offered = new Set(offers.map((c) => idKey(c.sacrificed)))
  for (const [groupId, members] of index.unitsByGroup)
    members.forEach((unit, i) => {
      if (picked && isSame(unit, picked)) tokens.set(unitTokenId(groupId, i), 'picked')
      else if (!picked && offered.has(idKey(unit))) tokens.set(unitTokenId(groupId, i), 'offered')
    })
  return tokens
}

/**
 * A click on any unit. Once a unit is picked, a unit on its planet stands for the area it is in,
 * since units cover most of a full area; the picked one itself is put back.
 */
export function handleSacrificeUnitClick(payload: LiveDragPayload): boolean {
  const offers = sacrificeOffers()
  const { index } = useLiveStore.getState()
  if (offers.length === 0 || !index || payload.memberIndex === undefined) return false
  const unit = index.unitsByGroup.get(payload.id)?.[payload.memberIndex]
  if (!unit) return false
  const { unit: picked } = useSacrificePickStore.getState()
  if (picked && isSame(picked, unit)) clearSacrificePick()
  else if (
    payload.from === undefined ||
    payload.fromAreaIndex === undefined ||
    !handleSacrificeAreaClick(payload.from, payload.fromAreaIndex)
  ) {
    if (offers.some((c) => isSame(c.sacrificed, unit))) useSacrificePickStore.setState({ unit })
  }
  return true
}

/** A click on an area. Returns whether it answered the card. */
export function handleSacrificeAreaClick(planetId: string, areaIndex: number): boolean {
  const offer = offerFor({ planetId, areaIndex })
  if (!offer) return false
  void confirmSacrifice(offer)
  return true
}

async function confirmSacrifice(offer: UseUltimateSacrifice): Promise<void> {
  const confirmed = await requestConfirm({
    title: `Sacrifice your ${unitName(offer.sacrificed)}?`,
    detail: casualtyLine(offer),
    confirmLabel: 'Sacrifice',
    denyLabel: 'Back',
  })
  if (confirmed) await submitAndReport(offer)
}

const unitName = (unit: UnitId): string => liveLabelCtx().catalog?.unitName(unit.type) ?? unit.type

/** Who dies with it: everyone in the area but heroes. */
function casualtyLine(offer: UseUltimateSacrifice): string {
  const units = boardUnits()
  const home = units.find((u) => isSame(u.id, offer.sacrificed))
  const planet = home && unitArea(home)?.planet
  const counts = new Map<PlayerId, Map<string, number>>()
  for (const unit of units) {
    const at = unitArea(unit)
    if (at?.planet !== planet || at?.areaIndex !== offer.areaIndex) continue
    if (unit.heroFrom || isSame(unit.id, offer.sacrificed)) continue
    const side = unit.mindControlledBy ?? unit.id.owner
    const own = counts.get(side) ?? new Map<string, number>()
    const name = unitName(unit.id)
    own.set(name, (own.get(name) ?? 0) + 1)
    counts.set(side, own)
  }
  if (counts.size === 0) return 'No other unit dies in this area.'
  const sides = [...counts].map(([side, own]) => {
    const list = [...own].map(([name, count]) => `${count}× ${name}`).join(', ')
    return `${side === offer.player ? 'your' : `${namePlayers(side)}'s`} ${list}`
  })
  return `Also dies: ${sides.join('; ')}.`
}
