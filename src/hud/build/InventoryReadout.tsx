/**
 * The two Inventory-tile annotations — a shared, presentational pair meant for every Inventory
 * page.
 */
import type { ResourceCost } from '../../engine/types'
import { RESOURCE_ICON_ART } from '../left/playerCardArt'
import { RESOURCE_LABEL } from '../common/resourceLabels'
import type { InPlayTotal } from './inPlayCount'

/** `<mineralIcon><cost> | <gasIcon><cost>`. */
export function CostReadout({ cost }: { cost: ResourceCost }) {
  return (
    <span className="inventory-readout__cost">
      {(['crystal', 'gas'] as const)
        .filter((type) => cost[type] > 0)
        .map((type) => (
          <span
            key={type}
            className={`inventory-readout__cost-item inventory-readout__cost-item--${type}`}
            title={`${RESOURCE_LABEL[type]} ${cost[type]}`}
          >
            <img
              className="inventory-readout__cost-icon"
              src={RESOURCE_ICON_ART[type]}
              alt=""
              draggable={false}
            />
            {cost[type]}
          </span>
        ))}
      {cost.crystal + cost.gas === 0 && <span className="inventory-readout__cost-item">Free</span>}
    </span>
  )
}

/** `<inPlay>/<total>` — renders nothing when `count` is `undefined`. */
export function InPlayCount({ count }: { count: InPlayTotal | undefined }) {
  if (!count) return null
  return (
    <span className="inventory-readout__inplay" title={`${count.inPlay} of ${count.total} in play`}>
      {count.inPlay}/{count.total}
    </span>
  )
}
