export function conquestPointTokenStagingHint(owed: number | null): string {
  const what = owed && owed > 1 ? `your ${owed} conquest point tokens` : 'your conquest point token'
  return `Place ${what}. Drag one onto a lit area, or tap the area.`
}

export function defendOrderTitle(planetName: string): string {
  return `Defend ${planetName}`
}

export const DEFEND_ORDER_HINT = 'Drag the token onto the area you want to defend.'

/** While units can still move in. "Done" places the guard token. */
export const DEFEND_MOVE_UNITS_HINT =
  'Drag units into the lit area, then press Done. The guard token goes there on its own.'
