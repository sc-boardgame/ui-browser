import type { LoggedEvent } from 'sc-console/core'
import { describe, expect, it } from 'vitest'
import { currentBattleCardPlacements } from './combatCardPlacementLog'
import { eventLogText } from './hud/eventLogText'
import { liveOrderRevealSignals } from './projection/orderRevealSignal'
import { withoutUndoneMoves } from './undoneMoves'

const log = (...events: (string | object)[]): LoggedEvent[] =>
  events.map((e, i) => ({
    seq: i + 1,
    receivedAt: 0,
    event: (typeof e === 'string' ? { '@kind': e } : e) as LoggedEvent['event'],
  }))
const kinds = (events: readonly LoggedEvent[]) => events.map((e) => e.event['@kind'])

describe('undone moves in the event log', () => {
  it('drops the last moves, one for each undo', () => {
    const events = log(
      'OrderPlaced',
      'UndoPointSet',
      'OrderRevealed',
      'UndoPointSet',
      'UnitBuilt',
      'WorkersBuilt',
      'MoveUndone',
      'UndoPointSet',
      'BaseBuilt',
      'MoveUndone',
      'MoveUndone',
      'UndoPointSet',
      'UnitMoved',
    )
    expect(kinds(withoutUndoneMoves(events))).toEqual(['OrderPlaced', 'UndoPointSet', 'UnitMoved'])
  })

  it('leaves alone what was final, also if the log begins in the middle of a move', () => {
    expect(
      kinds(
        withoutUndoneMoves(
          log('UnitBuilt', 'MoveUndone', 'UndoPointSet', 'UnitMoved', 'UndoPointsCleared', 'A'),
        ),
      ),
    ).toEqual(['UnitBuilt', 'UndoPointSet', 'UnitMoved', 'UndoPointsCleared', 'A'])
  })

  it('forgets a revealed order that was taken back', () => {
    const reveal = { '@kind': 'OrderRevealed', owner: 'p1', planet: 'torus', type: 'BUILD' }
    expect(liveOrderRevealSignals(log('UndoPointSet', reveal)).size).toBe(1)
    expect(liveOrderRevealSignals(log('UndoPointSet', reveal, 'MoveUndone')).size).toBe(0)
  })

  it('forgets a combat card that was taken back', () => {
    const placed = { '@kind': 'StandardCardPlaced', skirmishIndex: 0, side: 'ATTACKER' }
    const battle = log('OrderTokenPlacedInBattle', 'UndoPointSet', placed)
    expect(currentBattleCardPlacements(battle).size).toBe(1)
    expect(
      currentBattleCardPlacements(
        log('OrderTokenPlacedInBattle', 'UndoPointSet', placed, 'MoveUndone'),
      ).size,
    ).toBe(0)
  })

  it('tells of the undo, not of the bookkeeping around it', () => {
    const say = (event: object) => eventLogText(event as never, { viewer: 'p1' })?.text ?? null
    expect(say({ '@kind': 'MoveUndone', player: 'p2' })).toBe('p2 undid the last move')
    expect(say({ '@kind': 'MoveUndone', player: 'p1' })).toBe('You undid the last move')
    expect(say({ '@kind': 'UndoPointSet', player: 'p2' })).toBeNull()
    expect(say({ '@kind': 'UndoPointsCleared' })).toBeNull()
  })
})
