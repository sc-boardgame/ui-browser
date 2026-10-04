/**
 * [Iteration 16] One player's overview card — the surface the maintainer designed in
 * `docs/agents/tasks/iteration16/playercard-design.png`, and the replacement for BOTH of the two
 * per-player surfaces that existed before it:
 *
 *   - `hud/left/PlayerOverviewCard.tsx` (deleted): the left rail's opponent card, which could only
 *     ever show a hero badge, a name and a conquest number, because those were the only per-player
 *     facts `PlayerSummary` carried. Everything else it drew — the four-swatch "unit strip" — was
 *     explicitly static decoration tied to no real data.
 *   - `hud/bottom/FactionPanel.tsx` (deleted): the bottom-left badge + leader name for the LOCAL
 *     player. Per the maintainer's follow-up ("for the local player, do the same thing in the
 *     bottom left corner, replace the currently existing hud faction panel"), the local player now
 *     gets this same card, in that same screen column, rendered by `<PlayerCard variant="local">`.
 *
 * One component serves both because the card's contents are identical for every seat: every number
 * on it is a PUBLIC wire fact (see `PlayerSummary`'s own doc block for the per-field redaction
 * argument), so an opponent's card is not a reduced version of your own — it is the same card.
 *
 * ## Layout
 *
 * The card is laid out in the design's own pixel space (`DESIGN_WIDTH_PX`, the reference PNG's
 * width) and scaled to whatever width it is given via CSS container queries: `PlayerCard.css` sets
 * `container-type: inline-size` on the root and expresses every internal dimension as a multiple of
 * `--pcu` ("one design pixel"), itself defined in `cqw`. That is a deliberate departure from this
 * codebase's usual `calc(Npx * var(--ui-scale))` idiom, and it is the reason the card can sit in a
 * `--rail-w`-wide rail AND in the bottom-left corner AND survive a maintainer changing `--rail-w`,
 * without a second set of numbers: `--ui-scale` already scales `--rail-w`, and the card scales to
 * the rail. See `PlayerCard.css`'s header for the full argument and the one hazard it carries
 * (small type does not get the `--ui-font-scale` floor doc 03 §2.3 gives the rest of the HUD).
 *
 * ## What is drawn where (the maintainer's spec, in order)
 *
 *   top-left     faction/hero icon            `PlayerSummary.heroArt`
 *   top-middle   conquest-point token + count `conquestPoints` over `CONQUEST_POINT_ART`
 *   top-right    orders left this round       `ordersRemaining` over the leader's own face-down
 *                                             order-token cap — PLANNING PHASE ONLY
 *   below icon   player name                  `name`
 *   chips row    workers / minerals / gas /   `workersAvailable`, `resources.crystal`,
 *                combat cards / event cards   `resources.gas`, `combatCardsInHand`,
 *                                             `eventCardsDrawn`
 *   modules row  one field per module space   `playerCardModel.ts`'s `moduleFields`
 *   right column buildings built              `playerCardModel.ts`'s `builtBuildings`, each tile
 *                                             hover-titled `"<name> (stage <level>)"`
 *
 * The minerals and gas chips each carry a small top-right corner badge — `depletionExtra`, "how
 * many more of this resource could theoretically be reached by force mining" (`RES-BG-070`). It is
 * rendered only when non-zero: a `+0` badge is noise, and an absent one is not a claim.
 *
 * ## Honest absence
 *
 * Every new `PlayerSummary` field is optional (older hand-built literals, and any view that predates
 * them). A field that is `undefined` renders as `—`, never as a fabricated `0` — the distinction
 * this codebase draws everywhere between "the view didn't carry it" and "it really is zero". The
 * orders badge is stricter still: it renders only during the Planning Phase, because
 * `ordersRemaining` has no meaning outside one.
 *
 * ## Not a control surface
 *
 * Nothing here is clickable and nothing here is a legality signal — it is a readout. Hover titles
 * are `title`/`aria-label` only. Camera focus on an opponent is still a planet click (the Scene
 * agent's code), exactly as it was for the card this replaces.
 */
import { useGameStore } from '../../state/gameStore'
import { factionColorFromHeroArt } from '../../state/factions'
import { leaderInitials } from '../common/initials'
import { usePhoneViewport } from '../common/usePhoneViewport'
import { cardBackArtFromHeroArt } from '../../state/cardBackArt'
import { RESOURCE_LABEL } from '../common/resourceLabels'
import type { PlayerSummary, ResourceType } from '../../engine/types'
import {
  CONQUEST_POINT_ART,
  EVENT_CARD_BACK_ART,
  RESOURCE_ICON_ART,
  orderTokenBackArtFromHeroArt,
  workerIconArtFromHeroArt,
} from './playerCardArt'
import { useBuildStore } from '../build/buildStore'
import { usePlayerCardStore } from '../../state/playerCardStore'
import { buildingRows, moduleFields, moduleSpaceLimitFor } from './playerCardModel'
import './PlayerCard.css'

/** The reference design's own width in px (`docs/agents/tasks/iteration16/playercard-design.png`).
 *  Not a rendered size — the card renders at whatever width its container gives it. This constant
 *  exists so the `--pcu` "one design pixel" unit in `PlayerCard.css` has a stated origin, and so a
 *  future redesign at a different reference width changes ONE number in each file rather than every
 *  dimension in the stylesheet. Kept in lockstep with `PlayerCard.css`'s own `--pcu` by
 *  `PlayerCard.test.ts`. */
export const DESIGN_WIDTH_PX = 490

/** The local card's `title`/hover sentence, since the card IS the Inventory trigger now. Carries the
 *  same three page names the deleted `InventoryButton`'s own label did — that wording was pinned
 *  byte-identical through two milestones, so it is preserved here rather than reinvented, with only
 *  the "press again to close" half added because the affordance is now a toggle. */
/** An opponent card's own `title`/hover sentence. Same "press again to close" shape as the local
 *  card's, because it is the same gesture with the same toggle semantics — only the surface it opens
 *  differs. */
export const LARGE_VIEW_TOGGLE_LABEL = 'Show this player\'s card in detail. Press again to close.'

export const INVENTORY_TOGGLE_LABEL =
  'Open the Inventory — browse Units, Buildings & Modules, and Technology. Press again to close.'

export interface PlayerCardProps {
  player: PlayerSummary
  /** Where this card is being rendered. The CONTENTS are identical for all three — only placement
   *  and, on a phone, how much of it fits:
   *   - `'rail'` (default) — an opponent's card in the left rail.
   *   - `'local'` — the viewer's own card in the bottom-left corner, where `FactionPanel` used to
   *     sit. Also the Inventory toggle (see `toggleInventory` below).
   *   - `'large'` — the enlarged view, centred over everything (`PlayerCardOverlay.tsx`). The one
   *     variant that keeps its buildings and modules on a phone, where the other two drop them for
   *     want of room; that is a `PlayerCard.css` rule, not a branch here. */
  variant?: 'rail' | 'local' | 'large'
}

/** A number that may legitimately be absent from the view. `undefined` renders as an em dash, never
 *  as `0` — see this file's "Honest absence" note. */
function statText(value: number | undefined): string {
  return value === undefined ? '—' : String(value)
}

/**
 * One icon with its count printed over it — the card's whole chip vocabulary.
 *
 * The icon is a plain `<img>`. It used to be a CSS background cropped out of the raw packed scan in
 * place, which put a black rectangle behind every token on a translucent panel (maintainer: *"the
 * conquest point, order, mineral and gas assets have black backgrounds — remove those"*). The crops
 * are now offline-processed, alpha-keyed PNGs — see `playerCardArt.ts`.
 *
 * `corner` / `leadingCorner` are the two optional small numbers a chip can carry outside its own
 * icon: force-mine headroom on the two resource chips (trailing, `+N`), and the unavailable-worker
 * count on the worker chip (leading). Both are omitted entirely when they have nothing to say.
 */
function StatChip({
  className,
  imageUrl,
  value,
  corner,
  leadingCorner,
  label,
}: {
  className: string
  imageUrl: string
  value: number | undefined
  corner?: number
  leadingCorner?: number
  label: string
}) {
  return (
    <div className={`player-card__chip ${className}`} title={label} aria-label={`${label}: ${statText(value)}`}>
      <img className="player-card__chip-art" src={imageUrl} alt="" draggable={false} />
      <span className="player-card__chip-value">{statText(value)}</span>
      {leadingCorner !== undefined && (
        <span className="player-card__chip-corner player-card__chip-corner--leading" aria-hidden="true">
          {leadingCorner}
        </span>
      )}
      {corner !== undefined && corner > 0 && (
        <span className="player-card__chip-corner" aria-hidden="true">
          +{corner}
        </span>
      )}
    </div>
  )
}

/** Minerals or gas: the same chip plus the force-mine corner badge, with the wording the rest of
 *  the HUD uses for the blue resource (`resourceLabels.ts` — "Minerals" to the player, `crystal` in
 *  the code, an already-settled deviation this card must not re-litigate). */
function ResourceChip({ type, player }: { type: ResourceType; player: PlayerSummary }) {
  const stat = player.resources?.[type]
  const label = RESOURCE_LABEL[type]
  return (
    <StatChip
      className={`player-card__chip--${type}`}
      imageUrl={RESOURCE_ICON_ART[type]}
      value={stat?.available}
      corner={stat?.depletionExtra}
      label={
        stat && stat.depletionExtra > 0
          ? `${label} available (up to ${stat.depletionExtra} more by force mining)`
          : `${label} available`
      }
    />
  )
}

export function PlayerCard({ player, variant = 'rail' }: PlayerCardProps) {
  const catalog = useGameStore((s) => s.catalog)
  const phase = useGameStore((s) => s.phase)

  const color = factionColorFromHeroArt(player.heroArt)
  const initials = leaderInitials(player.leader)
  const isLocal = variant === 'local'
  const fields = moduleFields(player, catalog)
  const buildings = buildingRows(player, catalog)
  const moduleLimit = moduleSpaceLimitFor(player, catalog)
  // Orders left is a Planning-Phase-only fact (`PLAN-BG-010`'s four placements per round). Outside
  // Planning the projection reports 0, which would render as a truthful but meaningless "0 orders
  // left" badge on every card all game — so the badge is gated on the phase instead.
  const showOrders = phase === 'PLANNING'

  // [Iteration 16 follow-up] The viewer's OWN card is the Inventory trigger — the maintainer's ask:
  // *"remove the inventory button — instead pressing the own player card should open the inventory.
  // Make it so the inventory closes when pressing the player card again."* So this is a TOGGLE, not
  // an open, and it exists only on the local variant: an opponent's card opens nothing (there is no
  // "their inventory" surface, and `BuildOverlay` is unavoidably the viewer's own).
  //
  // The card stays a `<div>` with `role="button"` rather than becoming a `<button>`: it contains
  // ~20 nested elements including images, and a real button would inherit form-control text and
  // background resets that every one of them would then have to undo. `tabIndex` + an Enter/Space
  // handler give it the same keyboard contract a button has.
  const overlayOpen = useBuildStore((s) => s.open)
  const openOverlay = useBuildStore((s) => s.openOverlay)
  const closeOverlay = useBuildStore((s) => s.closeOverlay)

  // [Iteration 16 follow-up] An OPPONENT's card opens the large view (maintainer: *"when clicking a
  // player card it should appear bigger"*). The viewer's OWN card keeps opening the Inventory — an
  // earlier, explicit instruction — and one gesture cannot do both. The two asks partition cleanly
  // by whose card it is: an opponent has no inventory to open, and the viewer's own numbers are the
  // ones already on screen at the largest size the rail gives anything.
  //
  // The large view is never itself pressable: it IS the enlarged card, so a press has nothing left
  // to enlarge, and `PlayerCardOverlay` gives dismissal its own backdrop rather than making the
  // card's whole surface a close button (which would make it unreadable on touch).
  const isLarge = variant === 'large'
  const isPhone = usePhoneViewport()
  const enlargedId = usePlayerCardStore((s) => s.enlargedPlayerId)
  const toggleLargeCard = usePlayerCardStore((s) => s.toggleLargeCard)

  const press = isLarge
    ? undefined
    : isLocal
      ? () => (overlayOpen ? closeOverlay() : openOverlay())
      : () => toggleLargeCard(player.id)
  const pressed = isLocal ? overlayOpen : enlargedId === player.id
  const pressLabel = isLocal ? INVENTORY_TOGGLE_LABEL : LARGE_VIEW_TOGGLE_LABEL
  const onKeyDown = press
    ? (e: React.KeyboardEvent) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          press()
        }
      }
    : undefined

  // [Iteration 16 follow-up] WHERE the conquest and order markers render, not whether. On a desktop
  // card they sit in the top strip beside the hero, as designed. On a PHONE they move down into the
  // body, onto the same flex line as the player's name — maintainer: *"move the conquest point and
  // order markers a bit into the card itself (down, next to the player name — be aware, if the
  // player name gets larger, the markers must move further to the right)"*, to buy back card height
  // alongside a smaller hero.
  //
  // This is the one thing in this component that a media query in CSS could not have done: the two
  // slots are different flex containers, and no `order`/`display`/`position` value moves a node
  // between them. Faking it with absolute positioning would give up precisely the behaviour asked
  // for — the markers following the name's width. See `usePhoneViewport`'s own header for why that
  // makes this a deliberate, narrow exception to "CSS decides, not React".
  //
  // The large view always uses the desktop placement: it has the width for it, and its whole purpose
  // is to be the card at full detail.
  const markersBesideName = isPhone && !isLarge
  const markers = (
    <div className="player-card__markers">
      <div
        className="player-card__conquest"
        title="Conquest points"
        aria-label={`Conquest points: ${player.conquestPoints}`}
      >
        <img className="player-card__conquest-art" src={CONQUEST_POINT_ART} alt="" draggable={false} />
        <span className="player-card__conquest-value">{player.conquestPoints}</span>
      </div>
      {showOrders && (
        <div
          className="player-card__orders"
          title="Orders left to place this round"
          aria-label={`Orders left to place: ${statText(player.ordersRemaining)}`}
        >
          <img
            className="player-card__orders-art"
            src={orderTokenBackArtFromHeroArt(player.heroArt)}
            alt=""
            draggable={false}
          />
          <span className="player-card__orders-value">{statText(player.ordersRemaining)}</span>
        </div>
      )}
    </div>
  )

  return (
    <div
      className={`player-card player-card--${variant}${player.isActive ? ' player-card--active' : ''}${
        press ? ' player-card--pressable' : ''
      }`}
      style={{ ['--player-card-accent' as string]: color }}
      aria-label={`${player.name}, ${player.leader}`}
      role={press ? 'button' : undefined}
      tabIndex={press ? 0 : undefined}
      aria-pressed={press ? pressed : undefined}
      title={press ? pressLabel : undefined}
      onClick={press}
      onKeyDown={onKeyDown}
    >
      <div className="player-card__top">
        {/* The hero tile is rendered here rather than reused from `hud/common/FactionBadge.tsx`,
            which every other per-player surface uses. `FactionBadge` sizes itself from a NUMBER
            prop written as an inline `width`/`height` style; this card's geometry is
            container-relative (see this file's Layout note), so there is no pixel number to pass —
            and an inline style could only be overridden from CSS with `!important`. Copying ~10
            lines of markup is the cheaper answer than either widening that shared component's
            contract or fighting its inline styles. `initials` is still carried, as `alt` text, so
            a player whose `heroArt` fails to load degrades exactly the way the badge does. */}
        <div className="player-card__hero" role="img" aria-label={`Faction badge: ${initials}`}>
          <img className="player-card__hero-art" src={player.heroArt} alt={initials} draggable={false} />
        </div>
        {!markersBesideName && markers}
      </div>

      <div className="player-card__body">
        {/* Whose turn it is, called out on the card itself: an accent ring around the whole body
            plus this label sitting IN that ring's top edge (maintainer's ask). Rendered only for the
            active player — an "in" badge on every card would be noise, and a permanently-present
            empty slot would push the layout around as priority moves. The wording is per-seat: your
            own card says "Your turn", an opponent's says "Their turn", which is the one place on
            this card the viewer's identity changes what it says. */}
        {player.isActive && (
          <span className="player-card__turn" aria-label={isLocal ? 'Your turn' : `${player.name}'s turn`}>
            {isLocal ? 'Your turn' : 'Their turn'}
          </span>
        )}
        {/* The buildings column is a sibling of (name + stats), not of stats alone — it runs the
            full height of the body panel, level with the player's name, exactly as the design's own
            tiles do. Nesting it under the stats row instead makes the card noticeably taller for no
            gain, since three building tiles are taller than the chips-plus-modules stack. */}
        <div className="player-card__main">
          <div className="player-card__stats">
            <div className="player-card__ident">
              <div className="player-card__name">{player.name}</div>
              {markersBesideName && markers}
            </div>

            <div className="player-card__chips">
              <StatChip
                className="player-card__chip--workers"
                imageUrl={workerIconArtFromHeroArt(player.heroArt)}
                value={player.workersAvailable}
                // Top-left corner: the Unavailable Workers area — workers already spent this round
                // (`RES-BG-040` returns them at Regrouping). Shown even at 0, unlike the resource
                // chips' `+N`: "0 committed" is a real, useful state at the start of a round, and a
                // number that appears and vanishes on one chip is harder to read than one that
                // always sits there. Absent only when the view didn't carry the field at all.
                leadingCorner={player.workersUnavailable}
                label={
                  player.workersUnavailable === undefined
                    ? 'Workers available'
                    : `Workers available (${player.workersUnavailable} unavailable)`
                }
              />
              <ResourceChip type="crystal" player={player} />
              <ResourceChip type="gas" player={player} />
              <StatChip
                className="player-card__chip--combat"
                imageUrl={cardBackArtFromHeroArt(player.heroArt)}
                value={player.combatCardsInHand}
                label="Combat cards in hand"
              />
              <StatChip
                className="player-card__chip--event"
                imageUrl={EVENT_CARD_BACK_ART}
                value={player.eventCardsDrawn}
                label="Event cards drawn this round"
              />
            </div>

            <div
              className="player-card__modules"
              aria-label={
                moduleLimit === undefined
                  ? 'Modules'
                  : `Modules: ${fields.filter((f) => f.type !== null).length} of ${moduleLimit} spaces used`
              }
            >
              {fields.map((field) => (
                <div
                  key={field.key}
                  className={`player-card__module${field.type ? ' player-card__module--filled' : ''}`}
                  title={field.label}
                  aria-label={field.label}
                >
                  {field.art !== '' && (
                    <img className="player-card__module-art" src={field.art} alt="" draggable={false} />
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* One row per building TRACK, always — see `buildingRows`. The tile draws ART ONLY: the
              building's name and stage live in `title`/`aria-label` and appear on hover, never as
              text on the card (maintainer's ask). A row with no art to draw — either unbuilt, or
              built at a level the box printed no marker for — renders its own frame, and the two
              cases are told apart by the `--built` modifier, not by a caption. */}
          <div className="player-card__buildings" aria-label="Buildings">
            {buildings.map((building) => (
              <div
                key={building.track}
                className={`player-card__building${building.built ? ' player-card__building--built' : ''}`}
                title={building.label}
                aria-label={building.label}
              >
                {building.art !== '' && (
                  <img className="player-card__building-art" src={building.art} alt="" draggable={false} />
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
