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

/**
 * How far a building is built: one square per level, filled up to the built one, and the level in
 * words. `next` is the level a tile offers ("Level 1 → 2"), whose picture and price it shows.
 */
export function BuildingLevel({ built, max, next }: { built: number; max: number; next?: number }) {
  const now = built > 0 ? `Level ${built}` : 'Not built'
  const spoken = built > 0 ? `Level ${built} of ${max}` : `Not built, ${max} levels`
  return (
    <span
      className="inventory-readout__level"
      role="img"
      title={spoken}
      aria-label={next === undefined ? spoken : `${spoken}. This is level ${next}.`}
    >
      <span className="inventory-readout__level-squares">
        {Array.from({ length: max }, (_unused, i) => (
          <span key={i} className={i < built ? 'inventory-readout__level-on' : undefined} />
        ))}
      </span>
      {built > 0 && next !== undefined ? `${now} → ${next}` : now}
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
