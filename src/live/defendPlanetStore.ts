/**
 * defendPlanetStore — the planet the viewer picked "Defend order" for in a planet click's chooser,
 * before he has chosen the area (`UseDefendOrder` names both, so nothing is submitted yet). While it
 * is set and the server still offers the Defend order there, the Defend token staging tile is up
 * and that planet's offered areas are lit; dropping the token on one submits its `UseDefendOrder`.
 *
 * UI-local only. Cleared on a successful drop, on the tile's Cancel, and as soon as the legal set
 * stops offering the Defend order on that planet (another order placed, the turn passed), so a
 * stale pick can never resurface on a later turn.
 */
import { create } from 'zustand'
import type { Command } from 'sc-console/core'
import { matchUseDefendOrderOnPlanet } from './commandBridge'
import { useLiveStore } from './liveStore'

export interface DefendPlanetStore {
  /** The UI planet id picked for the Defend order, or `null`. */
  planet: string | null
  choose: (uiPlanetId: string) => void
  clear: () => void
}

export const useDefendPlanetStore = create<DefendPlanetStore>((set) => ({
  planet: null,
  choose: (planet) => set({ planet }),
  clear: () => set({ planet: null }),
}))

/** Whether `legal` still offers the Defend order on `uiPlanetId`. */
export function defendOfferedOn(legal: readonly Command[] | null, uiPlanetId: string): boolean {
  return !!legal && matchUseDefendOrderOnPlanet(legal, { uiPlanetId }).candidates.length > 0
}

useLiveStore.subscribe((s) => {
  const { planet, clear } = useDefendPlanetStore.getState()
  if (planet !== null && !defendOfferedOn(s.legal, planet)) clear()
})
