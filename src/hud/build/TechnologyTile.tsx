/**
 * One draggable source tile on the overlay's Technology page (Iteration 6, Stream H2 — doc
 * `.../iteration6/10-technology-purchase.md` §3.3). Same drag-source contract as `ImageTile`/
 * `ModelTile` — a pointer-down anywhere on the tile starts a `target: 'toParking'` free-placement
 * drag through `BuildDragContext`, no new drag controller — but the VISUAL is a real `<Card>`.
 *
 * ## Why `<Card>` and not `ImageTile` (doc 10 §3.3's recommendation, taken)
 *
 * A technology is a CARD, not a marker: unlike a building's cropped front face, its art is a whole
 * card image with the standard card aspect, and its rules text is the thing the player most needs
 * to read before spending on it. The hookup guide §1.5 is explicit — *"any card-shaped surface
 * reuses `<Card>` — do not build a second preview/enlarge/load path"* — and reusing it buys three
 * things this tile would otherwise have to reinvent:
 *
 *  1. **The honest-absence policy, for free.** This repo ships NO verified technology-card art yet
 *     (that manifest is doc 10 §8, a sibling stream), so every technology's `CardDef.art` is
 *     `undefined` today. `<Card>` answers that with its data-driven PLACEHOLDER FACE — the printed
 *     name on a card frame — and, crucially, *never enqueues an image load at all*. A hand-rolled
 *     `<img src={guessedPath}>` would render a broken image icon instead (hookup guide §1.4). A
 *     page of placeholder-faced technologies with correct names is a shippable increment; a page of
 *     broken image icons is not.
 *  2. **The art seam.** When the manifest lands it sets `art` on those same `CardDef`s
 *     (`projectCatalog.ts`'s existing `art` field — doc 10 §8.0 adds a `technologyCardArtById`
 *     sibling to `combatCardArtById` and merges it into the same lookup). **This component does not
 *     change at all when that happens**: `<Card>` starts rendering the real image because its
 *     `cardDef.art` became defined. That is the whole seam — there is no technology-art prop, path
 *     or fallback anywhere in `hud/**` to update.
 *  3. **Hover-enlarge**, so the player can actually read a technology they have never seen before
 *     committing resources to it — the same interaction every other card surface already has.
 *
 * ## Resolving the `CardId` — doc 10 §5.1's id-space bridge
 *
 * An offered `PurchaseTechnology` carries only a `techName` (a bare printed design NAME); `<Card>`
 * needs a `CardId`. `Catalog.technologyCardIds` is that bridge, scanned ONCE in `projectCatalog.ts`
 * (never per component — the Iteration-4 id-space postmortem is why). A name with no entry — mock
 * mode, or a catalog that doesn't carry the design — renders a plain named placeholder box here
 * rather than nothing, so the tile is still draggable and still says what it is.
 *
 * **No cost is rendered by this component.** The caller (`BuildingModal`'s `TechnologyPage`) owns
 * the `◆N ▲N` readout, exactly as it does for buildings/modules, and that number comes from the
 * offered command's own payment — see `live/technologyCost.ts`. **There is no discount affordance
 * here or anywhere else on this page**: `PurchaseTechnology` carries no `useSpecialDiscount` field
 * and `ResearchDecider` prices it with the no-discount overload, so `SPO-BG-060` simply does not
 * reach a technology purchase (doc 10 §5.0). Nothing in this file subtracts from a cost.
 */
import type { PointerEvent as ReactPointerEvent } from 'react'
import type { CardId } from '../../engine/types'
import { useGameStore } from '../../state/gameStore'
import { useUiStore } from '../../state/uiStore'
import { Card } from '../common/Card'
import { useBuildDrag } from './buildDragApi'

/** Preview width for a technology tile, in px. Sized to sit in the same `build-modal__unit-grid`
 *  the buildings/modules tiles use without a second grid geometry. */
const TECHNOLOGY_CARD_WIDTH = 92

export function TechnologyTile({
  techName,
  color,
}: {
  /** The `techName` the offering `legal` `PurchaseTechnology` carried — carried VERBATIM into the
   *  cart and back out to `matchPurchaseTechnology` at submit time. */
  techName: string
  color: string
}) {
  const { startDrag } = useBuildDrag()
  const cardIdForTech: CardId | undefined = useGameStore(
    (s) => s.catalog.technologyCardIds?.[techName],
  )

  const onPointerDown = (e: ReactPointerEvent) => {
    e.preventDefault()
    // `<Card>`'s hover-enlarge portal is `pointer-events: auto` and anchors near the top of the
    // viewport — useful while browsing, in the way while dragging. Collapse it as the drag starts
    // (the shared `enlargedCardId` slot, the same field `<Card>` itself drives) rather than
    // suppressing the enlarge entirely, so the read-before-you-buy affordance survives.
    useUiStore.getState().setEnlargedCardId(null)
    startDrag({ kind: 'technology', technologyId: techName, label: techName, color, target: 'toParking' }, e.clientX, e.clientY)
  }

  return (
    <div
      className="build-model-tile build-model-tile--card"
      role="button"
      tabIndex={0}
      aria-label={`Drag ${techName} into the parking space`}
      title={techName}
      onPointerDown={onPointerDown}
    >
      <div className="build-model-tile__canvas build-model-tile__canvas--card">
        {cardIdForTech !== undefined ? (
          <Card id={cardIdForTech} width={TECHNOLOGY_CARD_WIDTH} />
        ) : (
          // No `CardId` for this design (mock mode, or a catalog that doesn't carry it). A named
          // box, never a guessed `<img>` — the same honest-absence shape `<Card>`'s own placeholder
          // face has, just without a `CardDef` to build it from.
          <span className="build-technology-tile__no-card">{techName}</span>
        )}
      </div>
      <span className="build-model-tile__label">{techName}</span>
    </div>
  )
}
