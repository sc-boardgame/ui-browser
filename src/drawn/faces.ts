/**
 * What a drawn card or planet tile shows. Plain data: whoever draws (the game, the rules app) fills
 * it from the rules. Nothing in this folder may import from outside it.
 */
export type DrawnRace = 'TERRAN' | 'ZERG' | 'PROTOSS'
export type FrameId = 'RAYNOR' | 'MENGSK' | 'KERRIGAN' | 'OVERMIND' | 'TASSADAR' | 'ALDARIS'
export type DrawnStage = 'I' | 'II' | 'III'

export interface DrawnUnit {
  /** The name on the tab below the picture. */
  name: string
  /** A unit id or a {@link FrameId} (its emblem). Anything else leaves the window empty. */
  portrait: string | null
  /** Hue in degrees to paint the picture in, or null for the printed colours. */
  colour?: number | null
}

export interface DrawnFaction {
  race: DrawnRace
  frame: FrameId
  /** Hue in degrees for the frame's coloured parts, or null for the printed ones. */
  colour?: number | null
}

export interface CombatValues {
  majorAttack: number
  minorAttack: number
  minorHealth: number
  majorHealth: number
}

export interface CombatFace {
  kind: 'combat'
  faction: DrawnFaction
  /** Up to six. Empty means the card is for any unit. */
  units: DrawnUnit[]
  /** The units are support units. */
  support: boolean
  /** Null for a reinforcement card. */
  values: CombatValues | null
  text: string
}

export interface TechnologyFace {
  kind: 'technology'
  faction: DrawnFaction
  name: string
  /** Empty means any unit. */
  units: DrawnUnit[]
  support: boolean
  values: CombatValues | null
  /** The card stays in the play area and has no combat strip. */
  staysInPlay: boolean
  text: string
  minerals: number
  gas: number
  copies: number
}

export interface LeadershipFace {
  kind: 'leadership'
  faction: DrawnFaction
  name: string
  stage: DrawnStage
  text: string
  /** What the faction starts with, one entry each, such as "3 Marines". */
  start: string[]
}

export interface EventFace {
  kind: 'event'
  name: string
  stage: DrawnStage
  text: string
}

export type DrawnSide = 'N' | 'E' | 'S' | 'W'
export type DrawnResource = 'MINERAL' | 'GAS'

/** The division of a planet into areas. */
export interface PlanetLayout {
  /** Where one area ends and the next one starts: degrees clockwise from the top, ascending, one per
   *  area that isn't on the moon. Border i ends area i; area 0 starts at the last border. */
  borders: readonly number[]
  /** The last area is on a moon beside the planet. */
  moon: boolean
}

export interface DrawnArea {
  unitLimit: number
  who: 'ANY' | 'FLYING' | 'GROUND'
  conquestPoints: number
  strategic: boolean
  resource: { type: DrawnResource; amount: number } | null
}

export interface PlanetLook {
  layout: PlanetLayout
  /** The planet whose picture is used, by engine id. */
  surface: string
  /** Hue in degrees to paint the picture in, or null for the printed colours. */
  colour?: number | null
}

export interface PlanetFace extends PlanetLook {
  kind: 'planet'
  name: string
  /** Cuts the tile out along its connectors. Without them the picture fills its whole square. */
  sides?: readonly DrawnSide[]
  areas: DrawnArea[]
}

export interface ResourceFace {
  kind: 'resource'
  planet: PlanetLook & { name: string }
  areaIndex: number
  type: DrawnResource
  amount: number
  depleted: boolean
}

export type DrawnCardFace = CombatFace | TechnologyFace | LeadershipFace | EventFace | ResourceFace
export type DrawnFace = DrawnCardFace | PlanetFace
