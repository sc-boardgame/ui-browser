import { create } from 'zustand'
import type { EventLogText } from '../live/hud/eventLogText'

interface ReplayMode {
  /** A finished game is shown again: the board is live but nothing on it can be done. */
  on: boolean
  /** What has just happened, newest first. */
  lines: readonly EventLogText[]
}

export const useReplayMode = create<ReplayMode>(() => ({ on: false, lines: [] }))
