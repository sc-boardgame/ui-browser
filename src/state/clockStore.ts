/** The game's time limits as last heard from the server. `clocks` stays null in a game without any. */
import { useEffect, useState } from 'react'
import { create } from 'zustand'
import type { Clocks, SeatClock, SeatVote } from 'sc-console/core'

export type { Clocks, SeatClock, SeatVote }

interface ClockStore {
  clocks: Clocks | null
  /** `performance.now()` when they arrived: every time in them counts down from there. */
  at: number
  setClocks: (clocks: Clocks | null) => void
}

export const useClockStore = create<ClockStore>((set) => ({
  clocks: null,
  at: 0,
  setClocks: (clocks) => set({ clocks, at: performance.now() }),
}))

/** Counts `ms`, as it was when the clocks arrived, down to zero. Renders once a second. */
export function useTimeLeft(ms: number | null | undefined): number | null {
  const at = useClockStore((s) => s.at)
  const [now, setNow] = useState(() => performance.now())
  const runs = ms !== null && ms !== undefined
  useEffect(() => {
    if (!runs) return
    setNow(performance.now())
    const id = window.setInterval(() => setNow(performance.now()), 1000)
    return () => window.clearInterval(id)
  }, [runs, at])
  return runs ? Math.max(0, ms - Math.max(0, now - at)) : null
}

/** "29 d 23 h", "11 h 42 min", "42 min", and "4:59" in the last five minutes. */
export function longTime(ms: number): string {
  const minutes = Math.floor(ms / 60_000)
  if (minutes < 5) return shortTime(ms)
  if (minutes < 60) return `${minutes} min`
  const hours = Math.floor(minutes / 60)
  return hours < 24
    ? `${hours} h ${minutes % 60} min`
    : `${Math.floor(hours / 24)} d ${hours % 24} h`
}

/** "1:05". */
export function shortTime(ms: number): string {
  const seconds = Math.ceil(ms / 1000)
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

/** The seat whose clock to show: one of your own if it runs, otherwise whoever the game waits for. */
export function runningSeat(clocks: Clocks | null, own: readonly string[]): SeatClock | null {
  const running = clocks?.seats.filter((s) => s.leftMs !== null || s.random) ?? []
  return running.find((s) => own.includes(s.player)) ?? running[0] ?? null
}

/** The extensions a seat has left, or null while nobody plays it who could use them. */
export const extensionsOf = (seat: SeatClock | undefined): number | null =>
  seat?.by === 'HUMAN' || seat?.by === 'AI' ? seat.extensions : null

/** From here on the time counts as running out. */
export const isLow = (leftMs: number, limitMs: number): boolean =>
  leftMs <= Math.min(30_000, limitMs / 3)
