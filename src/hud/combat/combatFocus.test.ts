// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { EMPTY_COMBAT_STATE } from '../../state/combatStore'
import {
  combatField,
  combatGroundAt,
  combatRowsDue,
  combatShowsOneSkirmish,
  focusedCombatRow,
} from './combatFocus'
import { focusSlots } from './combatFocusLayout'
import type { CombatStage } from './combatFocusLayout'
import {
  COMBAT_UNIT_HEIGHT_ALLOWANCE,
  combatCameraPosition,
  combatCameraTarget,
  visibleHalfWidth,
} from './combatSceneLayout'
import type { CombatSkirmish, CombatSlotTable, CombatState } from './combatTypes'

const NO_CARDS = { standard: null, reinforcement: null, standardFromDeck: false, faceUp: false }
const skirmish = (over: Partial<CombatSkirmish> = {}): CombatSkirmish => ({
  attackerUnit: 'a',
  defenderUnit: 'd',
  supportingUnits: [],
  attackerCards: NO_CARDS,
  defenderCards: NO_CARDS,
  ...over,
})
const battle = (over: Partial<CombatState>): CombatState => ({
  ...EMPTY_COMBAT_STATE,
  open: true,
  attacker: 'p1',
  defender: 'p2',
  viewer: 'p1',
  ...over,
})

function resize(width: number, height: number): void {
  Object.assign(window, { innerWidth: width, innerHeight: height })
}
afterEach(() => resize(1024, 768))

/** Where a point of the field ends up in the window, in CSS pixels. */
function onScreen(
  table: CombatSlotTable,
  [x, y, z]: readonly [number, number, number],
  width: number,
  height: number,
): [number, number] {
  const { aimZ, shift } = table.focus!
  const camera = combatCameraPosition(0, table.distance, aimZ)
  const target = combatCameraTarget(0, aimZ)
  const f = [0, target[1] - camera[1], target[2] - camera[2]].map((v) => v / table.distance)
  const d = [x - camera[0], y - camera[1], z - camera[2]]
  const depth = d[1]! * f[1]! + d[2]! * f[2]!
  const up = -d[1]! * f[2]! + d[2]! * f[1]!
  const half = visibleHalfWidth(1, 1) * depth
  return [
    width / 2 + (x / half) * (height / 2) + shift[0],
    height / 2 - (up / half) * (height / 2) + shift[1],
  ]
}

describe('when one skirmish has the field to itself', () => {
  it.each([
    ['a phone, even with a single skirmish', 844, 390, 1, true],
    ['a phone with five', 667, 375, 5, true],
    ['a desktop with four', 1440, 900, 4, false],
    ['a desktop with five, where the units would get tiny', 1920, 1080, 5, true],
    ['a narrow window whose plates do not fit', 900, 700, 4, true],
    ['no battle', 844, 390, 0, false],
  ])('%s', (_name, width, height, rows, expected) => {
    expect(combatShowsOneSkirmish(width, height, rows)).toBe(expected)
  })

  it('never points past the last skirmish', () => {
    resize(844, 390)
    expect(focusedCombatRow(2, 5)).toBe(1)
    expect(focusedCombatRow(0, 0)).toBeNull()
  })
})

const STAGES: [string, number, number, CombatStage][] = [
  ['large phone', 844, 390, { x: 165, y: 56, width: 679, height: 190 }],
  ['small phone', 667, 375, { x: 141, y: 56, width: 526, height: 170 }],
  ['small phone with units waiting', 667, 375, { x: 141, y: 138, width: 526, height: 90 }],
  ['tablet', 1024, 768, { x: 200, y: 56, width: 824, height: 520 }],
  ['desktop', 1440, 900, { x: 208, y: 56, width: 1232, height: 620 }],
]

describe('the skirmish on show', () => {
  it.each(STAGES)('stays inside the free part of the window: %s', (_name, width, height, stage) => {
    for (let mine = 0; mine <= 8; mine++) {
      for (const theirs of [0, 3, 8]) {
        for (const cards of [false, true]) {
          const layout = {
            rowCount: 5,
            supportCounts: { viewer: [0, mine], opponent: [0, theirs] },
          }
          const table = focusSlots(layout, 1, cards, width, height, stage)
          for (const { position, half, kind } of table.slots) {
            const tall =
              kind === 'frontline' || kind === 'support' ? COMBAT_UNIT_HEIGHT_ALLOWANCE : 0
            const corners = [-1, 1].flatMap((sx) => [
              [position[0] + sx * half[0], 0, position[2] + half[1]] as const,
              [position[0] + sx * half[0], tall, position[2] - half[1]] as const,
            ])
            for (const corner of corners) {
              const [px, py] = onScreen(table, corner, width, height)
              expect(px).toBeGreaterThanOrEqual(stage.x)
              expect(px).toBeLessThanOrEqual(stage.x + stage.width)
              expect(py).toBeGreaterThanOrEqual(stage.y - 1)
              expect(py).toBeLessThanOrEqual(stage.y + stage.height + 1)
            }
          }
        }
      }
    }
  })

  it('never puts two units on the same spot, and no unit on a card', () => {
    const layout = { rowCount: 1, supportCounts: { viewer: [8], opponent: [5] } }
    const { slots } = focusSlots(layout, 0, true, 844, 390, null)
    const units = slots.filter((s) => s.kind === 'frontline' || s.kind === 'support')
    const cards = slots.filter((s) => !units.includes(s))
    units.forEach((a, i) => {
      for (const b of units.slice(i + 1)) {
        const apart = Math.hypot(a.position[0] - b.position[0], a.position[2] - b.position[2])
        expect(apart).toBeGreaterThan(1)
      }
      for (const card of cards) {
        expect(card.position[2] - card.half[1]).toBeGreaterThan(a.position[2] + a.half[1])
      }
    })
  })

  it('finds the slot under the pixel it is drawn at', () => {
    const [, width, height, stage] = STAGES[0]!
    const layout = { rowCount: 1, supportCounts: { viewer: [4], opponent: [1] } }
    const table = focusSlots(layout, 0, true, width, height, stage)
    for (const { position } of table.slots) {
      const [px, py] = onScreen(table, position, width, height)
      const ground = combatGroundAt(table, px, py, width, height)
      expect(ground[0]).toBeCloseTo(position[0], 4)
      expect(ground[2]).toBeCloseTo(position[2], 4)
    }
  })

  it('has room for cards only from the card step on', () => {
    resize(844, 390)
    const kinds = (step: CombatState['step']) =>
      combatField(battle({ step, skirmishes: [skirmish(), skirmish()] }), 1, null, 2).slots.map(
        (s) => `${s.row}-${s.kind}`,
      )
    expect(kinds('ASSIGN_SUPPORT')).toEqual(['1-frontline', '1-frontline'])
    expect(kinds('PLACE_COMBAT_CARDS')).toContain('1-standardCard')
  })
})

describe('combatRowsDue', () => {
  const none = { choices: [], cardless: [], drafts: [] }
  const three = [skirmish(), skirmish({ attackerUnit: null }), skirmish({ defenderUnit: null })]

  it('names the pairs that are not complete, counting what is planned', () => {
    const state = battle({ step: 'ESTABLISH_SKIRMISHES', skirmishes: three })
    expect(combatRowsDue(state, none)).toEqual([1, 2])
    const drafts = [
      { attackerUnit: null, defenderUnit: null },
      { attackerUnit: 'x', defenderUnit: null },
    ]
    expect(combatRowsDue(state, { ...none, drafts })).toEqual([2])
  })

  it('names the skirmishes without a card', () => {
    const state = battle({ step: 'PLACE_COMBAT_CARDS', skirmishes: three })
    expect(combatRowsDue(state, { ...none, cardless: [2] })).toEqual([2])
  })

  it('follows the skirmish that was revealed last', () => {
    const state = battle({ step: 'RESOLVE_SKIRMISHES', skirmishes: three, resolvedRows: [0, 2] })
    expect(combatRowsDue(state, none)).toEqual([2])
  })

  it('puts a choice the player owes before everything else', () => {
    const state = battle({ step: 'RESOLVE_SKIRMISHES', skirmishes: three, resolvedRows: [0] })
    expect(combatRowsDue(state, { ...none, choices: [1] })).toEqual([1])
  })
})
