export function conquestPointTokenStagingHint(owed: number | null): string {
  const what = owed && owed > 1 ? `your ${owed} conquest point tokens` : 'your conquest point token'
  return `Place ${what}. Drag to a lit area, or tap it.`
}

export function defendOrderTitle(planetName: string): string {
  return `Defend ${planetName}`
}

export const DEFEND_ORDER_HINT = 'Drag the token to an area.'

/** While units can still move in. "Done" places the guard token. */
export const DEFEND_MOVE_UNITS_HINT =
  'Drag units to the lit area, then Done. The guard token follows.'
