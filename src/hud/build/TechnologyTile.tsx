/**
 * One draggable source tile on the overlay's Technology page (Iteration 6, Stream H2 — doc
 * `.../iteration6/10-technology-purchase.md` §3.3). Same drag-source contract as `ImageTile`/
 * `ModelTile` — a pointer-down anywhere on the tile starts a `target: 'toStaging'` free-placement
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
 *
 * **Iteration 6, Stream J6 (doc `.../iteration6/12-inventory-overlay.md` §7)**: gained an optional
 * `locked`/`hint` pair, additive and defaulting to `false`/unset so every pre-J6 call site
 * (`TechnologyPage`, `CardFundedTechnologyPage`) renders byte-identically — the exact `ModelTile`
 * precedent from Stream J3 (doc 12 §3.3): a locked tile has no pointer handler at all (not a
 * disabled one), is `aria-disabled` and out of the tab order, and reuses the SAME
 * `.build-model-tile--locked`/`.build-model-tile__hint` CSS `ModelTile` already established rather
 * than a second visual language for "nothing to do here." The Inventory's own two locked cases —
 * an already-owned technology (nothing left to buy) and one this player doesn't hold at all (never
 * offered by any command) — both use it; see `hud/build/technologyInventory.ts`'s
 * `technologyRosterDraggability` for the only place that decision is made.
 */
import type { PointerEvent as ReactPointerEvent } from 'react'
import type { CardId } from '../../engine/types'
import { factionFromHeroArt } from '../../state/factions'
import { useGameStore } from '../../state/gameStore'
import { useUiStore } from '../../state/uiStore'
import { scaledPx, useUiScale } from '../../state/uiScale'
import { Card } from '../common/Card'
import { useBuildDrag } from './buildDragApi'
import { LockHint } from './LockHint'
import { onEnter } from '../common/pressable'
import { ownTechnologyCardId } from './ownTechnologyCard'
import { useHoldToDragPress } from '../common/dnd/useHoldToDragPress'

/** Preview width for a technology tile, in px, AT `--ui-scale: 1`. Sized to sit in the same
 *  `build-modal__unit-grid` the buildings/modules tiles use without a second grid geometry.
 *
 *  [live device defect — *"all tiles ... in the inventory ui appear very stretched vertically and
 *  thin horizontally"*] Multiplied by the live scale at the point of use below. `<Card>` takes a
 *  plain px NUMBER and derives its height from `CARD_ASPECT`, so it cannot read a CSS var — this is
 *  the `scaledPx()` half of doc 03 §2.5's TypeScript mirror, the same treatment `cardSizes.ts`'s
 *  constants and `ResourceModal.tsx`'s `DETAIL_CARD_WIDTH_PX` already get. Unscaled, this tile
 *  rendered 92×142px inside a `--cards` grid track that M8 had already scaled down to 65.7px at
 *  852×393 and 50px at 393×852: the card overhung its own track by ~40% and was, in absolute terms,
 *  the largest thing in a panel 356px wide. `scaledPx` rounds (`Math.round(92 * 1) === 92`), so at
 *  every desktop viewport this is still exactly 92 — hazard H8. */
const TECHNOLOGY_CARD_WIDTH = 92

export function TechnologyTile({
  techName,
  color,
  locked = false,
  hint,
  cardId,
  technologyCardId,
}: {
  /** The `techName` the offering `legal` `PurchaseTechnology` carried — carried VERBATIM into the
   *  cart and back out to `matchPurchaseTechnology` at submit time. */
  techName: string
  color: string
  /** [J6, doc 12 §7] Structurally non-interactive — greyed and not a drag source. Defaults to
   *  `false`, so every pre-J6 call site is unchanged. */
  locked?: boolean
  /** [J6, doc 12 §7] The printed reason a LOCKED tile is locked (e.g. "Already in your play
   *  area"). Ignored when `locked` is false. */
  hint?: string
  /**
   * [J6, doc 12 §7.2] The EXACT `CardId` to render, when the caller already has one — the
   * Inventory Technology page always does, because it reads real `CardId`s straight off
   * `LocalPlayerState.technologyDeck`/`playAreaTechnologies` (`hud/build/technologyInventory.ts`'s
   * `buildTechnologyInventoryRoster` — see its header for why it no longer reads any faction-pool
   * catalog field).
   * Overrides the name-based `Catalog.technologyCardIds` lookup below, and MUST: that lookup picks
   * the LOWEST `CardId` sharing a name (doc 10 §5.1's display-only bridge), which is the WRONG
   * card face for a caller that owns the OTHER same-named design — the exact `Cloaking Field`
   * two-designs trap doc 13 §2 is about. `TechnologyPage`/`CardFundedTechnologyPage` never pass
   * this (they only ever have a bare `techName` from `legal`, never a specific owned `CardId`), so
   * they are unaffected and keep resolving by name exactly as before.
   */
  cardId?: CardId
  /**
   * [post-iteration-6] The EXACT `CardId` to carry along with the DRAG, so a technology staged
   * from this tile can be priced by its own printed cost when no `legal` offer exists to price it
   * (the reported "technology cards do not seem to have their correct cost when placed into the
   * staging area"). Deliberately a separate prop from `cardId` above even though the Inventory
   * passes the same value to both: `cardId` decides which FACE to render and is a display concern,
   * this one decides which COST applies and is a cart concern. A caller that only has a `techName`
   * (`TechnologyPage`/`CardFundedTechnologyPage`) passes neither, and its staged technology keeps
   * pricing from the offered command's own payment exactly as before.
   */
  technologyCardId?: CardId
}) {
  const { startDrag, addToStaging } = useBuildDrag()
  const uiScale = useUiScale()
  // [reported live: a Queen of Blades player saw the Overmind's card face] An explicit `cardId`
  // (the Inventory page always has one) wins; otherwise resolve the bare `techName` within the
  // VIEWER'S OWN faction pool, falling back to the global `technologyCardIds` bridge only when
  // that can't answer. Reading that bridge directly — what this line used to do — returns the
  // lowest id sharing the name across the whole catalog, i.e. the other leader of the same race,
  // which now means the other leader's ART. See `ownTechnologyCard.ts`'s header.
  const faction = useGameStore((s) => {
    const me = s.players.find((p) => p.id === s.localPlayerId)
    return me ? factionFromHeroArt(me.heroArt) : undefined
  })
  const catalog = useGameStore((s) => s.catalog)
  const cardIdForTech: CardId | undefined = cardId ?? ownTechnologyCardId(techName, faction, catalog)

  const payload = {
    kind: 'technology',
    technologyId: techName,
    technologyCardId,
    label: techName,
    color,
    target: 'toStaging',
  } as const
  // [live device defect — the report names THIS page: "in the inventory on the technology page,
  // scrolling is very difficult … if the swipe starts on a card, drag and drop is automatically
  // activated".] On a finger, the drag now waits for a hold AND THEN a move; a plain swipe scrolls
  // the Inventory instead. A mouse press calls straight through, unchanged.
  //
  // ⚠ This is the ONLY tile wired to that hook, by maintainer instruction ("we only want this
  // longer hold ... on the technology card page") — `ModelTile`/`ImageTile` still start their drag
  // on contact. `.build-model-tile--card` carries the matching `touch-action` relaxation for the
  // same reason and with the same scope; the two must stay wired together or scoped back together.
  //
  // The hold/move split is itself a second live report — "drag and drop should only begin after
  // moving the finger away from the card it was holding on - otherwise it conflicts with the hold
  // for prominent preview". The `<Card>` below opens that preview on its own, shorter
  // `LONG_PRESS_MS` hold, so a stationary hold is now unambiguously the preview and the
  // `setEnlargedCardId(null)` here fires only once the finger actually moves — i.e. exactly when
  // the drag it competes with really starts, instead of ~100ms after the preview appeared.
  const beginDrag = useHoldToDragPress((at) => {
    // `<Card>`'s hover-enlarge portal is `pointer-events: auto` — useful while browsing, in the way
    // while dragging. Collapse it as the drag starts (the shared `enlargedCardId` slot, the same
    // field `<Card>` itself drives) rather than suppressing the enlarge entirely, so the
    // read-before-you-buy affordance survives.
    useUiStore.getState().setEnlargedCardId(null)
    startDrag(payload, at.clientX, at.clientY)
  })

  const onPointerDown = (e: ReactPointerEvent) => {
    e.preventDefault()
    beginDrag(e)
  }

  return (
    <div
      className={`build-model-tile build-model-tile--card${locked ? ' build-model-tile--locked' : ''}`}
      role="button"
      tabIndex={locked ? -1 : 0}
      aria-disabled={locked || undefined}
      aria-label={locked ? `${techName} — ${hint ?? 'not draggable'}`.trim() : `Add ${techName} to the staging`}
      title={locked ? (hint ? `${techName} — ${hint}` : techName) : techName}
      onPointerDown={locked ? undefined : onPointerDown}
      onKeyDown={locked ? undefined : onEnter(() => addToStaging?.(payload))}
    >
      <div className="build-model-tile__canvas build-model-tile__canvas--card">
        {cardIdForTech !== undefined ? (
          // [reported live] `enlargeAnchor="stagingBelow"`: every technology tile lives in the
          // right-hand Inventory panel, so the default top-of-viewport anchor threw the enlarged
          // card straight over the grid being browsed. It now lands in the free band left of and
          // below Staging, and is sized to it — see `hud/common/cardEnlargeAnchor.ts`.
          <Card
            id={cardIdForTech}
            width={scaledPx(TECHNOLOGY_CARD_WIDTH, uiScale)}
            enlargeAnchor="stagingBelow"
          />
        ) : (
          // No `CardId` for this design (mock mode, or a catalog that doesn't carry it). A named
          // box, never a guessed `<img>` — the same honest-absence shape `<Card>`'s own placeholder
          // face has, just without a `CardDef` to build it from.
          <span className="build-technology-tile__no-card">{techName}</span>
        )}
      </div>
      <span className="build-model-tile__label">{techName}</span>
      {/* [fix(hud): "requires X" text is hover-only] Same treatment as `ModelTile`/`ImageTile` —
          see either of their own comments on this block for the full rationale. */}
      {locked && hint && <LockHint hint={hint} />}
    </div>
  )
}
