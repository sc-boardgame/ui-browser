/**
 * Turns the finished rules of a game (the catalog the server sends, or the rules app's preview)
 * into the faces to draw. Everything is asked for by the rules' own ids.
 */
import type {
  CombatFace,
  CombatValues,
  DrawnArea,
  DrawnFaction,
  DrawnSide,
  DrawnStage,
  DrawnUnit,
  EventFace,
  FrameId,
  LeadershipFace,
  PlanetFace,
  ResourceFace,
  TechnologyFace,
} from './faces'
import { layoutFor } from './planetLayout'

interface UnitsOnCard {
  kind: string
  units?: readonly string[]
  type?: string
}

/** The parts of a battle card that are printed on it. */
export interface CatalogCard {
  id: number
  kind: string
  printedName: string
  cardText?: string
  matchingUnits?: unknown
  matchesSupportUnits?: boolean
  techName?: string
  cost?: { mineral: number; gas: number }
  outcome?: unknown
  availability?: string
}

export interface CatalogLeadershipCard {
  id: { faction: string; stage: string; index: number }
  printedName: string
  cardText?: string
  startingUnits: readonly string[]
  startingWorkers?: number
  startingTransports?: number
}

export interface CatalogEventCard {
  id: number
  printedName: string
  stage: string
  cardText?: string
}

export interface CatalogPlanet {
  id: string
  printedName: string
  connectorSides: readonly string[]
  areas: readonly {
    unitLimit: number
    restriction?: string
    strategic?: boolean
    conquestPoints?: number
  }[]
  availability?: string
}

export interface PlanetLookRules {
  borders?: readonly number[] | null
  moon?: boolean | null
  looksLike?: string | null
  colour?: number | null
}

export interface UnitLookRules {
  looksLike?: string | null
  colour?: number | null
}

/** The parts of the catalog that are needed to draw it. */
export interface DrawableCatalog {
  units?: readonly { id: string; printedName: string }[]
  cards?: readonly CatalogCard[]
  factionCardPool?: readonly { id: string; value: readonly number[] }[]
  eventCards?: readonly CatalogEventCard[]
  leadershipCards?: readonly CatalogLeadershipCard[]
  planets?: readonly CatalogPlanet[]
  resourceCards?: readonly {
    id: { planet: string; areaIndex: number }
    type: 'MINERAL' | 'GAS'
    capacity: number
  }[]
  customRules?: {
    planetLooks?: Readonly<Record<string, PlanetLookRules>> | null
    unitLooks?: Readonly<Record<string, UnitLookRules>> | null
  } | null
}

const RACE_OF_FRAME: Record<FrameId, DrawnFaction['race']> = {
  RAYNOR: 'TERRAN',
  MENGSK: 'TERRAN',
  KERRIGAN: 'ZERG',
  OVERMIND: 'ZERG',
  TASSADAR: 'PROTOSS',
  ALDARIS: 'PROTOSS',
}
const SIDES: Record<string, DrawnSide> = { NORTH: 'N', EAST: 'E', SOUTH: 'S', WEST: 'W' }
const WHO: Record<string, DrawnArea['who']> = { FLYING_ONLY: 'FLYING', GROUND_ONLY: 'GROUND' }

/** A faction without a frame of its own gets Raynor's. */
function factionOf(id: string): DrawnFaction {
  const frame = id in RACE_OF_FRAME ? (id as FrameId) : 'RAYNOR'
  return { race: RACE_OF_FRAME[frame], frame }
}

function valuesOf(card: object): CombatValues | null {
  const { majorAttack, minorAttack, minorHealth, majorHealth } = card as Partial<CombatValues>
  const values = { majorAttack, minorAttack, minorHealth, majorHealth }
  return Object.values(values).every((value) => typeof value === 'number')
    ? (values as CombatValues)
    : null
}

const plural = (count: number, name: string) => `${count} ${name}${count === 1 ? '' : 's'}`

const outcomeOf = (card: CatalogCard) =>
  (card.outcome ?? { kind: '' }) as {
    kind: string
    matchingUnits?: UnitsOnCard
    matchesSupportUnits?: boolean
  }

/** The ids of the units pictured on a battle card, empty on a card for a whole kind of units. */
export function unitIdsOn(card: CatalogCard): readonly string[] {
  const units = (card.matchingUnits ?? outcomeOf(card).matchingUnits) as UnitsOnCard | undefined
  return units?.units ?? []
}

export class CatalogFaces {
  readonly #catalog: DrawableCatalog
  /** The cards that exist in the other edition only aren't counted as copies. */
  readonly #absent: string

  constructor(catalog: DrawableCatalog, broodWar = true) {
    this.#catalog = catalog
    this.#absent = broodWar ? 'BASE_ONLY' : 'BROOD_WAR_ONLY'
  }

  unit(id: string): DrawnUnit {
    const look = this.#catalog.customRules?.unitLooks?.[id]
    return {
      name: this.#catalog.units?.find((unit) => unit.id === id)?.printedName ?? id,
      portrait: look?.looksLike ?? id,
      colour: look?.colour,
    }
  }

  #unitsOn(units: UnitsOnCard | undefined, faction: DrawnFaction): DrawnUnit[] {
    if (units?.kind === 'Specific') return (units.units ?? []).map((id) => this.unit(id))
    const emblem = (name: string) => [{ name, portrait: faction.frame, colour: faction.colour }]
    if (units?.kind === 'Hero') return emblem('Hero')
    if (units?.kind === 'OfType') {
      return emblem(units.type === 'FLYING' ? 'Any Flying' : 'Any Ground')
    }
    return emblem('Any')
  }

  /** A Combat or Technology card in the design of a faction, by default the first that has it. */
  card(id: number, factionId?: string): CombatFace | TechnologyFace | undefined {
    const { cards = [], factionCardPool = [] } = this.#catalog
    const card = cards.find((other) => other.id === id)
    const pool = factionCardPool.find(({ id: owner, value }) =>
      factionId === undefined ? value.includes(id) : owner === factionId,
    )
    if (!card) return undefined
    const faction = factionOf(factionId ?? pool?.id ?? '')
    if (card.kind !== 'TechnologyCard') {
      return {
        kind: 'combat',
        faction,
        units: this.#unitsOn(card.matchingUnits as UnitsOnCard | undefined, faction),
        support: card.matchesSupportUnits === true,
        values: valuesOf(card),
        text: card.cardText ?? '',
      }
    }
    const outcome = outcomeOf(card)
    const inPool = new Set(pool?.value)
    const copies = cards.filter(
      (other) =>
        inPool.has(other.id) &&
        other.printedName === card.printedName &&
        other.availability !== this.#absent,
    ).length
    return {
      kind: 'technology',
      faction,
      name: card.techName ?? card.printedName,
      units: this.#unitsOn(outcome.matchingUnits, faction),
      support: outcome.matchesSupportUnits === true,
      values: valuesOf(outcome),
      staysInPlay: !outcome.kind.startsWith('JoinsCombatDeck'),
      text: card.cardText ?? '',
      minerals: card.cost?.mineral ?? 0,
      gas: card.cost?.gas ?? 0,
      copies: Math.max(1, copies),
    }
  }

  event(id: number): EventFace | undefined {
    const card = this.#catalog.eventCards?.find((other) => other.id === id)
    return (
      card && {
        kind: 'event',
        name: card.printedName,
        stage: card.stage as DrawnStage,
        text: card.cardText ?? '',
      }
    )
  }

  leadership(faction: string, stage: string, index: number): LeadershipFace | undefined {
    const card = this.#catalog.leadershipCards?.find(
      ({ id }) => id.faction === faction && id.stage === stage && id.index === index,
    )
    if (!card) return undefined
    const counts = new Map<string, number>()
    for (const id of card.startingUnits) counts.set(id, (counts.get(id) ?? 0) + 1)
    return {
      kind: 'leadership',
      faction: factionOf(faction),
      name: card.printedName,
      stage: stage as DrawnStage,
      text: card.cardText ?? '',
      start: [
        ...[...counts].map(([id, count]) => plural(count, this.unit(id).name)),
        ...(card.startingTransports ? [plural(card.startingTransports, 'Transport')] : []),
        ...(card.startingWorkers ? [plural(card.startingWorkers, 'Worker')] : []),
      ],
    }
  }

  planet(id: string): (PlanetFace & { sides: readonly DrawnSide[] }) | undefined {
    const planet = this.#catalog.planets?.find((other) => other.id === id)
    if (!planet) return undefined
    const look = this.#catalog.customRules?.planetLooks?.[id]
    return {
      kind: 'planet',
      name: planet.printedName,
      layout: layoutFor(planet.areas.length, look),
      surface: look?.looksLike ?? id,
      colour: look?.colour,
      sides: planet.connectorSides.flatMap((side) => SIDES[side] ?? []),
      areas: planet.areas.map((area, areaIndex) => {
        const resource = this.#resourceOf(id, areaIndex)
        return {
          unitLimit: area.unitLimit,
          who: WHO[area.restriction ?? ''] ?? 'ANY',
          conquestPoints: area.conquestPoints ?? 0,
          strategic: area.strategic === true,
          resource: resource ? { type: resource.type, amount: resource.capacity } : null,
        }
      }),
    }
  }

  #resourceOf(planet: string, areaIndex: number) {
    return this.#catalog.resourceCards?.find(
      ({ id }) => id.planet === planet && id.areaIndex === areaIndex,
    )
  }

  /** Undefined for an area that yields nothing. */
  resource(planetId: string, areaIndex: number, depleted = false): ResourceFace | undefined {
    const planet = this.planet(planetId)
    const resource = this.#resourceOf(planetId, areaIndex)
    if (!planet || !resource) return undefined
    const { name, layout, surface, colour } = planet
    return {
      kind: 'resource',
      planet: { name, layout, surface, colour },
      areaIndex,
      type: resource.type,
      amount: resource.capacity,
      depleted,
    }
  }
}
