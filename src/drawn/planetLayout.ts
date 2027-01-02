import type { PlanetLayout } from './faces'

/** The printed borders. Five areas are four and a moon, as on Moria. */
const PRINTED: Record<number, PlanetLayout> = {
  2: { borders: [0, 180], moon: false },
  3: { borders: [54, 180, 306], moon: false },
  4: { borders: [0, 90, 180, 270], moon: false },
  5: { borders: [0, 90, 180, 270], moon: true },
}

export function defaultLayout(areaCount: number): PlanetLayout {
  return (
    PRINTED[areaCount] ?? {
      borders: Array.from({ length: areaCount }, (_, i) => (360 * i) / areaCount),
      moon: false,
    }
  )
}

/** A layout only if it fits the number of areas, else the printed one. */
export function layoutFor(
  areaCount: number,
  given: { borders?: readonly number[] | null; moon?: boolean | null } | null | undefined,
): PlanetLayout {
  const borders = given?.borders
  if (!borders?.length) return defaultLayout(areaCount)
  const layout = { borders, moon: given?.moon === true }
  return borders.length + (layout.moon ? 1 : 0) === areaCount ? layout : defaultLayout(areaCount)
}

/** One area's part of the disc in degrees clockwise from the top, `to` always larger than `from`. */
export interface Wedge {
  from: number
  to: number
}

/** Null for the area on the moon. */
export function wedgeOf({ borders }: PlanetLayout, areaIndex: number): Wedge | null {
  const to = borders[areaIndex]
  if (to === undefined) return null
  const from = borders[(areaIndex + borders.length - 1) % borders.length]!
  return { from, to: to <= from ? to + 360 : to }
}

export function wedgeContains({ from, to }: Wedge, degrees: number): boolean {
  const past = (((degrees - from) % 360) + 360) % 360
  return past < to - from
}

/**
 * Where the parts of a planet lie on its square tile picture. The map lays the picture over its
 * model with the same numbers, in units where the connectors are 2 wide.
 */
export const TILE_SIZE = 1024
export const TILE = {
  groundRadius: 2,
  discRadius: 1.7,
  connectorHalfWidth: 1,
  connectorReach: 2.5,
  moonCentre: 2.5,
  moonRadius: 1,
  bridgeHalfWidth: 0.35,
  /** The middle of the order field, from the planet's middle (x right, y down). */
  orderSlot: { x: -0.69, y: 1.41, width: 0.9 },
} as const

export interface TileFrame {
  /** Pixels per unit. */
  unit: number
  centreX: number
  centreY: number
}

/** A moon sits beyond the top right corner, so its tile is drawn smaller to fit both. */
export function tileFrame(moon: boolean): TileFrame {
  return moon
    ? { unit: 160, centreX: 432, centreY: 592 }
    : { unit: 184.8, centreX: TILE_SIZE / 2, centreY: TILE_SIZE / 2 }
}
