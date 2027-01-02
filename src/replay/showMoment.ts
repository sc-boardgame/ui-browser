/** Puts one moment of a recorded game on the board, through the stores a live game uses. */
import { topFrame } from 'sc-console/core'
import type { CatalogIndex, GameSession, PlayerView } from 'sc-console/core'
import { useConsoleStore } from '../console/consoleStore'
import { noteBoard, resetBoardFx } from '../live/fx/boardFx'
import { forgetBattleUnits } from '../live/liveReact'
import { useLiveStore } from '../live/liveStore'
import { projectCatalog } from '../live/projection/projectCatalog'
import { projectView } from '../live/projection/projectView'
import { setLiveSession } from '../live/sessionRegistry'
import type { Catalog } from '../engine/types'
import { useCombatStore } from '../state/combatStore'
import { useGameStore } from '../state/gameStore'
import { usePlayerNamesStore } from '../state/playerNames'
import type { Timeline } from './timeline'

/** The board asks the session for card and planet names. Nothing can be sent through this one. */
function readOnlySession(catalog: CatalogIndex, seat: string): GameSession {
  const refuse = () => Promise.reject(new Error('A replay cannot be changed'))
  return {
    catalog,
    activeSeat: seat,
    loadCatalog: () => Promise.resolve(catalog),
    legalCommands: () => Promise.resolve([]),
    submit: refuse,
    view: refuse,
  } as unknown as GameSession
}

const inBattle = (view: PlayerView | null): boolean =>
  view !== null && topFrame(view)?.['@kind'] === 'BattleFrame'

let uiCatalog: { of: CatalogIndex; is: Catalog } | null = null

/** Opens the board for one seat. Call before its first {@link showMoment}. */
export function showSeat(timeline: Timeline, catalog: CatalogIndex): void {
  const { broodWar } = timeline.moments[0]!.view.state.ruleset
  if (uiCatalog?.of !== catalog) uiCatalog = { of: catalog, is: projectCatalog(catalog, broodWar) }
  setLiveSession(readOnlySession(catalog, timeline.seat))
}

/** Puts cards on the board that were drawn since it was shown. */
export function showDrawnArt(timeline: Timeline, index: number, catalog: CatalogIndex): void {
  const { view: wire } = timeline.moments[index]!
  const { view } = projectView(wire, catalog, usePlayerNamesStore.getState().names)
  uiCatalog = { of: catalog, is: projectCatalog(catalog, wire.state.ruleset.broodWar) }
  useGameStore.getState().seed(view, uiCatalog.is)
}

/**
 * `play` moves on from the board before, with its animations. `jump` can go anywhere, so whatever
 * the effects and the battle remember of the board before is dropped.
 */
export function showMoment(
  timeline: Timeline,
  index: number,
  catalog: CatalogIndex,
  how: 'play' | 'jump',
): void {
  const { seat, events, moments } = timeline
  const { view: wire, seq, eventCount } = moments[index]!
  const { view, index: lookup } = projectView(wire, catalog, usePlayerNamesStore.getState().names)

  if (how === 'jump') {
    resetBoardFx()
    forgetBattleUnits()
  }
  // A battle stays up for the moment it is decided in, and makes way with the next one.
  const decided = how === 'play' && inBattle(useLiveStore.getState().wireView)
  if (!inBattle(wire) && !decided) useCombatStore.getState().close()

  const eventTail = events.slice(0, eventCount)
  noteBoard({ seat, seq, view, index: lookup, events: () => eventTail })
  // `setState` rather than the store's own actions: those save to the live game's connection.
  useConsoleStore.setState({
    connectGate: null,
    mapLive: true,
    activeSeat: seat,
    seats: [seat],
    view: wire,
    viewSeq: seq,
    lastSeq: seq,
    eventTail,
  })
  useLiveStore.getState().setProjection(wire, lookup)
  useLiveStore.getState().setLegal([], seq, seat)
  useGameStore.getState().seed(view, uiCatalog!.is)
}
