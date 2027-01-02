/**
 * The planets and unit looks that a game's custom rules bring along, beside the printed ones. Empty
 * in a game with the printed rules. Filled by `live/customRules.ts` from the game's catalog.
 */
import type { PlanetLayout } from '../drawn'
import { PLANET_MANIFEST_BY_ID, type PlanetManifestEntry } from './fixtures/planetManifest'

export interface PlanetEntry extends Omit<PlanetManifestEntry, 'sourceFile'> {
  /** Only on a planet with a drawn tile. */
  custom?: {
    engineId: string
    layout: PlanetLayout
    /** The ui id of the planet whose picture it uses. */
    looksLike: string
    /** What each area yields, for the battle's background. */
    resources: readonly ('MINERAL' | 'GAS' | null)[]
  }
}

interface CustomPieces {
  /** By ui id. */
  planets: ReadonlyMap<string, PlanetEntry>
  /** Bare unit id to the bare id of the unit whose figure it uses. */
  unitFigures: ReadonlyMap<string, string>
  /** Bare unit id to the hue, in degrees, of the ring that tells it from others with its figure. */
  unitHues: ReadonlyMap<string, number>
}

const NONE: CustomPieces = { planets: new Map(), unitFigures: new Map(), unitHues: new Map() }
let pieces = NONE
let uiIds: ReadonlyMap<string, string> = new Map()

export function setCustomPieces(next: CustomPieces | null): void {
  pieces = next ?? NONE
  uiIds = new Map(
    [...pieces.planets].flatMap(([uiId, { custom }]) => (custom ? [[custom.engineId, uiId]] : [])),
  )
}

/** A planet tile by ui id, printed or drawn. */
export function planetEntry(uiId: string): PlanetEntry | undefined {
  return pieces.planets.get(uiId) ?? PLANET_MANIFEST_BY_ID.get(uiId)
}

/** The ui id of a planet that only exists in this game's rules, by engine id. */
export function customPlanetUiId(engineId: string): string | undefined {
  return uiIds.get(engineId)
}

/** The unit whose figure stands for this one: itself, unless the rules say otherwise. */
export function unitFigure(bareUnitId: string): string {
  return pieces.unitFigures.get(bareUnitId) ?? bareUnitId
}

/** The colour of the ring under a unit that borrows another unit's figure. */
export function unitRing(bareUnitId: string): string | undefined {
  const hue = pieces.unitHues.get(bareUnitId)
  return hue === undefined ? undefined : `hsl(${hue}, 90%, 62%)`
}
