/**
 * liveStore — the zustand slice for what the map-command BRIDGE needs that `gameStore` must not
 * carry. Holds the last projected WIRE view (frame stack, raw ids — for reading server state the
 * UI shape doesn't expose), the `ProjectionIndex`, and a coalesced legal-command cache (so map
 * affordances get legality without a per-gesture fetch, the same staleness discipline `DoMenu`
 * already uses for its own separate cache — unifying the two is a cheap later cleanup,
 * deliberately not done here).
 */
import { create } from 'zustand'
import type { Command, PlayerView as WirePlayerView } from 'sc-console/core'
import type { ProjectionIndex } from './projection/projectView'

export interface LiveStore {
  /** The last projected wire `PlayerView` (raw ids, full frame stack) — null until the first
   *  projection lands. */
  wireView: WirePlayerView | null
  /**
   * The lookup tables Stream A's projection derives alongside the UI view — null until the first
   * projection lands.
   */
  index: ProjectionIndex | null
  /** The active seat's current legal commands (core wire type) — null until first fetched. */
  legal: Command[] | null
  /** The `consoleStore.lastSeq` the legal set above was fetched at (0 = never fetched). */
  legalSeq: number
  /**
   * The seat `legal` was fetched AS — `null` when nothing usable is cached. `legal-commands` is
   * per-seat redacted, so a sequence number alone can never say whether the cached set is still
   * the right answer: a hotseat switch replaces the answer without moving a seq.
   */
  legalSeat: string | null

  /** Records one projection result (called on every `getView()`/re-seed). */
  setProjection: (wire: WirePlayerView, index: ProjectionIndex) => void
  /** Records a freshly-fetched legal-command set at the seq AND the seat it was fetched for.
   *  `seat` is `null` only where no seat identity applies (tests) — the live wiring always
   *  supplies the seat it actually issued the request as. */
  setLegal: (cmds: Command[], seq: number, seat: string | null) => void
  /** Drops the cached legal set (back to "never fetched"). Called the instant the active seat
   *  changes: until the new seat's own set lands, offering the PREVIOUS seat's commands would be
   *  offering commands this seat may not issue (the server answers those with `403`), so the
   *  honest state is "no affordances yet", not "the last seat's affordances". */
  invalidateLegal: () => void
  /** Resets to the initial (pre-projection) state — live-mode exit / a fresh `connect()`. */
  clear: () => void
}

const initialState: Pick<LiveStore, 'wireView' | 'index' | 'legal' | 'legalSeq' | 'legalSeat'> = {
  wireView: null,
  index: null,
  legal: null,
  legalSeq: 0,
  legalSeat: null,
}

/** The cache-only half of {@link initialState} — what `invalidateLegal` restores (the projection
 *  is deliberately left alone: a seat change re-fetches the view on its own path). */
const emptyLegalCache: Pick<LiveStore, 'legal' | 'legalSeq' | 'legalSeat'> = {
  legal: null,
  legalSeq: 0,
  legalSeat: null,
}

export const useLiveStore = create<LiveStore>((set) => ({
  ...initialState,

  setProjection: (wire, index) => set({ wireView: wire, index }),

  setLegal: (cmds, seq, seat) => set({ legal: cmds, legalSeq: seq, legalSeat: seat }),

  invalidateLegal: () => set({ ...emptyLegalCache }),

  clear: () => set({ ...initialState }),
}))
