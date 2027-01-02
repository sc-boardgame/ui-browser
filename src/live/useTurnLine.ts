import { topFrame } from 'sc-console/core'
import { useGameStore } from '../state/gameStore'
import { useLiveStore } from './liveStore'
import { getLiveSession } from './sessionRegistry'
import { openOrderSpecialSource } from './projection/specialOrder'
import { useSeveralSeats } from './seats'
import { turnLine, type TurnLine } from './turnLine'

const isTouch = () =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(pointer: coarse)').matches

export function useTurnLine(): TurnLine | null {
  const phase = useGameStore((s) => s.phase)
  const players = useGameStore((s) => s.players)
  const localPlayerId = useGameStore((s) => s.localPlayerId)
  const severalSeats = useSeveralSeats()
  const wireView = useLiveStore((s) => s.wireView)
  const catalog = getLiveSession()?.catalog
  return turnLine({
    phase,
    players,
    localPlayerId,
    severalSeats,
    frame: wireView ? (topFrame(wireView) ?? null) : null,
    isSpecial: wireView !== null && openOrderSpecialSource(wireView, catalog) !== null,
    planetName: (id) => catalog?.planetName(id) ?? id,
    touch: isTouch(),
  })
}

/** The planet of the viewer's own Build order, or null when they have none under way. */
export function useBuildPlace(): string | null {
  const localPlayerId = useGameStore((s) => s.localPlayerId)
  const wireView = useLiveStore((s) => s.wireView)
  const frame = wireView ? topFrame(wireView) : undefined
  if (frame?.['@kind'] !== 'BuildFrame' || frame.order.owner !== localPlayerId) return null
  return getLiveSession()?.catalog?.planetName(frame.planet) ?? frame.planet
}
