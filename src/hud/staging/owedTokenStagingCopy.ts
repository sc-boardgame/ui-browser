/**
 * The owed-token staging tiles' instructions — their own module so the component files export only
 * components (fast refresh) and the tests read the SAME strings the components render (the
 * convention `hud/installation/installationStagingCopy.ts` follows).
 */

export function conquestPointTokenStagingHint(owed: number | null): string {
  const what = owed && owed > 1 ? `your ${owed} special conquest-point tokens` : 'your special conquest-point token'
  return `Tactical Mastery — place ${what}: drag one onto a highlighted area (one that provides no conquest points yet), or tap one.`
}

/** The Defend token, once the planet-click chooser picked the Defend order for `planetName`. */
export function defendOrderStagingHint(planetName: string): string {
  return `Defend order on ${planetName}: drag this token onto the area to defend.`
}

/** While the viewer's Defend order is open and units can still move in (`MoveUnitForDefend`/
 *  `TransportUnitForDefend`); "Done" is `PassDefendMoveUnits`, which places the guard token. */
export function defendMoveUnitsStagingHint(planetName: string): string {
  return `Defend order on ${planetName}: drag units into the highlighted area, then press Done. The guard token goes there automatically.`
}
