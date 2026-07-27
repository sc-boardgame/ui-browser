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
 * **Not a full promotion/replacement of `BuildingModal.tsx`'s OWN private `CostReadout`.** Doc 12
 * §5.1 asks for one shared, icon-based implementation "used by all three pages" — but
 * `BuildingModal.technology.test.tsx`/`BuildingModal.cardFundedTechnology.test.tsx` are PRE-
 * EXISTING and pin the Technology/card-funded pages' cost readout to the OLD glyph text verbatim
 * (`el.textContent` asserted as `'1◆ 0▲'` etc., via the `.build-purchase-tile__cost` class) —
 * this milestone's own bar forbids editing a pre-existing test. So THIS component is the one used
 * by every NEW/newly-wired consumer (the Buildings/Modules/Base page's module and base tiles here,
 * and the seam left for Inventory page 1's unit tiles) — the private glyph version stays, scoped
 * to exactly the two pinned Technology pages, until either test is revisited by a later milestone
 * that's allowed to touch it. Recorded rather than silently left inconsistent — see doc
 * `.../ui-design/13-build-modal.md` §13.22 and `10-known-limitations.md`.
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
