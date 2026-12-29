/**
 * What helps or hinders one side of a battle from outside its skirmishes: Event cards, the guard
 * token, technologies and Leadership cards in play, Air Support, heroes and a special order. The
 * same sources the engine adds up (`SkirmishResolutionDecider.playAreaAbilitiesFor`,
 * `SkirmishPipeline.sideResult`). Combat cards are left out, they lie on the table.
 *
 * DISPLAY ONLY: the final attack and health always come from the server.
 */
import { FACTION_RACE, mapGet, unitArea } from 'sc-console/core'
import type {
  BattleFrame,
  BattleSide,
  CatalogIndex,
  ExecutionFrame,
  Player,
  PlayerView,
  Unit,
} from 'sc-console/core'
import { cardId } from '../../engine/types'
import type { CombatEffect } from '../../state/combatTypes'
import { uiEventCardId, uiLeadershipCardId } from './projectCatalog'

/** `BattleAbilityDecider.GUARD_TOKEN_HEALTH_BONUS`: the frame only says who spent one. */
const GUARD_TOKEN_HEALTH = 2

type Tagged = { kind?: string; [field: string]: unknown }
type Origin = Pick<CombatEffect, 'source' | 'card' | 'guardToken'>

const tagged = (list: unknown): Tagged[] => (Array.isArray(list) ? (list as Tagged[]) : [])
const num = (value: unknown): number => (typeof value === 'number' ? value : 0)
const a = (noun: string): string => `${/^[aeiou]/i.test(noun) ? 'an' : 'a'} ${noun}`

function statLabel(attack: number, health: number): string {
  const parts: string[] = []
  if (attack) parts.push(`+${attack} attack`)
  if (health) parts.push(`+${health} health`)
  return parts.join(', ')
}

function stats(bonus: Tagged): Pick<CombatEffect, 'attack' | 'health' | 'label'> {
  const attack = num(bonus.attackBonus)
  const health = num(bonus.healthBonus)
  return { attack, health, label: statLabel(attack, health) }
}

/** One side of the battle, with what the conditions on its cards ask about. */
interface Side {
  side: BattleSide
  player: Player
  units: Unit[]
  ownBaseHere: boolean
  catalog: CatalogIndex
}

function sideOf(
  wire: PlayerView,
  frame: BattleFrame,
  catalog: CatalogIndex,
  side: BattleSide,
): Side | null {
  const id = side === 'ATTACKER' ? frame.attacker : frame.defender
  const player = wire.state.players.find((e) => e.value.id === id)?.value
  if (!player) return null
  return {
    side,
    player,
    catalog,
    units: wire.state.units
      .map((e) => e.value)
      .filter((unit) => {
        const area = unitArea(unit)
        return (
          (unit.mindControlledBy ?? unit.id.owner) === id &&
          area?.planet === frame.planet &&
          area.areaIndex === frame.areaIndex
        )
      }),
    ownBaseHere: wire.state.bases.some(
      ({ value: base }) =>
        base.id.owner === id && base.planet === frame.planet && base.areaIndex === frame.areaIndex,
    ),
  }
}

const unitName = (catalog: CatalogIndex, id: string): string =>
  catalog.unit(id)?.printedName ?? catalog.unitName(id)

/** The units or the hero a card names, as far as this side has them in the battle. */
function namedUnits({ units, catalog }: Side, set: unknown): string | null {
  const icons = (set ?? {}) as Tagged
  if (icons.kind === 'Any') return units.length > 0 ? 'any unit' : null
  if (icons.kind === 'Hero') {
    const card = icons.card as Unit['heroFrom']
    const present = units.some(
      ({ heroFrom }) =>
        card &&
        heroFrom &&
        heroFrom.faction === card.faction &&
        heroFrom.stage === card.stage &&
        heroFrom.index === card.index,
    )
    return present && card ? (catalog.leadershipCardName(card) ?? 'the hero') : null
  }
  const ids = Array.isArray(icons.units) ? (icons.units as string[]) : []
  const present = ids.filter((id) => units.some((unit) => unit.id.type === id))
  return present.length > 0 ? present.map((id) => a(unitName(catalog, id))).join(' or ') : null
}

/** A condition in words: '' when it holds for the whole battle, null when it cannot hold. */
function conditionText(s: Side, condition: Tagged): string | null {
  switch (condition.kind) {
    case 'IsAttacker':
      return s.side === 'ATTACKER' ? '' : null
    case 'OwnBaseInBattleArea':
      return s.ownBaseHere ? '' : null
    case 'OwnSupportingUnitPresent':
      return 'with support'
    case 'OwnSupportingUnitIs': {
      const name = namedUnits(s, { kind: 'Specific', units: [condition.unit] })
      return name && `with ${name} in support`
    }
    case 'OwnFrontLineIs': {
      const name = namedUnits(s, condition.units)
      return name && `with ${name} in front`
    }
    case 'OwnFrontLineIsAnyHero':
      return s.units.some((unit) => unit.heroFrom) ? 'with a hero in front' : null
    case 'OpposingFrontLineType':
      return `against ${condition.type === 'FLYING' ? 'flying' : 'ground'} units`
    case 'HasSufficientStrength':
      return 'if its attack is enough to destroy them'
    case 'ExceedsOpposingHealthBy':
      return `with ${num(condition.margin)} more health than the enemy`
    case 'AnyOf': {
      const some = tagged(condition.anyOf)
        .map((c) => conditionText(s, c))
        .filter((text) => text !== null)
      return some.length === 0 ? null : some.includes('') ? '' : some.join(' or ')
    }
    default:
      return 'see the card'
  }
}

function conditionsText(s: Side, conditions: unknown): string | null {
  const texts = tagged(conditions).map((c) => conditionText(s, c))
  return texts.includes(null) ? null : texts.filter(Boolean).join(' ')
}

type Draft = Omit<CombatEffect, 'id' | 'source' | 'card' | 'guardToken'>

/** What a standing ability gives its own side, or null when it is of no use in this battle. */
function ownAbility(s: Side, ability: Tagged): Draft | null {
  const { catalog, ownBaseHere } = s
  const given = (label: string, when: string | null): Draft | null =>
    when === null ? null : { kind: 'buff', label, ...(when && { when }) }
  switch (ability.kind) {
    case 'Gain': {
      const when = conditionsText(s, ability.conditions)
      return when === null ? null : { kind: 'buff', ...stats(ability), ...(when && { when }) }
    }
    case 'GrantsCollateralDamage':
      return given('Collateral Damage', conditionsText(s, ability.conditions))
    case 'GrantsCloakingIfSupportingUnitPresent': {
      const name = namedUnits(s, { kind: 'Specific', units: [ability.requiredSupportingUnit] })
      return given('Cloaking', name && `with ${name} in support`)
    }
    case 'GrantsDetectorIfUnitPresent': {
      const name = namedUnits(s, ability.requiredUnit)
      return given('Detector', name && `with ${name} in the skirmish`)
    }
    case 'GrantsDetectorIfOwnBaseInArea':
      return ownBaseHere ? { kind: 'buff', label: 'Detector' } : null
    case 'GrantsAntiAircraftDefensesIfOwnBaseInArea':
      return ownBaseHere
        ? { kind: 'buff', attack: 1, health: 0, label: '+1 attack', when: 'against flying units' }
        : null
    case 'UsesMajorCombatCardValues':
      return given('Major values', '')
    case 'ExtendsCombatCardMatching': {
      const ids = (ability.extra as { units?: string[] } | undefined)?.units ?? []
      return ids.length > 0
        ? given(`${ids.map((id) => unitName(catalog, id)).join(' and ')} cards`, '')
        : null
    }
    default:
      return null
  }
}

/** Every card, module and hero of one side with the abilities it lends to a battle. */
function standingAbilities(wire: PlayerView, s: Side): { origin: Origin; abilities: Tagged[] }[] {
  const { player, catalog, units } = s
  const found: { origin: Origin; abilities: Tagged[] }[] = []
  for (const id of player.playAreaTechnologies) {
    const outcome = catalog.technologyOutcome(id)
    if (outcome?.kind !== 'PermanentPlayAreaEffect') continue
    found.push({
      origin: { source: catalog.card(id)?.printedName ?? 'Technology', card: cardId(id) },
      abilities: tagged(outcome.abilities),
    })
  }
  if ((mapGet(player.moduleCounts, 'AIR_SUPPORT') ?? 0) > 0) {
    found.push({
      origin: { source: 'Air Support' },
      abilities: tagged(catalog.module(FACTION_RACE[player.faction], 'AIR_SUPPORT')?.abilities),
    })
  }
  for (const id of player.leadershipCardsInPlayArea ?? []) {
    const def = catalog.leadershipCard(id)
    if (!def) continue
    found.push({
      origin: {
        source: def.printedName,
        card: cardId(uiLeadershipCardId(id.faction, id.stage, id.index)),
      },
      abilities: def.effects.flatMap((effect) => tagged(effect.playAreaAbilities)),
    })
  }
  const strategy = activeStrategy(wire, s)
  if (strategy) {
    found.push({
      origin: eventCard(strategy),
      abilities: strategy.effects
        .filter((effect) => effect.kind === 'GrantsBattleAbilities')
        .flatMap((effect) => tagged(effect.abilities)),
    })
  }
  for (const { heroFrom } of units) {
    const def = heroFrom && catalog.leadershipCard(heroFrom)
    if (!def) continue
    found.push({
      origin: {
        source: def.printedName,
        card: cardId(uiLeadershipCardId(heroFrom.faction, heroFrom.stage, heroFrom.index)),
      },
      abilities: def.effects
        .flatMap((effect) => tagged(effect.abilities))
        .map((ability) =>
          // The hero's own way with cards counts wherever the hero fights.
          ability.kind === 'UsesMajorCombatCardValues' ||
          ability.kind === 'ExtendsCombatCardMatching'
            ? { ...ability, hero: def.printedName }
            : ability,
        ),
    })
  }
  return found
}

type EventCardDef = NonNullable<ReturnType<CatalogIndex['eventCardDef']>>

const eventCard = (def: EventCardDef | undefined): Origin =>
  def ? { source: def.printedName, card: cardId(uiEventCardId(def.id)) } : { source: 'Event card' }

/** Only one Strategy card is ever in effect. */
function activeStrategy(wire: PlayerView, { player, catalog }: Side): EventCardDef | undefined {
  for (const { value } of wire.state.eventCards) {
    if (value.location['@kind'] !== 'InPlayArea' || value.location.player !== player.id) continue
    const def = catalog.eventCardDef(value.id)
    if (def?.strategy) return def
  }
  return undefined
}

/** The frame keeps what a used Event card gives, not which card it was. */
function eventCardWith(catalog: CatalogIndex, matches: (ability: Tagged) => boolean): Origin {
  return eventCard((catalog.raw.eventCards ?? []).find((c) => tagged(c.abilities).some(matches)))
}

/** `BTL-BG-030`: Observers and Scanner Sweep, whichever this faction has. */
function battleWideDetectorCard({ catalog, player }: Side): Origin {
  const grants = (id: number): boolean =>
    tagged(catalog.technologyOutcome(id)?.abilities).some((ability) =>
      ability.kind?.startsWith('GrantsBattleWideDetector'),
    )
  // Scanner Sweep has gone back to the Technology deck by now, which only its owner may see.
  const id = [...player.playAreaTechnologies, ...player.technologyDeck].find(grants)
  const known = id === undefined ? undefined : catalog.card(id)
  if (id !== undefined && known) return { source: known.printedName, card: cardId(id) }
  return { source: FACTION_RACE[player.faction] === 'PROTOSS' ? 'Observers' : 'Scanner Sweep' }
}

/** `SpecialOrderQuery.executesAsSpecial`: the source of the attacker's +1, or null without one. */
function specialOrderSource(
  wire: PlayerView,
  frame: BattleFrame,
  catalog: CatalogIndex,
): string | null {
  const { order, planet } = frame
  if (order.special) return 'Special order'
  const holdsStrategicArea = (catalog.planet(planet)?.areas ?? []).some(
    (area, index) => area.strategic && controlsArea(wire, order.owner, planet, index),
  )
  if (holdsStrategicArea) return 'Strategic area'
  const execution = wire.state.flow.stack.find(
    (f): f is ExecutionFrame => f['@kind'] === 'ExecutionFrame',
  )
  const { revealed } = execution ?? {}
  const promoted =
    execution?.starTreatedAsSpecial === true &&
    revealed?.owner === order.owner &&
    revealed.type === order.type &&
    revealed.index === order.index &&
    revealed.special === order.special
  return promoted ? 'Special order' : null
}

function controlsArea(wire: PlayerView, owner: string, planet: string, areaIndex: number): boolean {
  const holders = [
    ...wire.state.units
      .filter(({ value }) => {
        const area = unitArea(value)
        return area?.planet === planet && area.areaIndex === areaIndex
      })
      .map(({ value }) => value.mindControlledBy ?? value.id.owner),
    ...[...wire.state.bases, ...(wire.state.installations ?? [])]
      .filter(({ value }) => value.planet === planet && value.areaIndex === areaIndex)
      .map(({ value }) => value.id.owner),
  ]
  return holders.length > 0 && holders.every((holder) => holder === owner)
}

export function battleEffects(
  wire: PlayerView,
  frame: BattleFrame,
  catalog: CatalogIndex,
  side: BattleSide,
): CombatEffect[] {
  const own = sideOf(wire, frame, catalog, side)
  const enemy = sideOf(wire, frame, catalog, side === 'ATTACKER' ? 'DEFENDER' : 'ATTACKER')
  if (!own || !enemy) return []
  const effects: CombatEffect[] = []
  const add = (draft: Draft | null, origin: Origin) => {
    if (draft?.label)
      effects.push({ id: `${origin.source}-${effects.length}`, ...draft, ...origin })
  }

  // ── for the whole battle ──
  const cardBonus = mapGet(frame.battleWideBonus, side) as Tagged | undefined
  if (cardBonus) {
    const bonus = stats(cardBonus)
    add(
      { kind: 'buff', ...bonus },
      eventCardWith(
        catalog,
        (ability) =>
          ability.kind === 'GrantsBattleWideBonus' &&
          num(ability.attackBonus) === bonus.attack &&
          num(ability.healthBonus) === bonus.health,
      ),
    )
  }
  const guard: Draft = {
    kind: 'buff',
    attack: 0,
    health: GUARD_TOKEN_HEALTH,
    label: statLabel(0, GUARD_TOKEN_HEALTH),
    // `DEF-BW-060`
    note: 'not added to another health bonus, the higher one counts',
  }
  if (frame.guardTokenHealthBonus.includes(side)) {
    add(guard, { source: 'Guard token', guardToken: true })
  } else if (
    // Only the defender may spend one, only now, and not on top of another health bonus.
    side === 'DEFENDER' &&
    frame.step === 'START_OF_BATTLE_ABILITIES' &&
    !num(cardBonus?.healthBonus) &&
    (wire.state.guardTokens ?? []).some(
      ({ value: token }) =>
        token.id.owner === own.player.id &&
        token.planet === frame.planet &&
        token.areaIndex === frame.areaIndex,
    )
  ) {
    add({ ...guard, when: 'if it is used now' }, { source: 'Guard token', guardToken: true })
  }
  const heroBonus = mapGet(frame.heroBattleWideBonus, side) as Tagged | undefined
  if (heroBonus) {
    const hero = (catalog.raw.leadershipCards ?? []).find(
      (card) =>
        card.faction === own.player.faction &&
        card.effects.some((effect) =>
          tagged(effect.abilities).some((ability) => ability.kind === 'GrantsBattleWideBonus'),
        ),
    )
    add(
      { kind: 'buff', ...stats(heroBonus) },
      hero
        ? {
            source: hero.printedName,
            card: cardId(uiLeadershipCardId(hero.id.faction, hero.id.stage, hero.id.index)),
          }
        : { source: 'Hero' },
    )
  }
  const special = side === 'ATTACKER' ? specialOrderSource(wire, frame, catalog) : null
  if (special) add({ kind: 'buff', attack: 1, health: 0, label: '+1 attack' }, { source: special })
  if (frame.battleWideDetector.includes(side)) {
    add({ kind: 'buff', label: 'Detector' }, battleWideDetectorCard(own))
  }
  const strategy = activeStrategy(wire, own)
  const drawEffect =
    side === 'ATTACKER'
      ? 'GrantsBonusCombatCardDrawWhenStartingBattle'
      : 'GrantsBonusCombatCardDrawWhenBattledAgainst'
  for (const effect of strategy?.effects ?? []) {
    if (effect.kind !== drawEffect) continue
    const cards = num(effect.amount)
    add({ kind: 'buff', label: `+${cards} ${cards === 1 ? 'card' : 'cards'}` }, eventCard(strategy))
  }
  if (frame.mustPlayCardsFirstFaceUp === side) {
    add(
      { kind: 'debuff', label: 'Cards face up', note: 'and placed before the enemy\u2019s' },
      eventCardWith(catalog, (ability) => ability.kind === 'ForcesOpponentCardsFirstFaceUp'),
    )
  }

  // ── cards in play, modules and heroes ──
  for (const { origin, abilities } of standingAbilities(wire, own)) {
    for (const ability of abilities) {
      const draft = ownAbility(own, ability)
      add(
        draft && ability.hero ? { ...draft, when: `for ${ability.hero as string}` } : draft,
        origin,
      )
    }
  }
  // Parasite works for the defender only.
  if (side === 'ATTACKER') {
    for (const { origin, abilities } of standingAbilities(wire, enemy)) {
      for (const ability of abilities) {
        if (ability.kind !== 'ForcesOpponentCardsFaceUpIfUnitPresent') continue
        const name = namedUnits(enemy, ability.requiredUnit)
        if (name) add({ kind: 'debuff', label: 'Cards face up', when: `against ${name}` }, origin)
      }
    }
  }
  return effects
}
