/**
 * startOfBattleAbilities — the pure classifier behind the combat viewport's step-2 card surface
 * (`docs/agents/tasks/start-of-battle-abilities/PLAN.md` §2).
 *
 * ## What this replaces, and why it had to be built rather than fixed
 *
 * A maintainer report: *"in the combat ui [start-of-battle abilities] should be shown in the
 * buttonarea (which doesn't work, there are never options)"*. Measured before writing anything:
 * the defect is not a predicate slip, it is a **classification**. All four card-bearing step-2
 * commands sat in `commandBridge.ts`'s `CONSOLE_ONLY_BATTLE_COMMANDS`, so
 * `VIEWPORT_DRIVEN_BATTLE_COMMANDS` carried exactly one step-2 entry
 * (`PassStartOfBattleAbilities`) and `CombatCommands.tsx` rendered exactly one step-2 control
 * (Pass). There was never code that could show an ability. Worse, the fallback stall row that
 * would at least have named the feature was suppressed too: that bar drops every arm-2
 * (console-only) row whenever `combatHasDrivableAction()` is `true`, and at step 2 it always is,
 * because Pass is always legal for the awaited seat.
 *
 * ## The four commands, measured against `rulesEngine` HEAD (`LegalCommandGenerator.java`)
 *
 * | Command | Card field | Several candidates per card? |
 * |---|---|---|
 * | `UseStartOfBattleAbility` (`:1217`) | `ability: CardId` — a play-area Technology | yes: `paymentOptions` yields the canonical worker payment and, under `RES-BW-105`, a token-assisted one |
 * | `UseConsume` (`:1297`) | `ability: CardId` — a play-area Technology | yes: destroy a worker, or any own unit in the contested area |
 * | `UseEventCardStartOfBattleAbility` (`:1338`) | `card: EventCardId` — in the play area | no |
 * | `UseRetreatEventCard` (`:1368`) | `card: EventCardId` — in the play area | yes: one per destination area of the battle's planet — folded into ONE tile per card, the destination picked below it (ui-browser#97) |
 *
 * `PassStartOfBattleAbilities` (`:1396`) is deliberately NOT here: it names no card, so it has no
 * tile, and it keeps its own long-standing button in `CombatCommands.tsx`.
 *
 * **Not covered, and not silently:** `UseGuardToken` (`:585`), `UseHeroStartOfBattleAbility`
 * (`:612`) and `ChooseStartOfBattleForcedDestroyTarget` are absent from `ui-console`'s wire model
 * entirely — no `Command` variant, no `COMMAND_SPECS` entry, no `commandsArea.ts` exclusion — so
 * they cannot be matched or labelled from this repo at all, and neither is card-shaped (a token; a
 * unit). They keep surfacing through `undrivenBattleCommands`' arm 4, as an unrecognised type,
 * exactly as they do today.
 *
 * ## ONE TILE = ONE COMMAND
 *
 * The unit of this surface is a legal **command**, not a card. A Consume technology offering
 * *"destroy a worker"* and *"destroy Zergling a3"* renders as two tiles of the same card, each
 * captioned with the console's own `labelCommand` text. That is what lets the button area stay
 * Cancel/Confirm only (the maintainer's own constraint) with no sub-chooser anywhere, and it keeps
 * every submit **verbatim**: nothing in this repo composes a step-2 command, it only selects one
 * out of `legal`.
 *
 * Two rules keep that honest:
 *
 * 1. **Indistinguishable duplicates collapse.** Two candidates for the same card whose
 *    `labelCommand` text is identical are the same choice as far as any player can tell; the first
 *    is kept, and `legal`'s order is the engine's own (`paymentOptions` emits the canonical worker
 *    payment before the token-assisted one). In practice this is exactly the
 *    `UseStartOfBattleAbility` payment pair — `labelCommand` renders both as `use start-of-battle
 *    ability <name>`.
 *
 *    ⚠ **Recorded limitation**: this surface therefore always submits the canonical payment. Paying
 *    a start-of-battle ability with resource tokens stays a console-panel action (menu → Open
 *    Console). The alternative — summing each `PaymentWire` client-side to caption the two apart —
 *    would be this repo's first client-side payment derivation on a combat command, for a Brood
 *    War-only nicety, and `technologyCost.ts`'s own header records how narrow the conditions are
 *    under which such a sum is trustworthy at all.
 * 2. **A caption only where it disambiguates.** A card contributing exactly one tile gets
 *    `detail: null` — the card face already names it. A card contributing several gets each tile's
 *    own label.
 *
 * ## Purity, and the two id spaces
 *
 * Everything here is a pure function of `legal` plus a `LabelCtx`. Nothing reads a store, a frame,
 * `awaiting` or `step`: **an offer exists exactly when the server offers the command**, which is
 * this repo's standing "a presence check over `legal`, never a frame field" rule
 * (`useGrantedUnitOffers`'s own header states it for the sibling surface one phase over). Gating on
 * step/seat/mode is the caller's job (`liveGestures.combatStartOfBattleAbilities`).
 *
 * The two Technology commands carry a bare `CardId` (`ui-console/src/core/model/ids.ts` — a plain
 * number), which is the SAME number `Catalog.cards` is keyed by. The two Event-card commands carry
 * an `EventCardId`, which shares that map only under `projectCatalog.ts`'s namespacing offset — so
 * those two, and only those two, go through `uiEventCardId`. Getting this wrong renders a
 * confidently WRONG card face, which is why the mapping lives in one place and is asserted per
 * command type.
 */
import { findFrame, idKey, labelCommand } from 'sc-console/core'
import type {
  Command,
  LabelCtx,
  UnitId,
  UseConsume,
  UseEventCardStartOfBattleAbility,
  UseRetreatEventCard,
  UseStartOfBattleAbility,
} from 'sc-console/core'
import type { CardId } from '../engine/types'
import { cardId } from '../engine/types'
import { uiEventCardId } from './projection/projectCatalog'

/** The four command types this surface drives. Exported so `commandBridge.ts`'s allowlist and this
 *  module can never disagree about which types are card-shaped step-2 abilities. */
export const START_OF_BATTLE_ABILITY_COMMANDS: readonly string[] = [
  'UseStartOfBattleAbility',
  'UseConsume',
  'UseEventCardStartOfBattleAbility',
  'UseRetreatEventCard',
]

/** One tile of the card surface, with the command it will submit. Lives inside `live/**` — the
 *  `Command` is why. `hud/**` consumes {@link StartOfBattleAbilityCard} instead. */
export interface StartOfBattleOffer {
  /**
   * A stable, structural identity for this exact offer — the selection cursor's value.
   *
   * Derived from the command's own identifying fields (never from the array index, which shifts
   * whenever a reseed reorders or withdraws an offer, and never from the object identity, which a
   * reseed replaces wholesale). So a selection survives every reseed that still offers the same
   * thing, and is dropped by the component the moment it does not.
   */
  key: string
  /** The UI-space `CardId` to render with `<Card>` — namespaced for the two Event-card commands
   *  (see this module's header, "the two id spaces"). */
  cardId: CardId
  /** The console's own label for this offer, shown under the tile ONLY when its card contributes
   *  several distinct tiles; `null` otherwise. See the header's rule 2. */
  detail: string | null
  /** The server's own command, carried verbatim from `legal` — never rebuilt, never edited. For a
   *  Retreat card this is only the first destination's candidate; see {@link retreat}. */
  command: Command
  /** Retreat card only (ui-browser#97): every destination `legal` offers for this card, and the
   *  units that will move, so the PLAYER picks where to go and which units survive. `null` for the
   *  other three types. */
  retreat: RetreatCardChoice | null
}

/**
 * A Retreat card's open choice (ui-browser#97). The card used to contribute one tile PER
 * DESTINATION, each a bare card face with a small caption, so on a phone it read as "one card" and
 * a tap retreated to whichever area that tile happened to be. It is one tile now, and the
 * destination and the survivor order are chosen explicitly below the card before Confirm.
 */
export interface RetreatCardChoice {
  destinations: { areaIndex: number; label: string; command: UseRetreatEventCard }[]
  /** The units that move, in the engine's default survivor order (the first candidate's own). */
  units: { key: string; label: string; unit: UnitId }[]
}

/** The `sc-console/core`-FREE projection `hud/**` consumes — the same `hud/** → live/**` edge, and
 *  the same shape discipline, as `EventCardHand`/`UndrivenBattleCommand`. */
export interface StartOfBattleAbilityCard {
  key: string
  cardId: CardId
  detail: string | null
  /** Retreat card only: the destinations and units to choose between, as plain labels. */
  retreat: {
    destinations: { areaIndex: number; label: string }[]
    units: { key: string; label: string }[]
  } | null
}

/** Narrowing predicate for the four types, kept beside the list so neither can drift. */
function isAbilityCommand(
  c: Command,
): c is
  UseStartOfBattleAbility | UseConsume | UseEventCardStartOfBattleAbility | UseRetreatEventCard {
  return START_OF_BATTLE_ABILITY_COMMANDS.includes(c['@type'])
}

/**
 * The UI `CardId` a step-2 ability command names — the ONE place the two id spaces are joined.
 * `undefined` is unreachable for the four types above and exists so a future fifth type cannot
 * silently render someone else's card face.
 */
function uiCardIdOf(
  c: UseStartOfBattleAbility | UseConsume | UseEventCardStartOfBattleAbility | UseRetreatEventCard,
): CardId | undefined {
  switch (c['@type']) {
    // A play-area Technology: a bare `CardId`, already the key `Catalog.cards` uses.
    case 'UseStartOfBattleAbility':
    case 'UseConsume':
      return cardId(c.ability)
    // An Event card: shares `Catalog.cards` only under `projectCatalog.ts`'s offset.
    case 'UseEventCardStartOfBattleAbility':
    case 'UseRetreatEventCard':
      return cardId(uiEventCardId(c.card))
    default:
      return undefined
  }
}

/**
 * The structural key for one offer. `idKey` walks a wire value deterministically (sorted keys,
 * recursive), so a payment array, a `UnitId` record and a bare number all reduce to a stable
 * string without this module having to understand any of them — which is the point: the key must
 * not depend on interpreting a `payment`, whose wire shape this repo deliberately never reads.
 */
function offerKey(
  c: UseStartOfBattleAbility | UseConsume | UseEventCardStartOfBattleAbility | UseRetreatEventCard,
): string {
  switch (c['@type']) {
    case 'UseStartOfBattleAbility':
      return `UseStartOfBattleAbility|${c.ability}|${idKey(c.payment)}`
    case 'UseConsume':
      return `UseConsume|${c.ability}|${idKey(c.unitToDestroy)}`
    case 'UseEventCardStartOfBattleAbility':
      return `UseEventCardStartOfBattleAbility|${c.card}`
    default:
      // ONE tile per Retreat card, not per destination (ui-browser#97): the destination is chosen
      // below the card, so it is not part of the tile's identity.
      return `UseRetreatEventCard|${c.card}`
  }
}

const RESTRICTION_LABEL: Record<string, string> = {
  ANY: 'any units',
  GROUND_ONLY: 'ground units only',
  FLYING_ONLY: 'flying units only',
}

/** "Area 0 · any units · limit 3" — the printed area facts from the catalog, nothing derived. */
function retreatDestinationLabel(areaIndex: number, ctx: LabelCtx): string {
  const battle = ctx.view ? findFrame(ctx.view, 'BattleFrame') : undefined
  const area = battle ? ctx.catalog?.planet(battle.planet)?.areas?.[areaIndex] : undefined
  if (!area) return `Area ${areaIndex}`
  const restriction = RESTRICTION_LABEL[area.restriction] ?? area.restriction
  return `Area ${areaIndex} · ${restriction} · limit ${area.unitLimit}`
}

function retreatUnitLabel(u: UnitId, ctx: LabelCtx): string {
  return `${ctx.catalog ? ctx.catalog.unitName(u.type) : u.type} #${u.index}`
}

/**
 * The Retreat-card command a destination + survivor order names, or `undefined` when either no
 * longer matches what `legal` offers. The server's own candidate for that destination with ONLY
 * its `units` substituted — and only by a reordering of that candidate's own list, so nothing is
 * invented client-side.
 */
export function retreatCardCommand(
  choice: RetreatCardChoice,
  destAreaIndex: number | null,
  order: readonly string[] | null,
): UseRetreatEventCard | undefined {
  const dest = choice.destinations.find((d) => d.areaIndex === destAreaIndex)
  if (!dest) return undefined
  const byKey = new Map(dest.command.units.map((u) => [idKey(u), u] as const))
  const keys = order ?? [...byKey.keys()]
  if (keys.length !== byKey.size || new Set(keys).size !== keys.length) return undefined
  const units: UnitId[] = []
  for (const k of keys) {
    const u = byKey.get(k)
    if (!u) return undefined
    units.push(u)
  }
  return { ...dest.command, units }
}

/**
 * Every start-of-battle ability `legal` is currently offering, one tile per legal command, in
 * `legal`'s own order.
 *
 * Pure. An empty `legal` returns `[]` regardless of anything else, and a `legal` holding no
 * step-2 ability command does too — so the caller never has to pre-check the step.
 *
 * Three passes, each doing one thing (see the header for why each rule exists):
 *  1. collect the four types, mapping each to its UI card id and the console's own label;
 *  2. drop a later offer whose `(card, label)` is indistinguishable from one already kept;
 *  3. caption only the cards that ended up with several tiles.
 */
export function startOfBattleOffersFromLegal(
  legal: readonly Command[],
  ctx: LabelCtx,
): StartOfBattleOffer[] {
  interface Raw {
    key: string
    cardId: CardId
    label: string
    command: Command
    retreat: RetreatCardChoice | null
  }

  const seenKeys = new Set<string>()
  const seenCardAndLabel = new Set<string>()
  const raw: Raw[] = []

  for (const c of legal) {
    if (!isAbilityCommand(c)) continue
    const id = uiCardIdOf(c)
    if (id === undefined) continue
    const key = offerKey(c)
    if (c['@type'] === 'UseRetreatEventCard') {
      // Every destination of one Retreat card folds into that card's single tile.
      const existing = raw.find((r) => r.key === key)
      const destination = {
        areaIndex: c.destAreaIndex,
        label: retreatDestinationLabel(c.destAreaIndex, ctx),
        command: c,
      }
      if (existing?.retreat) {
        if (!existing.retreat.destinations.some((d) => d.areaIndex === c.destAreaIndex)) {
          existing.retreat.destinations.push(destination)
        }
        continue
      }
      seenKeys.add(key)
      raw.push({
        key,
        cardId: id,
        label: labelCommand(c, ctx),
        command: c,
        retreat: {
          destinations: [destination],
          units: (c.units ?? []).map((u) => ({
            key: idKey(u),
            label: retreatUnitLabel(u, ctx),
            unit: u,
          })),
        },
      })
      continue
    }
    // Two byte-identical offers of the same command (never expected from the engine, which
    // enumerates a distinct candidate space) collapse to one; the key is the identity.
    if (seenKeys.has(key)) continue
    const label = labelCommand(c, ctx)
    // Rule 1 — indistinguishable duplicates. See the header for the payment-pair case this covers.
    const shownAs = `${id}\n${label}`
    if (seenCardAndLabel.has(shownAs)) continue
    seenKeys.add(key)
    seenCardAndLabel.add(shownAs)
    raw.push({ key, cardId: id, label, command: c, retreat: null })
  }

  // Rule 2 — a caption only where the card contributes more than one tile.
  const tilesPerCard = new Map<CardId, number>()
  for (const r of raw) tilesPerCard.set(r.cardId, (tilesPerCard.get(r.cardId) ?? 0) + 1)

  return raw.map((r) => ({
    key: r.key,
    cardId: r.cardId,
    detail: (tilesPerCard.get(r.cardId) ?? 0) > 1 ? r.label : null,
    command: r.command,
    retreat: r.retreat,
  }))
}

/** The `hud/**`-facing projection of {@link startOfBattleOffersFromLegal}'s result — the command
 *  dropped, nothing else changed. Separate from the producer so exactly one function decides what
 *  a tile IS, and the boundary is a projection of that answer rather than a second derivation. */
export function projectStartOfBattleOffers(
  offers: readonly StartOfBattleOffer[],
): StartOfBattleAbilityCard[] {
  return offers.map(({ key, cardId: id, detail, retreat }) => ({
    key,
    cardId: id,
    detail,
    retreat: retreat
      ? {
          destinations: retreat.destinations.map(({ areaIndex, label }) => ({ areaIndex, label })),
          units: retreat.units.map(({ key: unitKey, label }) => ({ key: unitKey, label })),
        }
      : null,
  }))
}

/** The offer a selection key names, or `undefined` — the submit path's whole lookup. `undefined`
 *  is the ordinary "a reseed landed between render and click" case, never an error. */
export function offerByKey(
  offers: readonly StartOfBattleOffer[],
  key: string | null,
): StartOfBattleOffer | undefined {
  if (key === null) return undefined
  return offers.find((o) => o.key === key)
}
