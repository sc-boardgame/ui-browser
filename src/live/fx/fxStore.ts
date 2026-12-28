/** The effects drawn on the map beside the pieces themselves. Changes once per sequence, not per frame. */
import { create } from 'zustand'
import type { Piece, PieceOrderKind } from './boardPieces'
import type { Spot } from './motions'

/** A fixed point, or wherever a token is drawn by then. */
export type Anchor = { x: number; z: number } | { token: string }

interface EffectTime {
  id: number
  start: number
  duration: number
}

export type Effect = EffectTime &
  (
    | { kind: 'ring'; at: Anchor; color: string; size: number }
    | { kind: 'trail'; from: { x: number; z: number }; to: Anchor; color: string }
    /** Stands in for a piece that is gone, until `start`, and then takes it off the map. */
    | { kind: 'loss'; at: Spot; piece: Piece; color: string }
    /** An order token that turns its face up and leaves the board. */
    | { kind: 'order'; at: Spot; piece: Piece; orderKind: PieceOrderKind; special: boolean }
  )

export type NewEffect = Effect extends infer E ? (E extends Effect ? Omit<E, 'id'> : never) : never

/** Whose move is being shown, for the player cards and for the arrow to a spot off the screen. */
export interface ActingCue {
  id: number
  ownerId: string
  color: string
  at: Anchor
  until: number
}

interface FxStore {
  effects: readonly Effect[]
  acting: ActingCue | null
}

export const useFxStore = create<FxStore>(() => ({ effects: [], acting: null }))

let nextId = 1
const newId = (): number => nextId++
let sweep: ReturnType<typeof setTimeout> | undefined

const endOf = (e: EffectTime): number => e.start + e.duration

/** One timer for the next effect to run out; the scene may be paused and cannot do it. */
function scheduleSweep(): void {
  clearTimeout(sweep)
  const { effects } = useFxStore.getState()
  if (effects.length === 0) return
  const next = Math.min(...effects.map(endOf))
  sweep = setTimeout(
    () => {
      const at = performance.now()
      useFxStore.setState((s) => ({ effects: s.effects.filter((e) => endOf(e) > at) }))
      scheduleSweep()
    },
    Math.max(0, next - performance.now()) + 30,
  )
}

export function addEffects(effects: readonly NewEffect[]): void {
  if (effects.length === 0) return
  const added = effects.map((e) => ({ ...e, id: newId() }) as Effect)
  useFxStore.setState((s) => ({ effects: [...s.effects, ...added] }))
  scheduleSweep()
}

/** Starts whatever is still waiting now; what already runs takes its course. */
export function hurryEffects(at: number): void {
  useFxStore.setState((s) => ({
    effects: s.effects.map((e) => (e.start > at ? { ...e, start: at } : e)),
  }))
  scheduleSweep()
}

let actingEnds: ReturnType<typeof setTimeout> | undefined

export function setActing(cue: Omit<ActingCue, 'id'>): void {
  useFxStore.setState({ acting: { ...cue, id: newId() } })
  clearTimeout(actingEnds)
  actingEnds = setTimeout(
    () => useFxStore.setState({ acting: null }),
    Math.max(0, cue.until - performance.now()),
  )
}

/** The arrow to a move off the screen: drawn by the HUD, placed by the map's camera. */
export const moveArrow: { el: HTMLElement | null } = { el: null }

/** The player cards on screen, and how the map's camera finds the ground under a point of it. */
export const playerCards = new Map<string, HTMLElement>()
export const mapGround: { at: ((x: number, y: number) => { x: number; z: number } | null) | null } =
  { at: null }

/** The spot on the ground under a player's card, where what they build sets off. */
export function groundUnderCard(ownerId: string): { x: number; z: number } | null {
  const box = playerCards.get(ownerId)?.getBoundingClientRect()
  if (!box || box.width === 0) return null
  return mapGround.at?.(box.left + box.width * 0.75, box.top + box.height / 2) ?? null
}

export function clearEffects(): void {
  clearTimeout(sweep)
  clearTimeout(actingEnds)
  useFxStore.setState({ effects: [], acting: null })
}
