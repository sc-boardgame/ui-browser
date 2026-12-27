import { create } from 'zustand'
import type { CatalogIndex } from 'sc-console/core'
import { usePlayerNamesStore } from '../state/playerNames'
import { useReplayMode } from '../state/replayMode'
import {
  readCatalog,
  readGame,
  readRecording,
  ReplayError,
  type ReplayGame,
  type ReplayProblem,
} from './replayClient'
import type { ReplayLink } from './replayLink'
import { showMoment, showSeat } from './showMoment'
import { linesAt, timelineOf, type Timeline } from './timeline'

export const SPEEDS = [0.5, 1, 2, 4] as const
export type Speed = (typeof SPEEDS)[number]

interface ReplayState {
  link: ReplayLink | null
  game: ReplayGame | null
  catalog: CatalogIndex | null
  timeline: Timeline | null
  problem: ReplayProblem | null
  index: number
  playing: boolean
  speed: Speed
  /** While the timeline is being dragged, playback waits. */
  scrubbing: boolean
  switching: boolean
}

export const useReplayStore = create<ReplayState>(() => ({
  link: null,
  game: null,
  catalog: null,
  timeline: null,
  problem: null,
  index: 0,
  playing: false,
  speed: 1,
  scrubbing: false,
  switching: false,
}))

const { getState: get, setState: set } = useReplayStore

const problemOf = (cause: unknown): ReplayProblem => {
  if (cause instanceof ReplayError) return cause.problem
  console.error('The replay could not be read', cause)
  return 'unreadable'
}

export async function openReplay(link: ReplayLink): Promise<void> {
  useReplayMode.setState({ on: true })
  set({ link, problem: null })
  try {
    const game = await readGame(link)
    const recording = await readRecording(link, game.seats[0]!)
    const catalog = await readCatalog(link, recording.start.state.ruleset.broodWar)
    const names: Record<string, string> = {}
    for (const { playerId, name } of game.players) if (name) names[playerId] = name
    usePlayerNamesStore.setState({ names })
    const timeline = timelineOf(recording, catalog)
    showSeat(timeline, catalog)
    showMoment(timeline, 0, catalog, 'jump')
    set({ game, catalog, timeline, index: 0, playing: true })
  } catch (cause) {
    set({ problem: problemOf(cause) })
  }
}

const lastIndex = (timeline: Timeline): number => timeline.moments.length - 1

const RULES_CHANGED = 'The replay ends here: the rules have changed since.'

/** Says what led to the moment shown. */
function tell(): void {
  const { timeline, index, game } = get()
  if (!timeline) return
  const lines = linesAt(timeline, index)
  if (index === lastIndex(timeline) && game?.whole === false)
    lines.unshift({ player: null, text: RULES_CHANGED })
  useReplayMode.setState({ lines })
}

function show(index: number, how: 'play' | 'jump'): void {
  const { timeline, catalog, index: before } = get()
  if (!timeline || !catalog) return
  const to = Math.min(Math.max(index, 0), lastIndex(timeline))
  if (to === before) return
  showMoment(timeline, to, catalog, how)
  set({ index: to })
  tell()
}

/** On to a later moment as if it were played, with its animations. */
export const playTo = (index: number): void => show(index, 'play')
export const jumpTo = (index: number): void => show(index, 'jump')

export function togglePlaying(): void {
  const { playing, index, timeline } = get()
  if (!timeline) return
  if (!playing && index === lastIndex(timeline)) jumpTo(0)
  set({ playing: !playing })
}

const timelines = new Map<string, Timeline>()

/** The same moment through another player's eyes. */
export async function watchSeat(seat: string): Promise<void> {
  const { link, catalog, timeline, switching } = get()
  if (!link || !catalog || !timeline || switching || seat === timeline.seat) return
  timelines.set(timeline.seat, timeline)
  set({ switching: true })
  try {
    const next = timelines.get(seat) ?? timelineOf(await readRecording(link, seat), catalog)
    const index = Math.min(get().index, lastIndex(next))
    showSeat(next, catalog)
    showMoment(next, index, catalog, 'jump')
    set({ timeline: next, index })
    tell()
  } catch (cause) {
    set({ problem: problemOf(cause) })
  } finally {
    set({ switching: false })
  }
}
