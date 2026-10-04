/**
 * startOfBattleAbilities.test.ts — the pure core of the combat viewport's step-2 card surface
 * (`docs/agents/tasks/start-of-battle-abilities/PLAN.md` §3, item 1).
 *
 * What this file proves:
 *  - all four card-bearing step-2 command types produce a tile, and each maps to the RIGHT UI
 *    `CardId` — including the `uiEventCardId` namespacing that applies to the two Event-card
 *    commands and must NOT apply to the two Technology ones (getting this wrong renders a
 *    confidently wrong card face, which is why it is asserted per type);
 *  - nothing else in `legal` produces a tile — `PassStartOfBattleAbilities` included, since it
 *    names no card and keeps its own button;
 *  - keys are structural, stable across a reseed that re-offers the same thing, and distinct
 *    between two options of the same card;
 *  - indistinguishable duplicates collapse (the `UseStartOfBattleAbility` payment pair), and the
 *    FIRST — the engine's canonical worker payment — is what survives;
 *  - a caption appears only for a card that ended up with several tiles;
 *  - `legal`'s own order is preserved, and an empty/irrelevant `legal` gives `[]`.
 *
 * `labelCommand` is the REAL one from `sc-console/core` — the labels asserted below are the
 * console's own strings, not this test's inventions, so a wording change upstream fails here rather
 * than shipping a caption nobody wrote.
 */
import { describe, expect, it } from 'vitest'
import type { Command, LabelCtx } from 'sc-console/core'
import {
  offerByKey,
  projectStartOfBattleOffers,
  retreatCardCommand,
  startOfBattleOffersFromLegal,
  START_OF_BATTLE_ABILITY_COMMANDS,
} from './startOfBattleAbilities'
import { EVENT_CARD_ID_OFFSET, uiEventCardId } from './projection/projectCatalog'

const ORDER = { owner: 'p1', type: 'MOBILIZE' as const, special: false, index: 0 }

/** Wire commands are structural; the tests build them literally so nothing is smuggled in from a
 *  fixture that could quietly change shape. */
const cmd = (o: Record<string, unknown>): Command => o as unknown as Command

const unit = (type: string, index: number) => ({ owner: 'p1', type, index })

/** No catalog and no view — `labelCommand` degrades to naming ids rather than printed names, which
 *  is exactly what a client that has not loaded a catalog sees, and is enough to tell two options
 *  of the same card apart (which is all a caption is for). Individual tests that care about a
 *  printed name pass their own ctx. */
const BARE_CTX: LabelCtx = {}

const useAbility = (ability: number, payment: unknown = []) =>
  cmd({ '@type': 'UseStartOfBattleAbility', player: 'p1', order: ORDER, ability, payment })

const useConsume = (ability: number, unitToDestroy: unknown) =>
  cmd({ '@type': 'UseConsume', player: 'p1', order: ORDER, ability, unitToDestroy })

const useEventAbility = (card: number) =>
  cmd({ '@type': 'UseEventCardStartOfBattleAbility', player: 'p1', order: ORDER, card })

const RETREATING = [unit('zerg_hydralisk', 0), unit('zerg_hydralisk', 1)]

const useRetreatCard = (card: number, destAreaIndex: number) =>
  cmd({
    '@type': 'UseRetreatEventCard',
    player: 'p1',
    order: ORDER,
    card,
    destAreaIndex,
    units: RETREATING,
  })

const PASS = cmd({ '@type': 'PassStartOfBattleAbilities', player: 'p1', order: ORDER })

describe('the four types, and only those four', () => {
  it('lists exactly the four card-bearing step-2 commands', () => {
    expect([...START_OF_BATTLE_ABILITY_COMMANDS].sort()).toEqual([
      'UseConsume',
      'UseEventCardStartOfBattleAbility',
      'UseRetreatEventCard',
      'UseStartOfBattleAbility',
    ])
  })

  it('an empty legal set produces no tiles', () => {
    expect(startOfBattleOffersFromLegal([], BARE_CTX)).toEqual([])
  })

  it('a legal set with no step-2 ability produces no tiles — Pass included', () => {
    const legal = [
      PASS,
      cmd({ '@type': 'ConfirmArrangement', player: 'p1', order: ORDER }),
      cmd({ '@type': 'ResolveSkirmish', player: 'p1', order: ORDER, skirmishIndex: 0 }),
    ]
    expect(startOfBattleOffersFromLegal(legal, BARE_CTX)).toEqual([])
  })

  it('produces one tile per legal ability command, in legal’s own order', () => {
    const legal = [PASS, useAbility(7), useEventAbility(12), useConsume(9, null)]
    const offers = startOfBattleOffersFromLegal(legal, BARE_CTX)
    expect(offers.map((o) => o.command)).toEqual([legal[1], legal[2], legal[3]])
  })
})

describe('the two id spaces — a Technology card id is bare, an Event card id is namespaced', () => {
  // ⚠ This is the assertion that stops the surface rendering someone else's card face. The two
  // Technology commands carry a `CardId` that IS the `Catalog.cards` key; the two Event-card ones
  // carry an `EventCardId` that shares that map only under `projectCatalog.ts`'s offset.
  it('UseStartOfBattleAbility keeps the bare CardId', () => {
    const [offer] = startOfBattleOffersFromLegal([useAbility(7)], BARE_CTX)
    expect(offer?.cardId).toBe(7)
  })

  it('UseConsume keeps the bare CardId', () => {
    const [offer] = startOfBattleOffersFromLegal([useConsume(9, null)], BARE_CTX)
    expect(offer?.cardId).toBe(9)
  })

  it('UseEventCardStartOfBattleAbility namespaces the EventCardId', () => {
    const [offer] = startOfBattleOffersFromLegal([useEventAbility(12)], BARE_CTX)
    expect(offer?.cardId).toBe(uiEventCardId(12))
    expect(offer?.cardId).toBe(12 + EVENT_CARD_ID_OFFSET)
  })

  it('UseRetreatEventCard namespaces the EventCardId', () => {
    const [offer] = startOfBattleOffersFromLegal([useRetreatCard(3, 1)], BARE_CTX)
    expect(offer?.cardId).toBe(uiEventCardId(3))
  })

  it('a technology id and an event card id with the SAME number never collide', () => {
    const offers = startOfBattleOffersFromLegal([useAbility(4), useEventAbility(4)], BARE_CTX)
    expect(offers).toHaveLength(2)
    expect(offers[0]!.cardId).not.toBe(offers[1]!.cardId)
  })
})

describe('keys are structural, stable and distinct', () => {
  it('the same offer re-issued by a later reseed keeps the same key', () => {
    const first = startOfBattleOffersFromLegal([useConsume(9, unit('terran_marine', 2))], BARE_CTX)
    // A reseed hands over freshly-parsed objects with no shared identity at all.
    const second = startOfBattleOffersFromLegal([useConsume(9, unit('terran_marine', 2))], BARE_CTX)
    expect(first[0]!.command).not.toBe(second[0]!.command)
    expect(second[0]!.key).toBe(first[0]!.key)
  })

  it('two Consume options of the SAME card get distinct keys', () => {
    const offers = startOfBattleOffersFromLegal(
      [useConsume(9, null), useConsume(9, unit('zerg_zergling', 1))],
      BARE_CTX,
    )
    expect(offers).toHaveLength(2)
    expect(offers[0]!.key).not.toBe(offers[1]!.key)
  })

  it('every retreat destination of the SAME card folds into ONE tile (ui-browser#97)', () => {
    const offers = startOfBattleOffersFromLegal(
      [useRetreatCard(3, 0), useRetreatCard(3, 2)],
      BARE_CTX,
    )
    expect(offers).toHaveLength(1)
    expect(offers[0]!.retreat?.destinations.map((d) => d.areaIndex)).toEqual([0, 2])
    expect(offers[0]!.retreat?.units.map((u) => u.unit)).toEqual(RETREATING)
  })

  it('two different Retreat cards stay two tiles', () => {
    const offers = startOfBattleOffersFromLegal(
      [useRetreatCard(3, 0), useRetreatCard(4, 0)],
      BARE_CTX,
    )
    expect(offers).toHaveLength(2)
    expect(offers[0]!.key).not.toBe(offers[1]!.key)
  })

  it('offerByKey finds the exact offer, and answers undefined for a stale or null key', () => {
    const offers = startOfBattleOffersFromLegal([useAbility(7), useEventAbility(12)], BARE_CTX)
    expect(offerByKey(offers, offers[1]!.key)).toBe(offers[1])
    expect(offerByKey(offers, 'gone')).toBeUndefined()
    expect(offerByKey(offers, null)).toBeUndefined()
  })
})

describe('indistinguishable duplicates collapse — the payment pair', () => {
  /**
   * `LegalCommandGenerator.paymentOptions` offers the canonical worker payment FIRST and the
   * token-assisted one second (`:3732-3737`), and `labelCommand` renders both as the identical
   * `use start-of-battle ability <name>`. Two tiles a player could not tell apart is a worse
   * surface than one; the first — the canonical payment — is what this keeps. The recorded cost
   * (paying with resource tokens stays a console action) is in the module header.
   */
  it('keeps one tile, and it is the FIRST candidate’s command', () => {
    const workerPayment = useAbility(7, [{ key: 101, value: 1 }])
    const tokenAssisted = useAbility(7, [])
    const offers = startOfBattleOffersFromLegal([workerPayment, tokenAssisted], BARE_CTX)
    expect(offers).toHaveLength(1)
    expect(offers[0]!.command).toBe(workerPayment)
  })

  it('and the surviving tile carries no caption — it is the card’s only one', () => {
    const offers = startOfBattleOffersFromLegal(
      [useAbility(7, [{ key: 101, value: 1 }]), useAbility(7, [])],
      BARE_CTX,
    )
    expect(offers[0]!.detail).toBeNull()
  })

  it('two DIFFERENT cards with the same label text are both kept', () => {
    // The dedupe is keyed on (card, label), never on the label alone — two distinct technologies
    // that happen to render the same way are two real choices.
    const offers = startOfBattleOffersFromLegal([useAbility(7), useAbility(8)], BARE_CTX)
    expect(offers).toHaveLength(2)
  })

  it('a byte-identical duplicate of one command collapses too', () => {
    const offers = startOfBattleOffersFromLegal(
      [useEventAbility(12), useEventAbility(12)],
      BARE_CTX,
    )
    expect(offers).toHaveLength(1)
  })
})

describe('captions appear only where they disambiguate', () => {
  it('a card contributing one tile gets no caption', () => {
    const offers = startOfBattleOffersFromLegal([useEventAbility(12)], BARE_CTX)
    expect(offers[0]!.detail).toBeNull()
  })

  it('a card contributing several tiles captions each with the console’s own label', () => {
    const offers = startOfBattleOffersFromLegal(
      [useConsume(9, null), useConsume(9, unit('zerg_drone', 4))],
      BARE_CTX,
    )
    expect(offers.map((o) => o.detail)).toEqual([
      'use Consume, destroying a worker',
      'use Consume, destroying zerg_drone #4',
    ])
  })

  it('captioning is per CARD, not global — a single-tile card beside a multi-tile one stays bare', () => {
    const offers = startOfBattleOffersFromLegal(
      [useConsume(9, null), useConsume(9, unit('zerg_drone', 4)), useEventAbility(12)],
      BARE_CTX,
    )
    expect(offers.map((o) => o.detail === null)).toEqual([false, false, true])
  })
})

describe('the hud-facing projection', () => {
  it('drops the command and changes nothing else', () => {
    const offers = startOfBattleOffersFromLegal(
      [useConsume(9, null), useConsume(9, unit('zerg_drone', 4))],
      BARE_CTX,
    )
    expect(projectStartOfBattleOffers(offers)).toEqual(
      offers.map((o) => ({ key: o.key, cardId: o.cardId, detail: o.detail, retreat: null })),
    )
    for (const projected of projectStartOfBattleOffers(offers)) {
      expect('command' in projected).toBe(false)
    }
  })
})

describe('the Retreat card choice (ui-browser#97)', () => {
  const offers = startOfBattleOffersFromLegal(
    [useRetreatCard(3, 0), useRetreatCard(3, 2)],
    BARE_CTX,
  )
  const retreat = offers[0]!.retreat!

  it('sends nothing until a destination is picked', () => {
    expect(retreatCardCommand(retreat, null, null)).toBeUndefined()
  })

  it('sends the picked destination with the default order', () => {
    expect(retreatCardCommand(retreat, 2, null)).toEqual(useRetreatCard(3, 2))
  })

  it("sends the player's own survivor order, reordering only the server's own units", () => {
    const reversed = [...retreat.units].reverse().map((u) => u.key)
    expect(retreatCardCommand(retreat, 0, reversed)?.units).toEqual([...RETREATING].reverse())
  })

  it('refuses a destination the server did not offer, or an order naming other units', () => {
    expect(retreatCardCommand(retreat, 1, null)).toBeUndefined()
    expect(retreatCardCommand(retreat, 0, [retreat.units[0]!.key])).toBeUndefined()
  })

  it('projects destinations and units as plain labels for hud/**', () => {
    const [projected] = projectStartOfBattleOffers(offers)
    expect(projected!.retreat).toEqual({
      destinations: [
        { areaIndex: 0, label: 'Area 0' },
        { areaIndex: 2, label: 'Area 2' },
      ],
      units: retreat.units.map((u) => ({ key: u.key, label: u.label })),
    })
  })
})
