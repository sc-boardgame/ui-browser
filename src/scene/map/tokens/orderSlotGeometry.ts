/**
 * Where a planet's order pile sits: on the hexagon printed on that planet's own tile, at the
 * printed size. Kept free of three so it can be tested against the real art and models.
 */
import type { PlanetId } from '../../../engine/types'
import { planetEntry } from '../../../engine/customPieces'
import type { PrintedOrderSlot } from '../../../engine/fixtures/planetManifest'
import { imageUvToLocal, type TopFaceUvTransform } from '../topFaceUvTransform'

/** Corner-to-corner width of `hexagon.obj` before scaling (x from -0.4 to 0.4). */
export const ORDER_MARKER_MODEL_WIDTH = 0.8

/** For a planet the manifest does not know: the slot of the most common tile. */
const FALLBACK_SLOT: PrintedOrderSlot = { u: 0.393, v: 0.274, width: 0.136 }

export interface OrderSlotPlacement {
  /** Planet-local center of the pile. */
  x: number
  z: number
  /** Uniform scale for `hexagon.obj`, so the token covers the printed hexagon exactly. */
  scale: number
}

/** `uvTransform` is the one of the planet's own model (`useWorldModel`). */
export function orderSlotPlacement(
  planetId: PlanetId,
  uvTransform: TopFaceUvTransform,
): OrderSlotPlacement {
  const slot = planetEntry(planetId)?.orderSlot ?? FALLBACK_SLOT
  return {
    ...imageUvToLocal(slot.u, slot.v, uvTransform),
    scale: slot.width / uvTransform.scale / ORDER_MARKER_MODEL_WIDTH,
  }
}
