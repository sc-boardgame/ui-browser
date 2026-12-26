import {
  CARD_L,
  CARD_PITCH,
  CARD_W,
  COMBAT_CAMERA_ELEVATION_DEG,
  COMBAT_UNIT_HEIGHT_ALLOWANCE,
  FRONTLINE_X,
  ROW_PITCH,
  UNIT_SLOT_HALF,
  UNIT_SLOT_HALF_Z,
  sideSign,
  visibleHalfWidth,
} from './combatSceneLayout'
import type { CombatLayoutInput, CombatSide, CombatSlot, CombatSlotTable } from './combatTypes'

/** The free part of the window, in CSS pixels. */
export interface CombatStage {
  x: number
  y: number
  width: number
  height: number
}

/** From this many supporters on they stand in two ranks. */
const TWO_RANKS_FROM = 3
const COLUMN_PITCH = 1.06
const RANK_Z = 0.46
/** The rear rank stands a little further out, so it shows between the units in front of it. */
const REAR_SHIFT = COLUMN_PITCH / 2
const FIRST_CARD_X = 0.62
const CARD_GAP_Z = 0.12
const EDGE = 0.3
const EDGE_Z = 0.08
/** Closer than this the models look coarse. */
export const FOCUS_DISTANCE_MIN = 4.8
export const FOCUS_DISTANCE_MAX = 26

const SIDES: readonly CombatSide[] = ['opponent', 'viewer']
const ELEVATION = (COMBAT_CAMERA_ELEVATION_DEG * Math.PI) / 180

const twoRanks = (count: number): boolean => count >= TWO_RANKS_FROM

/** Where supporter `index` of `count` stands in the skirmish on show. */
export function focusSupportPosition(
  side: CombatSide,
  count: number,
  index: number,
): [number, number, number] {
  const ranks = twoRanks(count) ? 2 : 1
  const column = Math.floor(index / ranks)
  const rear = ranks === 2 && index % 2 === 1
  return [
    sideSign(side) * (FRONTLINE_X + COLUMN_PITCH * (column + 1) + (rear ? REAR_SHIFT : 0)),
    0,
    ranks === 1 ? 0 : rear ? -RANK_Z : RANK_Z,
  ]
}

/**
 * One skirmish, as large as the free part of the window allows. The cards lie in front of the units
 * instead of behind them, so many supporters do not push them off the side.
 */
export function focusSlots(
  layout: CombatLayoutInput,
  row: number,
  cards: boolean,
  windowWidth: number,
  windowHeight: number,
  stage: CombatStage | null,
): CombatSlotTable {
  const height = Math.max(1, windowHeight)
  const free = stage ?? { x: 0, y: 0, width: windowWidth, height }
  const slots: CombatSlot[] = []
  const deep = SIDES.some((side) => twoRanks(layout.supportCounts[side][row] ?? 0))
  const back = -(deep ? RANK_Z : 0) - UNIT_SLOT_HALF_Z
  const unitsFront = (deep ? RANK_Z : 0) + UNIT_SLOT_HALF_Z
  const cardZ = unitsFront + CARD_GAP_Z + CARD_W / 2
  const front = cards ? cardZ + CARD_W / 2 : unitsFront
  const cardHalf: [number, number] = [CARD_L / 2, CARD_W / 2]
  let reach = FRONTLINE_X + UNIT_SLOT_HALF

  for (const side of SIDES) {
    const sign = sideSign(side)
    const at = { row, side }
    slots.push({
      ...at,
      id: `sk${row}-${side}-frontline`,
      kind: 'frontline',
      index: 0,
      position: [sign * FRONTLINE_X, 0, 0],
      half: [UNIT_SLOT_HALF, UNIT_SLOT_HALF_Z],
    })
    const count = layout.supportCounts[side][row] ?? 0
    for (let index = 0; index < count; index++) {
      const position = focusSupportPosition(side, count, index)
      reach = Math.max(reach, Math.abs(position[0]) + UNIT_SLOT_HALF)
      slots.push({
        ...at,
        id: `sk${row}-${side}-support-${index}`,
        kind: 'support',
        index,
        position,
        half: [UNIT_SLOT_HALF, UNIT_SLOT_HALF_Z],
      })
    }
    if (!cards) continue
    for (const [index, kind] of (['standardCard', 'reinforcementCard'] as const).entries()) {
      const x = FIRST_CARD_X + CARD_PITCH * index
      reach = Math.max(reach, x + CARD_L / 2)
      slots.push({
        ...at,
        id: `sk${row}-${side}-${kind}`,
        kind,
        index: 0,
        position: [sign * x, 0, cardZ],
        half: cardHalf,
      })
    }
  }

  const sin = Math.sin(ELEVATION)
  const cos = Math.cos(ELEVATION)
  const tall = COMBAT_UNIT_HEIGHT_ALLOWANCE
  // Puts the front edge of the cards and the heads of the rear rank equally far from the centre.
  const aimZ = (front + back) / 2 - (tall / 2) * (cos / sin)
  // How far away the camera has to be for the lower and the upper edge of that to stay in the field.
  const reachUp = visibleHalfWidth(1, 1) * Math.max(0.05, free.height / height)
  const near = front - aimZ
  const far = back - aimZ
  const distance = Math.min(
    FOCUS_DISTANCE_MAX,
    Math.max(
      FOCUS_DISTANCE_MIN,
      (near * sin + EDGE_Z) / reachUp + near * cos,
      (tall * cos - far * sin + EDGE_Z) / reachUp + far * cos + tall * sin,
      (reach + EDGE) / visibleHalfWidth(free.width / height, 1) + near * cos,
    ),
  )
  return {
    slots,
    rowCount: layout.rowCount,
    rowPitch: ROW_PITCH,
    cardColumn: { viewer: FIRST_CARD_X, opponent: FIRST_CARD_X },
    halfExtentX: reach,
    distance,
    focus: {
      row,
      aimZ,
      shift: [
        free.x + free.width / 2 - windowWidth / 2,
        free.y + free.height / 2 - windowHeight / 2,
      ],
    },
  }
}
