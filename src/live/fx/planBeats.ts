/**
 * Turns the difference between two boards into a short sequence. The board decides what changed; the
 * event log only says in which order and which order token was revealed.
 */
import type { LoggedEvent } from 'sc-console/core'
import { engineToUiPlanetId } from '../projection/planetIdMap'
import { wireIdKey, type Piece, type PieceKind, type PieceOrderKind } from './boardPieces'

export type BeatType = 'arrive' | 'move' | 'leave' | 'shift'

export interface BeatPiece {
  /** The piece as it is now; as it was, for one that left. */
  piece: Piece
  /** The token it was drawn under before, for a move. */
  fromToken: string | null
}

/** Pieces that do the same thing at the same time: a stack of units landing together. */
export interface Beat {
  type: BeatType
  kind: PieceKind
  ownerId: string | null
  pieces: BeatPiece[]
  /** Milliseconds after the sequence starts, and how long the motion takes. */
  at: number
  duration: number
  /** The face an order token turns up before it leaves. */
  orderKind?: PieceOrderKind
  orderSpecial?: boolean
}

interface Timing {
  duration: number
  /** Until the next beat may start. */
  gap: number
}

const TIMING: Record<'arrive' | 'move' | 'leave', Timing> = {
  arrive: { duration: 520, gap: 360 },
  move: { duration: 760, gap: 520 },
  leave: { duration: 560, gap: 380 },
}
/** From the player's card onto the map: further than most moves, and easier to miss. */
const DEPLOY: Timing = { duration: 950, gap: 520 }
/** Long enough to fall over, lie there and sink. */
const LOSS: Timing = { duration: 1700, gap: 420 }
const FIGURE_TIMING: Partial<typeof TIMING> = { arrive: DEPLOY, leave: LOSS }
const ORDER_LEAVE: Timing = { duration: 1300, gap: 640 }
const SHIFT_MS = 260
/** Between the pieces of one beat. */
export const STAGGER_MS = 70
/** A whole round played by an AI at once must not take longer than this. */
export const MAX_SEQUENCE_MS = 4200
const MIN_DURATION_MS = 260

const ORDER_KIND: Record<string, PieceOrderKind> = {
  BUILD: 'build',
  MOBILIZE: 'mobilize',
  RESEARCH: 'research',
  STAR: 'star',
}

/** Later than every event, so that a change no event explains comes last. */
const UNRANKED = Number.MAX_SAFE_INTEGER

interface RankedEvents {
  /** Where the log first names this wire id in an event of this sort. */
  idRank: (wireId: string, sort: RegExp) => number
  planetRank: (planetId: string, kinds: ReadonlySet<string>, owner: string | null) => number
  revealed: Map<string, { rank: number; kind: PieceOrderKind; special: boolean; owner: string }>
}

function collectIds(value: unknown, out: Set<string>): void {
  if (value === null || typeof value !== 'object') return
  if (Array.isArray(value)) {
    for (const v of value) collectIds(v, out)
    return
  }
  const id = value as Record<string, unknown>
  if (typeof id.owner === 'string' && typeof id.index === 'number') out.add(wireIdKey(id))
  for (const v of Object.values(id)) collectIds(v, out)
}

function rankEvents(events: readonly LoggedEvent[]): RankedEvents {
  const named = events.map(({ event }) => {
    const ids = new Set<string>()
    collectIds(event, ids)
    const planet =
      typeof event.planet === 'string' ? (engineToUiPlanetId(event.planet) ?? null) : null
    const owner = event.owner ?? event.player
    return { tag: event['@kind'], ids, planet, owner, event }
  })
  const revealed: RankedEvents['revealed'] = new Map()
  named.forEach(({ tag, planet, event, owner }, rank) => {
    const kind = ORDER_KIND[String(event.type)]
    if (tag === 'OrderRevealed' && planet && kind && typeof owner === 'string')
      revealed.set(planet, { rank, kind, special: event.special === true, owner })
  })
  const rankOf = (i: number): number => (i < 0 ? UNRANKED : i)
  return {
    idRank: (wireId, sort) => rankOf(named.findIndex((e) => sort.test(e.tag) && e.ids.has(wireId))),
    planetRank: (planetId, kinds, owner) =>
      rankOf(
        named.findIndex(
          (e) => kinds.has(e.tag) && e.planet === planetId && (owner === null || e.owner === owner),
        ),
      ),
    revealed,
  }
}

const PLACES_ORDER = new Set(['OrderPlaced', 'PreemptiveActionUsed', 'UnexpectedActionUsed'])
const RETURNS_ORDER = new Set(['OrderReturned'])
const PLACES_PLANET = new Set(['PlanetPlaced'])
/** Which events may explain a piece; a base and a transport can share the same bare id. */
const EVENT_SORT: Partial<Record<PieceKind, RegExp>> = {
  unit: /./,
  base: /Base/,
  transport: /Transport|StartingForces|BasePlaced/,
}

function rankOf(type: BeatType, piece: Piece, log: RankedEvents): number {
  const planet = piece.planetId
  if (piece.kind === 'planet' && planet) return log.planetRank(planet, PLACES_PLANET, null)
  if (piece.kind === 'order' && planet) {
    if (type === 'arrive') return log.planetRank(planet, PLACES_ORDER, piece.ownerId)
    const reveal = log.revealed.get(planet)
    return reveal?.owner === piece.ownerId
      ? reveal.rank
      : log.planetRank(planet, RETURNS_ORDER, piece.ownerId)
  }
  const sort = EVENT_SORT[piece.kind]
  return sort && piece.wireId ? log.idRank(piece.wireId, sort) : UNRANKED
}

/** What a player brings onto the board from their own supply. */
export const isDeployed = (kind: PieceKind): boolean =>
  kind === 'unit' || kind === 'base' || kind === 'transport'

interface Change extends BeatPiece {
  type: BeatType
  rank: number
  /** Changes with the same key and nothing in between become one beat. */
  group: string
}

export function planBeats(
  before: ReadonlyMap<string, Piece>,
  after: ReadonlyMap<string, Piece>,
  events: readonly LoggedEvent[],
): Beat[] {
  const log = rankEvents(events)
  const changes: Change[] = []
  const shifted = new Map<string, BeatPiece[]>()
  const add = (type: BeatType, piece: Piece, fromToken: string | null, fromPlace: string) =>
    changes.push({
      type,
      piece,
      fromToken,
      rank: rankOf(type, piece, log),
      group: [type, piece.kind, piece.ownerId, fromPlace, piece.place].join(' '),
    })

  for (const [key, piece] of after) {
    const old = before.get(key)
    if (!old) add('arrive', piece, null, '')
    else if (old.place !== piece.place) add('move', piece, old.tokenId, old.place)
    else if (piece.kind === 'unit' || piece.kind === 'transport') {
      const list = shifted.get(piece.place) ?? []
      list.push({ piece, fromToken: old.tokenId })
      shifted.set(piece.place, list)
    }
  }
  for (const [key, piece] of before) {
    // A marker taken off again says nothing worth a sequence, and planets never leave.
    if (after.has(key) || piece.kind === 'depletion' || piece.kind === 'planet') continue
    add('leave', piece, piece.tokenId, piece.place)
  }

  changes.sort((a, b) => a.rank - b.rank)
  const beats: Beat[] = []
  let at = 0
  let group: string | null = null
  for (const change of changes) {
    const entry = { piece: change.piece, fromToken: change.fromToken }
    if (group === change.group) {
      beats.at(-1)!.pieces.push(entry)
      continue
    }
    group = change.group
    const { kind, ownerId, planetId } = change.piece
    const leavingOrder = kind === 'order' && change.type === 'leave'
    const type = change.type as keyof typeof TIMING
    const usual = (isDeployed(kind) && FIGURE_TIMING[type]) || TIMING[type]
    const timing = leavingOrder ? ORDER_LEAVE : usual
    const reveal = leavingOrder && planetId ? log.revealed.get(planetId) : undefined
    beats.push({
      type: change.type,
      kind,
      ownerId,
      pieces: [entry],
      at,
      duration: timing.duration,
      ...(leavingOrder
        ? reveal?.owner === ownerId
          ? { orderKind: reveal.kind, orderSpecial: reveal.special }
          : { orderKind: change.piece.orderKind, orderSpecial: change.piece.orderSpecial }
        : {}),
    })
    at += timing.gap
  }

  const last = beats.at(-1)
  const length = last ? last.at + last.duration : 0
  if (length > MAX_SEQUENCE_MS) {
    const squeeze = MAX_SEQUENCE_MS / length
    for (const beat of beats) {
      beat.at *= squeeze
      beat.duration = Math.max(MIN_DURATION_MS, beat.duration * squeeze)
    }
  }

  // The others in an area make room when the first change reaches them. After a loss they close up
  // only once the fallen piece is gone, or they would slide right through it.
  const isLoss = (b: Beat): boolean => b.type === 'leave' && isDeployed(b.kind)
  for (const [place, pieces] of shifted) {
    const touching = beats.filter((b) =>
      b.pieces.some((p) => p.piece.place === place || before.get(p.piece.key)?.place === place),
    )
    if (touching.length === 0) continue
    const others = touching.filter((b) => !isLoss(b))
    beats.push({
      type: 'shift',
      kind: 'unit',
      ownerId: null,
      pieces,
      at: others.length
        ? Math.min(...others.map((b) => b.at))
        : Math.max(...touching.map((b) => b.at + b.duration)),
      duration: SHIFT_MS,
    })
  }
  return beats
}
