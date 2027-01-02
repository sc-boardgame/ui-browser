import type { CatalogIndex } from 'sc-console/core'

/** The printed numbers, for a server that doesn't send them yet. */
const PRINTED = {
  conquestPointsToWin: 15,
  conquestPointsToWinAgainstAldaris: 20,
  conquestPointsToWinInLargerGalaxy: 25,
  combatCardsDrawnDefending: 1,
  combatCardsDrawnDefendingProtoss: 3,
}

export type RuleNumbers = typeof PRINTED

/** Numbers the rulebook prints but no component does (`ruleNumbers`); custom rules may change them. */
export function ruleNumbersOf(catalog?: CatalogIndex): RuleNumbers {
  const sent = (catalog?.raw as { ruleNumbers?: Partial<RuleNumbers> } | undefined)?.ruleNumbers
  return { ...PRINTED, ...sent }
}
