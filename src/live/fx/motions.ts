/**
 * Where every piece on the map is drawn, and the motion it is in. Pieces are laid out at their real
 * place at once, so they can be clicked and dropped on; a motion only offsets how they are drawn.
 *
 * Plain maps, not a store: the scene reads them every frame and nothing re-renders.
 */

export interface Spot {
  x: number
  z: number
  /** How the piece is turned and how large it is drawn, for what stands in for it once it is gone. */
  yaw: number
  scale: number
}

/**
 * - `fly`: an arc from one place to another, for moves.
 * - `deploy`: the same arc from its owner's player card, unseen until it starts.
 * - `slide`: along the board, for pieces that only make room or go back.
 * - `settle`: down from the hand that dropped it.
 * - `drop`: falls onto the board, for new pieces.
 * - `stamp`: pressed onto the board, for markers.
 * - `rise`: grows out of the board, for planets.
 */
export type MotionStyle = 'fly' | 'deploy' | 'slide' | 'settle' | 'drop' | 'stamp' | 'rise'

export interface Motion {
  style: MotionStyle
  /** Where it comes from; null for a piece that was not on the board. */
  from: { x: number; z: number } | null
  start: number
  duration: number
}

/** Offsets from the piece's real place. `x`/`z` are world coordinates, null when unchanged. */
export interface Pose {
  x: number | null
  z: number | null
  y: number
  scale: number
  done: boolean
}

const motions = new Map<string, Motion>()
const spots = new Map<string, Spot>()

export const now = (): number => performance.now()

export function setMotion(tokenId: string, motion: Motion): void {
  motions.set(tokenId, motion)
}

export function motionOf(tokenId: string): Motion | undefined {
  return motions.get(tokenId)
}

export function endMotion(tokenId: string): void {
  motions.delete(tokenId)
}

export function clearMotions(): void {
  motions.clear()
}

/** Lets everything that is still waiting or under way finish within a moment. */
export function hurryMotions(at: number): void {
  for (const [id, m] of motions) {
    if (m.start + m.duration <= at + HURRY_MS) continue
    if (m.start >= at) motions.set(id, { ...m, start: at, duration: HURRY_MS })
    else {
      // Keeps its progress, so that the piece does not jump.
      const done = Math.min(0.99, (at - m.start) / m.duration)
      const duration = HURRY_MS / (1 - done)
      motions.set(id, { ...m, start: at - done * duration, duration })
    }
  }
}
const HURRY_MS = 160

export function recordSpot(tokenId: string, spot: Spot): void {
  spots.set(tokenId, spot)
}

export function forgetSpot(tokenId: string, spot: Spot): void {
  if (spots.get(tokenId) === spot) spots.delete(tokenId)
}

export function spotOf(tokenId: string): Spot | undefined {
  return spots.get(tokenId)
}

/** Every piece's place as it is drawn right now, mid-flight ones included. */
export function drawnSpots(at: number): Map<string, Spot> {
  const drawn = new Map<string, Spot>()
  for (const [id, spot] of spots) {
    const motion = motions.get(id)
    if (!motion) {
      drawn.set(id, spot)
      continue
    }
    const pose = poseAt(motion, spot, at)
    drawn.set(id, { ...spot, x: pose.x ?? spot.x, z: pose.z ?? spot.z })
  }
  return drawn
}

const clamp01 = (t: number): number => Math.min(1, Math.max(0, t))
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t
export const easeInOut = (t: number): number =>
  t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2
export const easeOut = (t: number): number => 1 - (1 - t) ** 3
const easeOutBack = (t: number): number => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2

const DROP_HEIGHT = 2.2
const DROP_BOUNCE = 0.22
const DROP_LANDS_AT = 0.68
/** Large when it leaves the card, so that you see what was built. */
const DEPLOY_SCALE = 2.6
const SETTLE_HEIGHT = 1.2
const STAMP_HEIGHT = 1.4

/** How high an arc over this distance goes. */
export const arcHeight = (distance: number): number => Math.min(3.2, 0.7 + distance * 0.16)

/** Where in a motion the piece touches the board, 0..1. */
export function landsAt(style: MotionStyle): number {
  return style === 'drop' ? DROP_LANDS_AT : 1
}

export function poseAt(motion: Motion, target: { x: number; z: number }, at: number): Pose {
  const t = clamp01((at - motion.start) / motion.duration)
  const waiting = at < motion.start
  const { from, style } = motion
  if (t >= 1) return { x: null, z: null, y: 0, scale: 1, done: true }
  if (from === null) {
    if (waiting) return { x: null, z: null, y: 0, scale: 0, done: false }
    return { x: null, z: null, ...arrival(style, t), done: false }
  }
  const deploy = style === 'deploy'
  if (waiting) {
    const y = style === 'settle' ? SETTLE_HEIGHT : 0
    return { x: from.x, z: from.z, y, scale: deploy ? 0 : 1, done: false }
  }
  const flies = deploy || style === 'fly'
  const eased = flies ? easeInOut(t) : easeOut(t)
  const x = lerp(from.x, target.x, eased)
  const z = lerp(from.z, target.z, eased)
  let y = 0
  if (flies) {
    const height = arcHeight(Math.hypot(target.x - from.x, target.z - from.z))
    y = height * 4 * eased * (1 - eased)
  } else if (style === 'settle') {
    y = SETTLE_HEIGHT * (1 - t * t)
  }
  return { x, z, y, scale: deploy ? lerp(DEPLOY_SCALE, 1, eased) : 1, done: false }
}

function arrival(style: MotionStyle, t: number): { y: number; scale: number } {
  if (style === 'rise') return { y: 0, scale: Math.max(0.001, easeOutBack(t)) }
  if (style === 'stamp') {
    const fall = t * t
    return { y: STAMP_HEIGHT * (1 - fall), scale: lerp(1.7, 1, fall) }
  }
  const scale = clamp01(0.4 + t * 2.4)
  if (t < DROP_LANDS_AT) {
    const fall = t / DROP_LANDS_AT
    return { y: DROP_HEIGHT * (1 - fall * fall), scale }
  }
  const bounce = (t - DROP_LANDS_AT) / (1 - DROP_LANDS_AT)
  return { y: DROP_BOUNCE * 4 * bounce * (1 - bounce), scale }
}
