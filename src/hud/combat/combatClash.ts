/** When each skirmish of the battle on screen is revealed: cards turn over, units strike, losers fall. */
import { create } from 'zustand'
import { now } from '../../live/fx/motions'
import { motionOn } from '../../state/motionPref'

export const CARD_TURN_MS = 340
/** From the reveal until the two front units meet. */
export const IMPACT_MS = 560
const STRIKE_FROM_MS = 340
const RETURN_MS = 300
export const FALL_MS = 380
/** Skirmishes revealed together strike one after the other. */
const CLASH_GAP_MS = 520

/** Which reveal belongs to which skirmish; what was on the cards does not matter here. */
interface Reveal {
  row: number
  seq: number
}

interface Clash {
  seq: number
  start: number
}

export const useClashStore = create<{ clashes: ReadonlyMap<number, Clash> }>(() => ({
  clashes: new Map(),
}))

/**
 * Starts a clash for every reveal not seen before. `firstLook` is true when the battle has only
 * just come on screen, so what was already resolved simply lies there.
 */
export function noteReveals(reveals: ReadonlyMap<number, Reveal>, firstLook: boolean): void {
  const { clashes } = useClashStore.getState()
  const next = new Map<number, Clash>()
  let latest = Math.max(-Infinity, ...[...clashes.values()].map((c) => c.start))
  let changed = clashes.size !== reveals.size
  for (const { row, seq } of [...reveals.values()].sort((a, b) => a.seq - b.seq)) {
    const known = clashes.get(row)
    if (known?.seq === seq) {
      next.set(row, known)
      continue
    }
    changed = true
    const start = firstLook || !motionOn() ? -Infinity : Math.max(now(), latest + CLASH_GAP_MS)
    latest = Math.max(latest, start)
    next.set(row, { seq, start })
  }
  if (changed) useClashStore.setState({ clashes: next })
}

const shown = new Set<string>()

/** Whether this piece is on the table for the first time in this battle. */
export function firstShown(key: string): boolean {
  if (shown.has(key)) return false
  shown.add(key)
  return true
}

export function openTable(): void {
  shown.clear()
}

/** When this row's clash starts; -Infinity if it needs no showing. */
export function clashStart(row: number): number {
  return useClashStore.getState().clashes.get(row)?.start ?? -Infinity
}

/** How far a front unit is into its strike: 0 at its place, 1 where the two meet. */
export function strikeAt(start: number, at: number): number {
  const t = at - start
  if (t <= STRIKE_FROM_MS || t >= IMPACT_MS + RETURN_MS) return 0
  if (t < IMPACT_MS) return ((t - STRIKE_FROM_MS) / (IMPACT_MS - STRIKE_FROM_MS)) ** 2
  return (1 - (t - IMPACT_MS) / RETURN_MS) ** 2
}

/** 0 standing, 1 on its side, with one small bounce. */
export function fallAt(start: number, at: number): number {
  const t = Math.min(1, Math.max(0, (at - start) / FALL_MS))
  if (t < 0.7) return (t / 0.7) ** 2
  return 1 - 0.09 * Math.sin(((t - 0.7) / 0.3) * Math.PI)
}
