// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { playerId, type PlayerView, type UnitGroup } from '../../engine/types'
import { useCombatStore } from '../../state/combatStore'
import { useMotionPref } from '../../state/motionPref'
import type { ProjectionIndex } from '../projection/projectView'
import { holdDroppedPiece, hurryBoardFx, noteBoard, noteOwnDrop, resetBoardFx } from './boardFx'
import { mapGround, playerCards, useFxStore } from './fxStore'
import { forgetSpot, motionOf, recordSpot, spotOf } from './motions'

const HERO_ART = '/assets/heroes/jimraynor.png'
let seq = 0

/** A board with these marines: `[owner, wire index, area]`. */
function board(...marines: [string, number, number][]) {
  const unitsByGroup = new Map<string, unknown[]>()
  const unitGroups = marines.map(([owner, index, area]) => {
    const id = `char-a${area}-${owner}`
    unitsByGroup.set(id, [...(unitsByGroup.get(id) ?? []), { owner, type: 'marine', index }])
    return { id, ownerId: owner, unitDefId: 'marine', areaIndex: area } as unknown as UnitGroup
  })
  const view = {
    localPlayerId: 'player1',
    players: ['player1', 'player2'].map((id) => ({ id, heroArt: HERO_ART })),
    planets: [{ id: 'char', unitGroups, bases: [], orderSlots: [], areas: [] }],
    routeMarkers: [],
  } as unknown as PlayerView
  const index = {
    unitsByGroup,
    baseIdByUiBase: new Map(),
    transportIdByUiMarker: new Map(),
  } as unknown as ProjectionIndex
  return { seat: 'player1', seq: ++seq, view, index, events: () => [] }
}

const token = (owner: string, area: number) => `char-a${area}-${owner}#0`
const kinds = () => useFxStore.getState().effects.map((e) => e.kind)

function drawAt(id: string, x: number): void {
  recordSpot(id, { x, z: 0, yaw: 0, scale: 1 })
}

beforeEach(() => {
  vi.useFakeTimers()
  useMotionPref.setState({ on: true })
  useCombatStore.setState({ open: false })
  resetBoardFx()
})

afterEach(() => {
  resetBoardFx()
  playerCards.clear()
  mapGround.at = null
  for (const id of [token('player1', 0), token('player2', 0), 'base-char-a0']) {
    const spot = spotOf(id)
    if (spot) forgetSpot(id, spot)
  }
  vi.useRealTimers()
})

describe('noteBoard', () => {
  it('shows the first board of a game as it is', () => {
    noteBoard(board(['player2', 0, 0]))
    expect(motionOf(token('player2', 0))).toBeUndefined()
    expect(kinds()).toEqual([])
  })

  it("drops in another player's new unit and says whose move it is", () => {
    noteBoard(board())
    noteBoard(board(['player2', 0, 0]))
    expect(motionOf(token('player2', 0))?.style).toBe('drop')
    expect(kinds()).toEqual(['ring'])
    expect(useFxStore.getState().acting?.ownerId).toBe('player2')
  })

  it("flies a new unit in from its owner's card, when the card is on screen", () => {
    const card = document.createElement('div')
    card.getBoundingClientRect = () => new DOMRect(0, 100, 200, 80)
    playerCards.set('player2', card)
    mapGround.at = (x, y) => ({ x, z: y })
    noteBoard(board())
    noteBoard(board(['player2', 0, 0]))
    expect(motionOf(token('player2', 0))).toMatchObject({
      style: 'deploy',
      from: { x: 150, z: 140 },
    })
    expect(kinds()).toEqual(['ring', 'trail'])
  })

  it('flies a unit that moved, with one trail', () => {
    noteBoard(board(['player2', 0, 0]))
    drawAt(token('player2', 0), 3)
    noteBoard(board(['player2', 0, 1]))
    expect(motionOf(token('player2', 1))).toMatchObject({ style: 'fly', from: { x: 3 } })
    expect(kinds()).toEqual(['ring', 'trail'])
  })

  it('lets a unit that is gone fall and sink, with nothing else around it', () => {
    noteBoard(board(['player2', 0, 0]))
    drawAt(token('player2', 0), 3)
    noteBoard(board())
    expect(kinds()).toEqual(['loss'])
  })

  it('settles a unit the player dropped, and never points at their own move', () => {
    noteBoard(board())
    noteOwnDrop('char#0', { x: 7, z: 1 })
    noteBoard(board(['player1', 0, 0]))
    expect(motionOf(token('player1', 0))).toMatchObject({ style: 'settle', from: { x: 7, z: 1 } })
    expect(useFxStore.getState().acting).toBeNull()
  })

  it('keeps a dropped piece where it was let go until the answer comes', () => {
    noteBoard(board(['player1', 0, 0]))
    drawAt(token('player1', 0), 3)
    holdDroppedPiece(token('player1', 0), { x: 9, z: 9 })
    noteBoard(board(['player1', 0, 1]))
    expect(motionOf(token('player1', 1))).toMatchObject({ style: 'settle', from: { x: 9, z: 9 } })
  })

  it('flies a base that lifts off instead of destroying it', () => {
    const withBase = (area: number) => {
      const b = board()
      const id = `base-char-a${area}`
      b.view.planets[0]!.bases = [{ id, ownerId: playerId('player2'), areaIndex: area }]
      ;(b.index.baseIdByUiBase as Map<string, unknown>).set(id, { owner: 'player2', index: 0 })
      return b
    }
    noteBoard(withBase(0))
    drawAt('base-char-a0', 3)
    noteBoard(withBase(1))
    expect(motionOf('base-char-a1')?.style).toBe('fly')
    expect(kinds()).toEqual(['ring', 'trail'])
  })

  it('starts over when another seat is shown', () => {
    noteBoard(board())
    noteBoard({ ...board(['player2', 0, 0]), seat: 'player2' })
    expect(motionOf(token('player2', 0))).toBeUndefined()
  })

  it('plays what happened during a battle once the map is back, as one step', () => {
    noteBoard(board())
    useCombatStore.setState({ open: true })
    noteBoard(board(['player2', 0, 0]))
    noteBoard(board(['player2', 0, 1]))
    expect(kinds()).toEqual([])
    useCombatStore.setState({ open: false })
    expect(motionOf(token('player2', 1))?.style).toBe('drop')
    expect(kinds()).toEqual(['ring'])
  })

  it('only marks the spot with animations off', () => {
    useMotionPref.setState({ on: false })
    noteBoard(board())
    noteBoard(board(['player2', 0, 0]))
    expect(motionOf(token('player2', 0))).toBeUndefined()
    expect(kinds()).toEqual(['ring'])
  })

  it('finishes at once when the player picks a piece up', () => {
    noteBoard(board())
    noteBoard(board(['player2', 0, 0]))
    noteBoard(board(['player2', 0, 0], ['player2', 1, 2]))
    hurryBoardFx()
    const late = motionOf(token('player2', 2))!
    expect(late.start + late.duration - performance.now()).toBeLessThanOrEqual(160)
  })
})
