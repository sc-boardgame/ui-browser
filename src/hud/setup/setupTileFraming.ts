/**
 * Which camera each Setup staging TILE frames its piece through — pure, colocated-tested, and the
 * one place the Setup staging area's sizing lives.
 *
 * Two families, exactly as `hud/common/staging/stagingTileCamera.ts` describes:
 *  - `unit` — an upright 3D model, framed by the shipped `MODEL_TILE_CAMERA` (the same framing the
 *    build Inventory's unit tiles use, so a marine reads identically on both surfaces).
 *  - everything else — flat, ground-lying pieces (the planet's disc, the base/transport/z-axis
 *    marker tokens), framed by `flatPieceCamera` looking steeply down at a named ground width.
 *
 * Every width below is DERIVED from the piece's own real scene size (`BASE_MARKER_SIZE`,
 * `TRANSPORT_COIN_DIAMETER`, `Z_AXIS_MARKER_SIZE`, `STUB_REACH`) times a margin, never a tuned
 * pixel guess: these are the same constants the map itself renders those pieces at, so a piece that
 * is resized on the board is reframed here automatically instead of silently overflowing its tile.
 */
import { STUB_REACH } from '../../scene/constants'
import { TRANSPORT_COIN_DIAMETER, Z_AXIS_MARKER_SIZE } from '../../scene/sceneConstants'
import { BASE_MARKER_SIZE } from '../../scene/map/tokens/baseMarkerGeometry'
import { MODEL_TILE_CAMERA, flatPieceCamera } from '../common/staging/stagingTileCamera'
import type { StagingTileCamera } from '../common/staging/stagingTileCamera'
import type { StagingItem } from './setupStagingModel'

/** Headroom around a flat marker token's own size, so it doesn't sit edge-to-edge in its tile. */
const MARKER_MARGIN = 1.45

/** The ground width (world units) each flat Setup piece's tile frames. `planet` is measured across
 *  the whole `World*.obj` — `2 × STUB_REACH`, i.e. stub tip to stub tip, not just the disc — since
 *  the printed connectors are exactly what a player is choosing an orientation for. */
export const SETUP_TILE_FRAME_WIDTH: Readonly<Record<'planet' | 'base' | 'transport' | 'zaxis', number>> = {
  planet: 2 * STUB_REACH * 1.12,
  base: BASE_MARKER_SIZE * MARKER_MARGIN,
  transport: TRANSPORT_COIN_DIAMETER * MARKER_MARGIN,
  zaxis: Z_AXIS_MARKER_SIZE * 1.3,
}

/**
 * The tile camera for one staging item's kind. Every kind is handled EXPLICITLY — no bare
 * `default` is allowed to silently frame a kind this table was never written for (the same
 * discipline `hud/build/stagingLayout.ts`'s per-kind scale table keeps, pinned by its own test).
 */
export function setupTileCamera(kind: StagingItem['kind']): StagingTileCamera {
  switch (kind) {
    case 'unit':
      return MODEL_TILE_CAMERA
    case 'planet':
      return flatPieceCamera(SETUP_TILE_FRAME_WIDTH.planet)
    case 'base':
      return flatPieceCamera(SETUP_TILE_FRAME_WIDTH.base)
    case 'transport':
      return flatPieceCamera(SETUP_TILE_FRAME_WIDTH.transport)
    case 'zaxis':
      return flatPieceCamera(SETUP_TILE_FRAME_WIDTH.zaxis)
  }
}
