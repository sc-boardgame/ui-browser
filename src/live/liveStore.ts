/**
 * liveStore — the zustand slice for what the map-command BRIDGE (Stream C) needs that `gameStore`
 * must not carry (`gameStore` stays exactly `PlayerView`-shaped — hookup Phase 3, doc 02 §2.5).
 * Holds the last projected WIRE view (frame stack, raw ids — for reading server state the UI
 * shape doesn't expose), the `ProjectionIndex` (group→`UnitId[]`, route maps, planet ids — Stream
 * A's lookup tables), and a coalesced legal-command cache (so map affordances get legality
 * without a per-gesture fetch, the same staleness discipline `DoMenu` already uses for its own
 * separate cache — unifying the two is a cheap later cleanup, deliberately not done here).
 *
 * THIS SHAPE IS FROZEN for Stream C in the same spirit `consoleStore`'s shape is frozen for
 * Streams C/D: additive fields only, nothing reshaped. Narrow-selector convention applies here
 * too — `useLiveStore(s => s.legal)`, never destructure the whole store.
 *
 * Populated by `SessionEngineClient.getView()` (`setProjection`, on every fetch) and
 * `src/live/liveWiring.ts` (`setProjection` on every re-seed, `setLegal` on every coalesced legal-
 * command refresh). `clear()` is for live-mode exit / a fresh `connect()` — nothing calls it yet
 * (Stream C wires that up once the bridge exists to consume/discard this state).
 */
import { create } from 'zustand'
import type { Command, PlayerView as WirePlayerView } from 'sc-console/core'
import type { ProjectionIndex } from './projection/projectView'

export interface LiveStore {
  /** The last projected wire `PlayerView` (raw ids, full frame stack) — null until the first
   *  projection lands. */
  wireView: WirePlayerView | null
  /** The lookup tables Stream A's projection derives alongside the UI view — null until the
   *  first projection lands. */
  index: ProjectionIndex | null
  /** The active seat's current legal commands (core wire type) — null until first fetched. */
  legal: Command[] | null
  /** The `consoleStore.lastSeq` the legal set above was fetched at (0 = never fetched). */
  legalSeq: number

  /** Records one projection result (called on every `getView()`/re-seed). */
  setProjection: (wire: WirePlayerView, index: ProjectionIndex) => void
  /** Records a freshly-fetched legal-command set at the seq it was fetched at. */
  setLegal: (cmds: Command[], seq: number) => void
  /** Resets to the initial (pre-projection) state — live-mode exit / a fresh `connect()`. */
  clear: () => void
}

const initialState: Pick<LiveStore, 'wireView' | 'index' | 'legal' | 'legalSeq'> = {
  wireView: null,
  index: null,
  legal: null,
  legalSeq: 0,
}

export const useLiveStore = create<LiveStore>((set) => ({
  ...initialState,

  setProjection: (wire, index) => set({ wireView: wire, index }),

  setLegal: (cmds, seq) => set({ legal: cmds, legalSeq: seq }),

  clear: () => set({ ...initialState }),
}))
