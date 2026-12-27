/** What the player bar needs to know about a recorded game, worked out once when it is opened. */
import { topFrame } from 'sc-console/core'
import type { CatalogIndex, PlayerView } from 'sc-console/core'
import { eventLogText, type EventLogText } from '../live/hud/eventLogText'
import type { FeedEvent } from '../console/consoleStore'
import { boardsOf, type Recording } from './recording'

/** One moment of the game: the board, what led to it and how long it stays at normal speed. */
export interface Moment {
  view: PlayerView
  seq: number
  /** How many events of {@link Timeline.events} have happened by now. */
  eventCount: number
  lines: EventLogText[]
  /** False for bookkeeping that neither the board nor the event log shows. */
  visible: boolean
  dwellMs: number
}

export interface Timeline {
  seat: string
  moments: Moment[]
  events: FeedEvent[]
  /** Where each round begins. */
  rounds: { round: number; index: number }[]
  /** First and last moment of each battle. */
  battles: { from: number; to: number }[]
}

const DWELL_MS = 1300
const SILENT_MS = 250
/** Both sides' cards to read, or units lost. */
const OUTCOME_MS = 2800
const OUTCOMES = new Set([
  'SkirmishCardsRevealed',
  'BattleConcluded',
  'UnitDestroyed',
  'EventCardExecuted',
])
/** The skirmish's plate shows both sides' cards and numbers, in fewer words. */
const ON_THE_BOARD = 'SkirmishCardsRevealed'

export function timelineOf(recording: Recording, catalog: CatalogIndex): Timeline {
  const seat = recording.player
  const boards = boardsOf(recording)
  const events: FeedEvent[] = []
  const moments: Moment[] = [
    { view: boards[0]!, seq: 0, eventCount: 0, lines: [], visible: true, dwellMs: DWELL_MS },
  ]
  recording.steps.forEach((step, i) => {
    const first = step.seq - step.events.length + 1
    step.events.forEach((event, n) => events.push({ seq: first + n, event, receivedAt: 0, seat }))
    const lines = step.events
      .filter((event) => event['@kind'] !== ON_THE_BOARD)
      .map((event) => eventLogText(event, { viewer: seat, catalog }))
      .filter((line) => line !== null)
    const outcome = step.events.some((e) => OUTCOMES.has(e['@kind']))
    const visible = outcome || lines.length > 0
    moments.push({
      view: boards[i + 1]!,
      seq: step.seq,
      eventCount: events.length,
      lines,
      visible,
      dwellMs: outcome ? OUTCOME_MS : visible ? DWELL_MS : SILENT_MS,
    })
  })

  const rounds: Timeline['rounds'] = []
  const battles: Timeline['battles'] = []
  moments.forEach(({ view }, index) => {
    const { round, stack } = view.state.flow
    const setup = stack.some((frame) => frame['@kind'] === 'SetupFrame')
    if (!setup && round > (rounds.at(-1)?.round ?? 0)) rounds.push({ round, index })
    if (topFrame(view)?.['@kind'] !== 'BattleFrame') return
    const last = battles.at(-1)
    if (last?.to === index - 1) last.to = index
    else battles.push({ from: index, to: index })
  })
  return { seat, moments, events, rounds, battles }
}

/** The next moment something can be seen to happen, or the end of the game. */
export function stepForward({ moments }: Timeline, from: number): number {
  const next = moments.findIndex((m, i) => i > from && m.visible)
  return next < 0 ? moments.length - 1 : next
}

export function stepBack({ moments }: Timeline, from: number): number {
  for (let i = from - 1; i > 0; i--) if (moments[i]!.visible) return i
  return 0
}

export function nextRound({ rounds, moments }: Timeline, from: number): number {
  return rounds.find((r) => r.index > from)?.index ?? moments.length - 1
}

/** The beginning of this round, or of the one before when this one has only just begun. */
export function previousRound(timeline: Timeline, from: number): number {
  const justBegun = stepBack(timeline, from)
  return timeline.rounds.findLast((r) => r.index < justBegun)?.index ?? 0
}

/** What the event log said last at this moment, newest first. */
export function linesAt({ moments }: Timeline, index: number): EventLogText[] {
  const said = moments.slice(0, index + 1).findLast((m) => m.lines.length > 0)
  return said?.lines.toReversed() ?? []
}
