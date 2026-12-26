/**
 * Where the pieces in the build staging stand and how large they are. Each one gets a cell of its
 * own, and the cells are as large as the panel and the number of pieces allow, so pieces never cover
 * each other. All numbers are pixels of the panel, seen through a camera without perspective.
 */
import { UNIT_MODEL_HEIGHT, TRANSPORT_COIN_DIAMETER } from '../../scene/sceneConstants'
import { BASE_MARKER_SIZE } from '../../scene/map/tokens/baseMarkerGeometry'
import { unitFootprintRadius, unitModelScale } from '../../scene/map/tokens/unitModels'
import { CARD_ASPECT } from '../common/cardGeometry'
import type { PlacedItem } from './buildComposition'

export type StagedPiece = Pick<PlacedItem, 'kind' | 'unitDefId'>

export interface PieceSpot {
  /** Its foot, from the panel's middle, y upwards. */
  x: number
  y: number
  /** The cell around it, which takes presses for it. */
  cell: { y: number; width: number; height: number }
  /** Pixels per unit of the model. */
  scale: number
  /** The angle it is seen at: 90 is from straight above. */
  elevationDeg: number
}

/** Figures are seen more from the side, where their shape is; flat markers and cards from above. */
const FIGURE_ELEVATION_DEG = 38
const FLAT_ELEVATION_DEG = 78
/** Share of its cell a piece may fill. */
const FILL = 0.84
/** The largest a cell may be, as a share of the panel's height: a few pieces don't fill the panel. */
const MAX_CELL = 0.62
/** How much of the real size difference between pieces is kept: 0 none, 1 all of it. */
const SIZE_CONTRAST = 0.2
/** Cells of a short row stay together instead of spreading over the whole panel. */
const MAX_PITCH = 1.3
const FLAT_THICKNESS = 0.05
const MARKER_WIDTH = UNIT_MODEL_HEIGHT * 1.1

interface PieceShape {
  width: number
  depth: number
  height: number
  elevationDeg: number
}

function shapeOf({ kind, unitDefId }: StagedPiece): PieceShape {
  const flat = (width: number, depth: number): PieceShape => ({
    width,
    depth,
    height: FLAT_THICKNESS,
    elevationDeg: FLAT_ELEVATION_DEG,
  })
  switch (kind) {
    case 'unit': {
      const across = 2 * unitFootprintRadius(unitDefId)
      return {
        width: across,
        depth: across,
        height: UNIT_MODEL_HEIGHT * unitModelScale(unitDefId),
        elevationDeg: FIGURE_ELEVATION_DEG,
      }
    }
    case 'worker':
      return flat(MARKER_WIDTH, MARKER_WIDTH)
    case 'transport':
      return flat(TRANSPORT_COIN_DIAMETER, TRANSPORT_COIN_DIAMETER)
    case 'technology':
      return flat(MARKER_WIDTH, MARKER_WIDTH / CARD_ASPECT)
    case 'building':
      return flat(BASE_MARKER_SIZE, BASE_MARKER_SIZE / 2)
    case 'module':
    case 'base':
      return flat(BASE_MARKER_SIZE, BASE_MARKER_SIZE)
  }
}

/** A piece's outline on the panel at scale 1, and how far its middle lies above its foot. */
export function pieceOutline(piece: StagedPiece): { width: number; height: number; lift: number } {
  const { width, depth, height, elevationDeg } = shapeOf(piece)
  const angle = (elevationDeg * Math.PI) / 180
  const tall = height * Math.cos(angle)
  return { width, height: depth * Math.sin(angle) + tall, lift: tall / 2 }
}

export function stagingCells(
  count: number,
  width: number,
  height: number,
): { columns: number; rows: number; size: number } {
  let best = { columns: 1, rows: 1, size: 0 }
  for (let columns = 1; columns <= count; columns++) {
    const rows = Math.ceil(count / columns)
    const size = Math.min(width / columns, height / rows)
    if (size > best.size) best = { columns, rows, size }
  }
  return best
}

export function stagingSpots(
  pieces: readonly StagedPiece[],
  width: number,
  height: number,
): PieceSpot[] {
  if (pieces.length === 0 || !(width > 0) || !(height > 0)) return []
  const { columns, rows, size: room } = stagingCells(pieces.length, width, height)
  const size = Math.min(room, height * MAX_CELL)
  const pitchX = Math.min(width / columns, size * MAX_PITCH)
  const pitchY = height / rows
  const outlines = pieces.map(pieceOutline)
  const largest = Math.max(...outlines.map((o) => Math.max(o.width, o.height)))
  return pieces.map((piece, i) => {
    const row = Math.floor(i / columns)
    const inRow = Math.min(columns, pieces.length - row * columns)
    const outline = outlines[i]!
    const across = Math.max(outline.width, outline.height)
    const scale = ((size * FILL) / across) * (across / largest) ** SIZE_CONTRAST
    const middle = ((rows - 1) / 2 - row) * pitchY
    return {
      x: ((i % columns) - (inRow - 1) / 2) * pitchX,
      y: middle - outline.lift * scale,
      cell: { y: middle, width: pitchX, height: pitchY },
      scale,
      elevationDeg: shapeOf(piece).elevationDeg,
    }
  })
}
