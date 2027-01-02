/** Whether an order counts as a special (golden) one, the way the engine's `SpecialOrderQuery`
 *  decides it. The wire only says which orders have a golden token. */
import { topFrame, unitArea } from 'sc-console/core'
import type { CatalogIndex, ExecutionFrame, OrderId, PlayerView } from 'sc-console/core'

export type SpecialOrderSource = 'ORDER' | 'STRATEGIC_AREA'

/** `SpecialOrderQuery.executesAsSpecial`: what makes `order` special on `planet`, or null. */
export function specialOrderSource(
  wire: PlayerView,
  order: OrderId,
  planet: string,
  catalog: CatalogIndex | undefined,
): SpecialOrderSource | null {
  if (order.special) return 'ORDER'
  // `SPO-BW-037`: every order on a planet where its owner controls the strategic area.
  const holdsStrategicArea = (catalog?.planet(planet)?.areas ?? []).some(
    (area, index) => area.strategic && controlsArea(wire, order.owner, planet, index),
  )
  if (holdsStrategicArea) return 'STRATEGIC_AREA'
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
  return promoted ? 'ORDER' : null
}

/** The same for the order being carried out right now; null when there is none. */
export function openOrderSpecialSource(
  wire: PlayerView,
  catalog: CatalogIndex | undefined,
): SpecialOrderSource | null {
  const frame = topFrame(wire)
  switch (frame?.['@kind']) {
    case 'BuildFrame':
    case 'MobilizeFrame':
    case 'ResearchFrame':
      return specialOrderSource(wire, frame.order, frame.planet, catalog)
    default:
      return null
  }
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
