import { describe, expect, it } from 'vitest'
import type { Command, EventCardResolution, ResourceCardId } from 'sc-console/core'
import { withResolutionPayment } from './commandBridge'
import { EMPTY_PAYMENT, paymentOf } from 'sc-console/core'

const cmd = (o: Record<string, unknown>): Command => o as unknown as Command
const AC = (areaIndex: number): ResourceCardId => ({ '@kind': 'AreaResourceCardId', planet: 'tarsonis', areaIndex })

/**
 * [Iteration 11, M6a] `withResolutionPayment`'s generalization off a bare `technologyId` — NEW
 * cases only, in a NEW file, precisely so `commandBridge.test.ts` never appears in this commit's
 * diff (`docs/agents/tasks/iteration11/05-testing.md` §2.7 — the generalization's whole acceptance
 * is that the pre-existing test file is unmodified). That file's `string`-locator cases already
 * pin the old behaviour, unedited.
 *
 * These cases exercise the general `(value) => boolean` predicate the locator now ALSO accepts —
 * the shape a sibling command's resolution kind (`PurchaseBuildingOrModuleChoice`, iteration 11
 * M6b, `docs/agents/tasks/iteration11/03-resolution-kinds/09-purchaseBuildingOrModule.md`) will
 * pass instead of a `technologyId` string. M6b's own matcher is out of scope here — this file only
 * proves the generalized `withResolutionPayment` can already address that resolution kind.
 */
describe('withResolutionPayment — the generalized predicate locator (iteration 11 M6a)', () => {
  /** One `PlayEventCard` offering to fund a `PurchaseBuildingOrModuleChoice`, alongside an
   *  unrelated resolution entry filed under the same card — the exact shape of the pre-existing
   *  "every other field survives verbatim" fixture, one resolution kind over. */
  const playCardFundingUpgrade = (card: number, upgradeId: string, workers: unknown[] = []): Command =>
    cmd({
      '@type': 'PlayEventCard',
      player: 'p1',
      cards: [card],
      resolutions: [
        { key: card, value: { '@kind': 'GainConquestPointChoice' } },
        {
          key: card,
          value: {
            '@kind': 'PurchaseBuildingOrModuleChoice',
            upgrade: { '@kind': 'Building', id: upgradeId },
            payment: paymentOf(workers as never),
          },
        },
      ],
    })

  const upgradeLocator =
    (upgradeId: string) =>
    (value: EventCardResolution): boolean =>
      value['@kind'] === 'PurchaseBuildingOrModuleChoice' &&
      value.upgrade['@kind'] === 'Building' &&
      value.upgrade.id === upgradeId

  it('substitutes exactly the entry the predicate names, carrying every other field verbatim', () => {
    const offered = playCardFundingUpgrade(7, 'shipyard', [{ key: AC(0), value: 1 }]) as unknown as Parameters<
      typeof withResolutionPayment
    >[0]

    const edited = withResolutionPayment(offered, 7, upgradeLocator('shipyard'), paymentOf([{ key: AC(3), value: 2 }]))

    expect(edited['@type']).toBe('PlayEventCard')
    expect(edited.cards).toEqual([7])
    // The unrelated resolution entry is untouched, and still first — same referential identity.
    expect(edited.resolutions[0]).toBe(offered.resolutions[0])
    expect(edited.resolutions[1]!.value).toEqual({
      '@kind': 'PurchaseBuildingOrModuleChoice',
      upgrade: { '@kind': 'Building', id: 'shipyard' },
      payment: paymentOf([{ key: AC(3), value: 2 }]),
    })
  })

  it('leaves the command untouched when the predicate matches nothing, rather than throwing', () => {
    const offered = playCardFundingUpgrade(7, 'shipyard') as unknown as Parameters<typeof withResolutionPayment>[0]
    expect(withResolutionPayment(offered, 7, upgradeLocator('drydock'), paymentOf([{ key: AC(0), value: 1 }]))).toEqual(offered)
    expect(withResolutionPayment(offered, 99, upgradeLocator('shipyard'), paymentOf([{ key: AC(0), value: 1 }]))).toEqual(
      offered,
    )
  })

  it('is disjoint from the pre-existing string (technology) locator — a building offer is never touched by it', () => {
    const offered = playCardFundingUpgrade(7, 'shipyard') as unknown as Parameters<typeof withResolutionPayment>[0]
    // The pre-existing `string` shape means "the PurchaseTechnologyChoice entry named this" — it
    // must not accidentally match a PurchaseBuildingOrModuleChoice entry filed under the same card,
    // even when the string happens to equal the upgrade id.
    expect(withResolutionPayment(offered, 7, 'shipyard', paymentOf([{ key: AC(0), value: 1 }]))).toEqual(offered)
  })

  it('does not mutate the offered command', () => {
    const offered = playCardFundingUpgrade(7, 'shipyard', [{ key: AC(0), value: 1 }]) as unknown as Parameters<
      typeof withResolutionPayment
    >[0]
    withResolutionPayment(offered, 7, upgradeLocator('shipyard'), EMPTY_PAYMENT)
    const value = offered.resolutions[1]!.value as { payment: unknown }
    expect(value.payment).toEqual(paymentOf([{ key: AC(0), value: 1 }]))
  })
})
