/**
 * The two Inventory-tile annotations (Iteration 6, Stream J4, doc `.../iteration6/
 * 12-inventory-overlay.md` §5) — a shared, presentational pair meant for every Inventory page:
 *
 *  - `<CostReadout>` — `<mineralIcon><cost> | <gasIcon><cost>`, built from the same small resource
 *    icons the Staging area's own readout already uses (`crystal-blank.png`/`gas-blank.png`) and
 *    the pinned CSS accent vars (`--resource-crystal-accent`/`--resource-gas-accent`) — doc 12
 *    §5.1 is explicit both are reuses, never new literals.
 *  - `<InPlayCount>` — the `<inPlay>/<total>` pair `hud/build/inPlayCount.ts` derives. Renders
 *    NOTHING (not a `0/0` or any other placeholder) when that derivation returns `undefined` —
 *    the honesty rule doc 12 §5.2 and this milestone's brief both require: a total the catalog
 *    doesn't carry, or in-play data the current mode never projected (mock — doc 12 §8), must
 *    read as absent, never as a wrong number.
 *
 * **It IS now the one shared readout, everywhere.** This paragraph used to say the opposite, and the
 * history is worth keeping because it explains a split a reader would otherwise find puzzling: doc
 * 12 §5.1 asked for one icon-based implementation *"used by all three pages"*, and Stream J4 could
 * not deliver it — `BuildingModal.technology.test.tsx`/`BuildingModal.cardFundedTechnology.test.tsx`
 * already pinned the Technology and card-funded pages' cost readout to the OLD glyph text verbatim
 * (`'1◆ 0▲'` via `.build-purchase-tile__cost`), and that milestone's bar forbade editing a
 * pre-existing test. So a private `LegacyCostReadout` survived in `BuildingModal.tsx`, scoped to
 * exactly those two pages, and the inconsistency was RECORDED (here, doc 13 §13.22,
 * `10-known-limitations.md`) rather than left to be discovered.
 *
 * It was discovered anyway — by the maintainer, from the running app: *"the Research Technology
 * Inventory UI ... still uses the old icons for technology card cost — we should unify this so it
 * uses the same system / layout as when opening the inventory manually."* Both pages now use this
 * component, `LegacyCostReadout` is deleted, and the two suites were updated to read the icon items
 * and reformat them into the identical `1◆ 0▲` strings they already asserted — so the pricing
 * claims those tests make are provably unchanged, and only the readout moved.
 *
 * Neither component is a legality check. Nothing here compares `inPlay` to `total`, or reads
 * `legal`, to decide whether anything may be dragged/submitted — see `inPlayCount.ts`'s own header
 * for the full "projection readout, not a rulebook" contract this is the render half of.
 */
import type { ResourceCost } from '../../engine/types'
import { RESOURCE_LABEL } from '../common/resourceLabels'
import type { InPlayTotal } from './inPlayCount'

const CRYSTAL_ICON = '/assets/resources/crystal-blank.png'
const GAS_ICON = '/assets/resources/gas-blank.png'

/** `<mineralIcon><cost> | <gasIcon><cost>` — see this file's header. */
export function CostReadout({ cost }: { cost: ResourceCost }) {
  return (
    <span className="inventory-readout__cost">
      <span
        className="inventory-readout__cost-item inventory-readout__cost-item--crystal"
        title={`${RESOURCE_LABEL.crystal} ${cost.crystal}`}
      >
        <img className="inventory-readout__cost-icon" src={CRYSTAL_ICON} alt="" draggable={false} />
        {cost.crystal}
      </span>
      <span
        className="inventory-readout__cost-item inventory-readout__cost-item--gas"
        title={`${RESOURCE_LABEL.gas} ${cost.gas}`}
      >
        <img className="inventory-readout__cost-icon" src={GAS_ICON} alt="" draggable={false} />
        {cost.gas}
      </span>
    </span>
  )
}

/** `<inPlay>/<total>` — renders nothing when `count` is `undefined` (see this file's header). */
export function InPlayCount({ count }: { count: InPlayTotal | undefined }) {
  if (!count) return null
  return (
    <span className="inventory-readout__inplay">
      {count.inPlay}/{count.total}
    </span>
  )
}
