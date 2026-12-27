// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { useMotionPref } from '../../state/motionPref'
import {
  clashStart,
  FALL_MS,
  fallAt,
  firstShown,
  IMPACT_MS,
  noteReveals,
  openTable,
  strikeAt,
} from './combatClash'

const reveals = (...rows: [row: number, seq: number][]) =>
  new Map(rows.map(([row, seq]) => [row, { row, seq }]))

beforeEach(() => {
  useMotionPref.setState({ on: true })
  noteReveals(reveals(), true)
})

describe('noteReveals', () => {
  it('lets what was resolved before the battle came on screen lie', () => {
    noteReveals(reveals([0, 5]), true)
    expect(clashStart(0)).toBe(-Infinity)
  })

  it('starts a new reveal and leaves the earlier one alone', () => {
    noteReveals(reveals([0, 5]), false)
    const first = clashStart(0)
    expect(first).toBeGreaterThan(-Infinity)
    noteReveals(reveals([0, 5], [1, 8]), false)
    expect(clashStart(0)).toBe(first)
  })

  it('plays skirmishes revealed together one after the other', () => {
    noteReveals(reveals([1, 6], [0, 5]), false)
    expect(clashStart(1) - clashStart(0)).toBeGreaterThan(400)
  })

  it('shows the result at once with animations off', () => {
    useMotionPref.setState({ on: false })
    noteReveals(reveals([0, 5]), false)
    expect(clashStart(0)).toBe(-Infinity)
  })
})

it('strikes at the impact and returns to its place', () => {
  expect(strikeAt(0, 0)).toBe(0)
  expect(strikeAt(0, IMPACT_MS)).toBe(1)
  expect(strikeAt(0, IMPACT_MS + 1000)).toBe(0)
  expect(strikeAt(-Infinity, 0)).toBe(0)
})

it('falls from standing to lying', () => {
  expect(fallAt(100, 100)).toBe(0)
  expect(fallAt(100, 100 + FALL_MS)).toBeCloseTo(1, 5)
  expect(fallAt(-Infinity, 0)).toBeCloseTo(1, 5)
})

it('drops a piece in once per battle', () => {
  openTable()
  expect(firstShown('a')).toBe(true)
  expect(firstShown('a')).toBe(false)
  openTable()
  expect(firstShown('a')).toBe(true)
})
