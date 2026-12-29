import type { LoggedEvent } from 'sc-console/core'
import { describe, expect, it } from 'vitest'
import type { Piece } from './boardPieces'
import { MAX_SEQUENCE_MS, planBeats } from './planBeats'

function unit(owner: string, index: number, place: string, tokenId = `${owner}#${index}`): Piece {
  const wireId = `${owner}|marine|${index}`
  return {
    key: `unit:${wireId}`,
    kind: 'unit',
    tokenId,
    place,
    planetId: place.split('#')[0]!,
    ownerId: owner,
    wireId,
  }
}

function order(planetId: string, owner: string): Piece {
  const id = `order-${planetId}-0`
  return {
    key: id,
    kind: 'order',
    tokenId: id,
    place: planetId,
    planetId,
    ownerId: owner,
    wireId: null,
    orderKind: 'unknown',
  }
}

const board = (...pieces: Piece[]) => new Map(pieces.map((p) => [p.key, p]))
const wire = (owner: string, index: number) => ({ owner, type: 'marine', index })
const log = (...events: Record<string, unknown>[]) =>
  events.map((event, i) => ({ seq: i + 1, seat: 'player1', event })) as unknown as LoggedEvent[]

describe('planBeats', () => {
  it('says nothing about a board that stayed the same', () => {
    const same = board(unit('player2', 0, 'char#0'))
    expect(planBeats(same, same, [])).toEqual([])
  })

  it('tells new, moved and lost pieces apart', () => {
    const before = board(unit('player2', 0, 'char#0'), unit('player2', 1, 'char#0'))
    const after = board(unit('player2', 0, 'aiur#1'), unit('player3', 5, 'aiur#0'))
    const beats = planBeats(before, after, [])
    expect(beats.map((b) => [b.type, b.ownerId]).sort()).toEqual([
      ['arrive', 'player3'],
      ['leave', 'player2'],
      ['move', 'player2'],
    ])
    expect(beats.find((b) => b.type === 'move')!.pieces[0]!.fromToken).toBe('player2#0')
  })

  it('follows the order of the event log, not of the board', () => {
    const after = board(unit('player2', 0, 'char#0'), unit('player3', 0, 'aiur#0'))
    const events = log(
      { '@kind': 'UnitBuilt', unit: wire('player3', 0) },
      { '@kind': 'UnitBuilt', unit: wire('player2', 0) },
    )
    const beats = planBeats(board(), after, events)
    expect(beats.map((b) => b.ownerId)).toEqual(['player3', 'player2'])
    expect(beats[1]!.at).toBeGreaterThan(beats[0]!.at)
  })

  it('moves a stack that travels together in one beat', () => {
    const before = board(...[0, 1, 2].map((i) => unit('player2', i, 'char#0')))
    const after = board(...[0, 1, 2].map((i) => unit('player2', i, 'aiur#0')))
    const beats = planBeats(before, after, [])
    expect(beats).toHaveLength(1)
    expect(beats[0]!.pieces).toHaveLength(3)
  })

  it('turns a spent order token to the face the log revealed', () => {
    const events = log({
      '@kind': 'OrderRevealed',
      planet: 'abaddon',
      player: 'player2',
      type: 'MOBILIZE',
    })
    const [beat] = planBeats(board(order('abaddon', 'player2')), board(), events)
    expect(beat).toMatchObject({ type: 'leave', kind: 'order', orderKind: 'mobilize' })
  })

  it('turns a spent Star order to its star', () => {
    const events = log({
      '@kind': 'OrderRevealed',
      planet: 'abaddon',
      player: 'player2',
      type: 'STAR',
    })
    const [beat] = planBeats(board(order('abaddon', 'player2')), board(), events)
    expect(beat).toMatchObject({ kind: 'order', orderKind: 'star' })
  })

  it('remembers that a spent order token was a special one', () => {
    const revealed = {
      '@kind': 'OrderRevealed',
      planet: 'abaddon',
      player: 'player2',
      type: 'BUILD',
    }
    const spent = (special: boolean) =>
      planBeats(board(order('abaddon', 'player2')), board(), log({ ...revealed, special }))[0]!
        .orderSpecial
    expect(spent(true)).toBe(true)
    expect(spent(false)).toBe(false)
  })

  it('lets the others in an area make room when a piece arrives there', () => {
    const before = board(unit('player2', 0, 'char#0', 'a'), unit('player2', 9, 'aiur#0', 'x'))
    const after = board(
      unit('player2', 0, 'char#0', 'b'),
      unit('player2', 1, 'char#0', 'c'),
      unit('player2', 9, 'aiur#0', 'x'),
    )
    const shifts = planBeats(before, after, []).filter((b) => b.type === 'shift')
    expect(shifts).toHaveLength(1)
    expect(shifts[0]!.pieces).toEqual([
      { piece: after.get('unit:player2|marine|0'), fromToken: 'a' },
    ])
  })

  it('closes up after a loss only once the fallen unit is gone', () => {
    const before = board(unit('player2', 0, 'char#0', 'a'), unit('player2', 1, 'char#0', 'b'))
    const after = board(unit('player2', 1, 'char#0', 'a'))
    const [loss, shift] = planBeats(before, after, [])
    expect([loss!.type, shift!.type]).toEqual(['leave', 'shift'])
    expect(shift!.at).toBe(loss!.at + loss!.duration)
  })

  it('makes room for an arriving unit at once, even where another one falls', () => {
    const before = board(unit('player2', 0, 'char#0', 'a'), unit('player2', 1, 'char#0', 'b'))
    const after = board(unit('player2', 1, 'char#0', 'a'), unit('player3', 0, 'char#0', 'c'))
    const beats = planBeats(before, after, [])
    const at = (type: string) => beats.find((b) => b.type === type)!.at
    expect(at('shift')).toBe(at('arrive'))
  })

  it('keeps a whole round played at once within the time limit', () => {
    const after = board(...Array.from({ length: 40 }, (_, i) => unit(`p${i % 3}`, i, `char#${i}`)))
    const beats = planBeats(board(), after, [])
    expect(beats).toHaveLength(40)
    const last = beats.at(-1)!
    expect(last.at).toBeLessThan(MAX_SEQUENCE_MS)
    expect(last.duration).toBeGreaterThanOrEqual(260)
  })
})
