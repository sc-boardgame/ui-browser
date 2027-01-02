/**
 * What a game's custom rules change about the pieces (`customRules` in the catalog), and from it
 * everything that has to be drawn instead of shown as a scan. A game with the printed rules has no
 * such block, and nothing here does anything for it.
 */
import type { CatalogIndex, LeadershipCardDefJson } from 'sc-console/core'
import type { DrawableCatalog, DrawnFace, PlanetLookRules, UnitLookRules } from '../drawn'
import { CatalogFaces, PORTRAITS, TILE, TILE_SIZE, tileFrame, unitIdsOn } from '../drawn'
import { setCustomPieces, type PlanetEntry } from '../engine/customPieces'
import type { AreaCount, Direction } from '../engine/types'
import { drawnWorldUrl } from '../engine/drawnWorldUrl'
import { printedUiPlanetId, uiIdForNewPlanet } from './projection/planetIdMap'
import { uiEventCardId, uiLeadershipCardId } from './projection/uiCardIds'
import { wireUnitTypeToDefId } from './projection/unitTypeDefId'

export interface CustomRulesJson {
  names: string[]
  changed: {
    cards: number[]
    eventCards: number[]
    leadershipCards: LeadershipCardDefJson['id'][]
    units: string[]
    planets: string[]
    resourceCards: { planet: string; areaIndex: number }[]
  }
  planetLooks?: Record<string, PlanetLookRules> | null
  unitLooks?: Record<string, UnitLookRules> | null
}

export function customRulesOf(catalog: CatalogIndex): CustomRulesJson | null {
  return (catalog.raw as { customRules?: CustomRulesJson | null }).customRules ?? null
}

/** The names a drawn picture is asked for by. */
export const pictureKey = {
  card: (uiCardId: number) => `card ${uiCardId}`,
  planet: (uiId: string) => `planet ${uiId}`,
  resource: (uiId: string, areaIndex: number, depleted: boolean) =>
    `resource ${uiId} ${areaIndex}${depleted ? ' depleted' : ''}`,
}

export interface CustomPictures {
  faces: ReadonlyMap<string, DrawnFace>
  /** A further copy of a printed card, by its card id: the card whose scan it shares. */
  copyOf: ReadonlyMap<number, number>
}

const SIDE: Record<string, Direction> = { NORTH: 'U', EAST: 'R', SOUTH: 'D', WEST: 'L' }

/** `terran_siege_tank` is printed as "Siege Tank": an entry with any other name was renamed. */
function keepsPrintedName(id: string, name: string): boolean {
  const plain = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, '')
  return plain(name) === plain(id) || plain(name) === wireUnitTypeToDefId(id)
}

/** Whether the unit isn't shown the way it is printed. */
function unitIsNew(catalog: CatalogIndex, rules: CustomRulesJson, id: string): boolean {
  const unit = catalog.unit(id)
  return (
    !PORTRAITS.includes(id) ||
    rules.unitLooks?.[id] != null ||
    (unit !== undefined && !keepsPrintedName(id, unit.printedName))
  )
}

type CardJson = CatalogIndex['raw']['cards'][number]

const signature = (def: object): string => JSON.stringify({ ...def, id: 0 })

/** The card faces, by picture key, and the further copies of printed cards. */
function cardFaces(
  catalog: CatalogIndex,
  rules: CustomRulesJson,
  drawn: CatalogFaces,
  inGame: InGame,
) {
  const isNew = (unit: string) => unitIsNew(catalog, rules, unit)
  const faces = new Map<string, DrawnFace>()
  const copyOf = new Map<number, number>()

  const leadership = new Set(
    rules.changed.leadershipCards.map(
      ({ faction, stage, index }) => `${faction} ${stage} ${index}`,
    ),
  )
  for (const card of catalog.raw.leadershipCards ?? []) {
    const changed = leadership.has(`${card.faction} ${card.stage} ${card.id.index}`)
    if (!changed && !card.startingUnits.some(isNew)) continue
    faces.set(
      pictureKey.card(uiLeadershipCardId(card.faction, card.stage, card.id.index)),
      drawn.leadership(card.faction, card.stage, card.id.index)!,
    )
  }

  const changedEvents = new Set(rules.changed.eventCards)
  const printedEvents = new Map<string, number>()
  for (const card of catalog.raw.eventCards ?? []) {
    if (!changedEvents.has(card.id)) printedEvents.set(signature(card), card.id)
  }
  for (const card of catalog.raw.eventCards ?? []) {
    if (!changedEvents.has(card.id) || !inGame(card)) continue
    const same = printedEvents.get(signature(card))
    if (same !== undefined) copyOf.set(uiEventCardId(card.id), uiEventCardId(same))
    else faces.set(pictureKey.card(uiEventCardId(card.id)), drawn.event(card.id)!)
  }

  const changedCards = new Set(rules.changed.cards)
  for (const { id: factionId, value: ids } of catalog.raw.factionCardPool ?? []) {
    const cards = ids.flatMap((id) => catalog.card(id) ?? []).filter(inGame)
    const redrawn = (card: CardJson) => changedCards.has(card.id) || unitIdsOn(card).some(isNew)
    const printed = new Map(
      cards.filter((card) => !redrawn(card)).map((card) => [signature(card), card.id]),
    )
    for (const card of cards.filter(redrawn)) {
      const same = printed.get(signature(card))
      if (same !== undefined) {
        copyOf.set(card.id, same)
        continue
      }
      faces.set(pictureKey.card(card.id), drawn.card(card.id, factionId)!)
    }
  }
  return { faces, copyOf }
}

type InGame = (component: { availability?: string }) => boolean

/** Where the order field of a drawn tile lies on its picture. */
function drawnOrderSlot(moon: boolean): PlanetEntry['orderSlot'] {
  const { unit, centreX, centreY } = tileFrame(moon)
  const { x, y, width } = TILE.orderSlot
  return {
    u: (centreX + x * unit) / TILE_SIZE,
    v: 1 - (centreY + y * unit) / TILE_SIZE,
    width: (width * unit) / TILE_SIZE,
  }
}

/** The planets with a drawn tile, and the faces of those tiles and their resource cards. */
function customPlanets(
  catalog: CatalogIndex,
  rules: CustomRulesJson,
  drawn: CatalogFaces,
  inGame: InGame,
) {
  const entries = new Map<string, PlanetEntry>()
  const faces = new Map<string, DrawnFace>()
  const changed = new Set(rules.changed.planets)
  const changedCards = new Set(
    rules.changed.resourceCards.map(({ planet, areaIndex }) => `${planet} ${areaIndex}`),
  )
  for (const planet of catalog.raw.planets ?? []) {
    if (!inGame(planet)) continue
    const printedId = printedUiPlanetId(planet.id)
    const resourceChanged = planet.areas.some((_, i) => changedCards.has(`${planet.id} ${i}`))
    const look = rules.planetLooks?.[planet.id]
    if (printedId !== undefined && !changed.has(planet.id) && !look && !resourceChanged) continue

    const uiId = printedId ?? uiIdForNewPlanet(planet.id)
    // Without `sides`: the map's own model cuts the tile out.
    const { sides: _sides, ...face } = drawn.planet(planet.id)!
    const { layout } = face
    const directions = planet.connectorSides.flatMap((side) => SIDE[side] ?? [])
    entries.set(uiId, {
      id: uiId,
      directions,
      areaCount: planet.areas.length as AreaCount,
      orderSlot: drawnOrderSlot(layout.moon),
      modelUrl: drawnWorldUrl(directions, layout.moon),
      custom: {
        engineId: planet.id,
        layout,
        looksLike: printedUiPlanetId(face.surface) ?? uiId,
        resources: face.areas.map(({ resource }) => resource?.type ?? null),
      },
    })
    faces.set(pictureKey.planet(uiId), face)

    const looksNew =
      printedId === undefined || look != null || !keepsPrintedName(planet.id, planet.printedName)
    planet.areas.forEach((_, areaIndex) => {
      if (!looksNew && !changedCards.has(`${planet.id} ${areaIndex}`)) return
      for (const depleted of [false, true]) {
        const card = drawn.resource(planet.id, areaIndex, depleted)
        if (card) faces.set(pictureKey.resource(uiId, areaIndex, depleted), card)
      }
    })
  }
  return { entries, faces }
}

const FIGURE_OF_RACE: Record<string, string> = {
  TERRAN: 'marine',
  ZERG: 'zergling',
  PROTOSS: 'zealot',
}

/** The figure on the map for every unit whose own one doesn't exist or isn't wanted. */
function unitFigures(catalog: CatalogIndex, rules: CustomRulesJson): Map<string, string> {
  const figures = new Map<string, string>()
  for (const { id, race } of catalog.raw.units ?? []) {
    const looksLike = rules.unitLooks?.[id]?.looksLike
    const figure = looksLike
      ? wireUnitTypeToDefId(looksLike)
      : PORTRAITS.includes(id)
        ? undefined
        : FIGURE_OF_RACE[race]
    if (figure) figures.set(wireUnitTypeToDefId(id), figure)
  }
  return figures
}

const unitHues = (rules: CustomRulesJson): Map<string, number> =>
  new Map(
    Object.entries(rules.unitLooks ?? {}).flatMap(([id, look]) =>
      look.colour == null ? [] : [[wireUnitTypeToDefId(id), look.colour]],
    ),
  )

let current: { of: CatalogIndex; broodWar: boolean; pictures: CustomPictures | null } | undefined

/**
 * Makes this catalog's planets and units known to the map and returns what has to be drawn, or null
 * with the printed rules. Cheap to call again with the same catalog.
 */
export function applyCustomRules(catalog: CatalogIndex, broodWar: boolean): CustomPictures | null {
  if (current?.of === catalog && current.broodWar === broodWar) return current.pictures
  const rules = customRulesOf(catalog)
  let pictures: CustomPictures | null = null
  if (rules) {
    const unavailable = broodWar ? 'BASE_ONLY' : 'BROOD_WAR_ONLY'
    const inGame: InGame = (component) => component.availability !== unavailable
    const drawn = new CatalogFaces(catalog.raw as unknown as DrawableCatalog, broodWar)
    const planets = customPlanets(catalog, rules, drawn, inGame)
    const cards = cardFaces(catalog, rules, drawn, inGame)
    setCustomPieces({
      planets: planets.entries,
      unitFigures: unitFigures(catalog, rules),
      unitHues: unitHues(rules),
    })
    pictures = { faces: new Map([...planets.faces, ...cards.faces]), copyOf: cards.copyOf }
  } else {
    setCustomPieces(null)
  }
  current = { of: catalog, broodWar, pictures }
  return pictures
}
