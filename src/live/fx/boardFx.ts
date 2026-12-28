/**
 * Shows what happened between two boards. Called with every new board just before it goes on
 * screen; the board itself is never held back, so a player can act while a sequence still runs.
 */
import type { LoggedEvent } from 'sc-console/core'
import type { PlayerView } from '../../engine/types'
import { factionColorFromHeroArt } from '../../state/factions'
import { useCombatStore } from '../../state/combatStore'
import { motionOn, useMotionPref } from '../../state/motionPref'
import type { ProjectionIndex } from '../projection/projectView'
import { boardPieces, type Piece } from './boardPieces'
import {
  addEffects,
  clearEffects,
  groundUnderCard,
  hurryEffects,
  setActing,
  type Anchor,
  type NewEffect,
} from './fxStore'
import {
  clearMotions,
  drawnSpots,
  hurryMotions,
  landsAt,
  motionOf,
  now,
  setMotion,
  type MotionStyle,
  type Spot,
} from './motions'
import { isDeployed, planBeats, STAGGER_MS, type Beat } from './planBeats'

const NEUTRAL = '#eef2f6'
const LOSS = '#ff7a66'
const DEPLETED = '#f2b544'
/** How long a piece the player dropped stays there while the server answers. */
const HOLD_MS = 1500
/** A dropped piece explains a new one that shows up this soon after. */
const DROP_MEMORY_MS = 8000
const RING_MS = 620
/** With animations off a change is only marked, long enough to be noticed. */
const STILL_RING_MS = 1400
const TRAIL_LINGER_MS = 420

export interface BoardFrame {
  seat: string | null
  seq: number | undefined
  view: PlayerView
  index: ProjectionIndex
  /** The active seat's event log; read only when something changed. */
  events: () => readonly LoggedEvent[]
}

interface Baseline {
  frame: BoardFrame
  pieces: Map<string, Piece>
}

let shown: Baseline | null = null
/** What arrived while the map was covered or the tab hidden, and where the pieces stood before. */
let missed: { latest: Baseline; spots: Map<string, Spot> } | null = null
let sequenceEnd = 0
let cueTimers: ReturnType<typeof setTimeout>[] = []
/** Tokens waiting where the player dropped them, and until when. */
const held = new Map<string, number>()
let ownDrops: { place: string; x: number; z: number; at: number }[] = []

function mapCovered(): boolean {
  return (
    useCombatStore.getState().open ||
    (typeof document !== 'undefined' && document.visibilityState === 'hidden')
  )
}

export function noteBoard(frame: BoardFrame): void {
  const next: Baseline = { frame, pieces: boardPieces(frame.view, frame.index) }
  if (shown === null || shown.frame.seat !== frame.seat) {
    resetBoardFx()
    shown = next
    return
  }
  if (mapCovered()) {
    missed = { latest: next, spots: missed?.spots ?? drawnSpots(now()) }
    return
  }
  showMissed()
  play(shown, next, drawnSpots(now()))
  shown = next
}

/** Plays what the player could not see, once the map is back in view. */
function showMissed(): void {
  if (missed === null || shown === null || mapCovered()) return
  const { latest, spots } = missed
  missed = null
  play(shown, latest, spots)
  shown = latest
}

export function resetBoardFx(): void {
  shown = null
  missed = null
  sequenceEnd = 0
  ownDrops = []
  held.clear()
  clearCues()
  clearMotions()
  clearEffects()
}

function clearCues(): void {
  for (const timer of cueTimers) clearTimeout(timer)
  cueTimers = []
}

/** The player is about to act: whatever is still running finishes within a moment. */
export function hurryBoardFx(): void {
  const at = now()
  if (at >= sequenceEnd) return
  clearCues()
  hurryMotions(at)
  hurryEffects(at)
  sequenceEnd = at
}

/** The player let go of a piece that is already on the board: it waits there for the answer. */
export function holdDroppedPiece(tokenId: string, at: { x: number; z: number }): void {
  if (shown === null || !motionOn()) return
  const until = now() + HOLD_MS
  held.set(tokenId, until)
  setMotion(tokenId, { style: 'slide', from: at, start: until, duration: 260 })
}

/** Nothing is waited for: the piece slides from where it was dropped to its place at once. */
export function settleDroppedPiece(tokenId: string): void {
  if (!held.delete(tokenId)) return
  const motion = motionOf(tokenId)
  if (motion) setMotion(tokenId, { ...motion, start: now() })
}

function wasHeld(tokenId: string | null): boolean {
  const until = tokenId === null ? undefined : held.get(tokenId)
  if (until === undefined) return false
  held.delete(tokenId!)
  return now() <= until
}

/** The player put a new piece on `place`, so it comes from their hand and not out of the air. */
export function noteOwnDrop(place: string, at: { x: number; z: number }): void {
  ownDrops.push({ place, x: at.x, z: at.z, at: now() })
}

function takeOwnDrop(place: string): { x: number; z: number } | null {
  const at = now()
  ownDrops = ownDrops.filter((d) => at - d.at < DROP_MEMORY_MS)
  const i = ownDrops.findIndex((d) => d.place === place)
  return i < 0 ? null : ownDrops.splice(i, 1)[0]!
}

function eventsBetween(before: BoardFrame, after: BoardFrame): LoggedEvent[] {
  const { seq: from } = before
  const { seq: to } = after
  if (from === undefined || to === undefined) return []
  return after.events().filter((e) => e.seq > from && e.seq <= to)
}

function play(before: Baseline, after: Baseline, spots: ReadonlyMap<string, Spot>): void {
  const beats = planBeats(before.pieces, after.pieces, eventsBetween(before.frame, after.frame))
  if (beats.length === 0) return
  const me = after.frame.view.localPlayerId as string
  const first = beats.find((b) => b.type !== 'shift')
  // The player's own move never queues behind the others'.
  if (first?.ownerId === me) hurryBoardFx()
  const at = now()
  const start = Math.max(at, Math.min(sequenceEnd, at + 1200))
  const still = !motionOn()
  const effects: NewEffect[] = []
  for (const beat of beats) {
    if (still) {
      if (beat.type !== 'shift') effects.push(...stillEffects(beat, at, spots))
    } else {
      effects.push(...playBeat(beat, start + beat.at, spots, beat.ownerId === me))
    }
    if (beat.type !== 'shift' && beat.ownerId !== null && beat.ownerId !== me)
      cue(beat, still ? 0 : start - at + beat.at, spots)
    sequenceEnd = Math.max(sequenceEnd, still ? at : start + beat.at + beat.duration)
  }
  addEffects(effects)
}

const colorOf = (piece: Piece): string =>
  piece.ownerId === null ? NEUTRAL : factionColorFromHeroArt(piece.heroArt)

function anchorOf(beat: Beat, spots: ReadonlyMap<string, Spot>): Anchor | null {
  const { piece, fromToken } = beat.pieces[0]!
  if (beat.type !== 'leave') return { token: piece.tokenId }
  return (fromToken !== null && spots.get(fromToken)) || null
}

function stillEffects(beat: Beat, at: number, spots: ReadonlyMap<string, Spot>): NewEffect[] {
  const anchor = anchorOf(beat, spots)
  if (!anchor) return []
  const color = beat.type === 'leave' ? LOSS : colorOf(beat.pieces[0]!.piece)
  return [{ kind: 'ring', at: anchor, color, size: 1, start: at, duration: STILL_RING_MS }]
}

const ARRIVAL_STYLE: Partial<Record<Piece['kind'], MotionStyle>> = {
  planet: 'rise',
  depletion: 'stamp',
}

function playBeat(
  beat: Beat,
  start: number,
  spots: ReadonlyMap<string, Spot>,
  own: boolean,
): NewEffect[] {
  const effects: NewEffect[] = []
  const { duration } = beat
  beat.pieces.forEach(({ piece, fromToken }, i) => {
    const from = fromToken === null ? undefined : spots.get(fromToken)
    const at = start + (beat.type === 'shift' ? 0 : i * STAGGER_MS)
    const color = colorOf(piece)
    const landing = (style: MotionStyle, takes: number, size = 1): NewEffect => ({
      kind: 'ring',
      at: { token: piece.tokenId },
      color: piece.kind === 'depletion' ? DEPLETED : color,
      size,
      start: at + takes * landsAt(style),
      duration: RING_MS,
    })

    // One trail for the whole group.
    const trailFrom = ({ x, z }: { x: number; z: number }): void => {
      if (i > 0) return
      effects.push({
        kind: 'trail',
        from: { x, z },
        to: { token: piece.tokenId },
        color,
        start: at,
        duration: duration + TRAIL_LINGER_MS,
      })
    }

    if (beat.type === 'leave') {
      if (!from) return
      if (piece.kind === 'order') {
        const orderKind = beat.orderKind ?? 'unknown'
        const special = beat.orderSpecial === true
        effects.push({ kind: 'order', at: from, piece, orderKind, special, start: at, duration })
      } else if (isDeployed(piece.kind)) {
        effects.push({ kind: 'loss', at: from, piece, color, start: at, duration })
      } else {
        effects.push({
          kind: 'ring',
          at: from,
          color: LOSS,
          size: 1.3,
          start: at,
          duration: RING_MS,
        })
      }
      return
    }
    if (beat.type === 'shift') {
      if (from) setMotion(piece.tokenId, { style: 'slide', from, start: at, duration })
      return
    }
    if (beat.type === 'move' && from) {
      if (own && wasHeld(fromToken)) {
        setMotion(piece.tokenId, { style: 'settle', from, start: at, duration: 220 })
        effects.push(landing('settle', 220))
        return
      }
      setMotion(piece.tokenId, { style: 'fly', from, start: at, duration })
      effects.push(landing('fly', duration))
      trailFrom(from)
      return
    }
    const drop = own ? takeOwnDrop(piece.place) : null
    if (drop) {
      setMotion(piece.tokenId, { style: 'settle', from: drop, start: at, duration: 220 })
      effects.push(landing('settle', 220))
      return
    }
    const card = isDeployed(piece.kind) && piece.ownerId ? groundUnderCard(piece.ownerId) : null
    if (card) {
      setMotion(piece.tokenId, { style: 'deploy', from: card, start: at, duration })
      effects.push(landing('deploy', duration, 1.4))
      trailFrom(card)
      return
    }
    const style = ARRIVAL_STYLE[piece.kind] ?? 'drop'
    setMotion(piece.tokenId, { style, from: null, start: at, duration })
    if (piece.kind !== 'planet') effects.push(landing(style, duration))
  })
  return effects
}

function cue(beat: Beat, delay: number, spots: ReadonlyMap<string, Spot>): void {
  const at = anchorOf(beat, spots)
  if (!at || beat.ownerId === null) return
  const show = (): void =>
    setActing({
      ownerId: beat.ownerId!,
      color: colorOf(beat.pieces[0]!.piece),
      at,
      until: now() + beat.duration + 500,
    })
  if (delay <= 0) show()
  else cueTimers.push(setTimeout(show, delay))
}

if (typeof document !== 'undefined') document.addEventListener('visibilitychange', showMissed)
useCombatStore.subscribe((s, prev) => {
  if (prev.open && !s.open) showMissed()
})
useMotionPref.subscribe((s) => {
  if (!s.on) {
    clearCues()
    clearMotions()
    clearEffects()
  }
})
