/**
 * Resource detail + worker drag-and-drop (Iteration 3, 03 §4.2/§4.4) — the content rendered
 * inside the reusable `<Modal>` (Modal.tsx knows nothing about this). It shows:
 *  - the resource cards IN DETAIL (large/readable), grouped/stacked with the SAME pure
 *    helpers the compact panel retired (`groupResources` / `stackOffset` from
 *    resourceLayout.ts), now living here;
 *  - a worker-pool region: a single draggable worker token + the `workers.available` count;
 *  - each card as a drop target with a snappoint (the DOM DnD from common/dnd/*).
 *
 * Iteration 4 (doc .../iteration4/03 §4) gives the modal a THIRD mode, computed by the pure
 * `resourceModalMode(isLive, buildOpen)`:
 *  - `'mock'`    — the Iteration-3 behaviour below, BYTE-IDENTICAL: dropping a pool worker on a
 *    card calls `gameStore.placeWorkerOnResource(cardId, +1)`; dragging a card's worker back onto
 *    the pool calls it with `-1`. NOTHING here computes a total — it moves whole worker tokens and
 *    lets the (mock) store adjust the already server-provided numbers.
 *  - `'staging'` — live AND the build overlay is open. The SAME drag gesture instead mutates
 *    `buildStagingStore` (never `gameStore` — hookup guide §3.4's no-optimism rule for live mode).
 *    Every card/header renders TWO visually distinct worker badges: **fixed**
 *    (`card.workersPlaced`, projected from `workerPool.working` — never draggable, same as
 *    `'readonly'`) and **staged** (`buildStagingStore.staged[card.id]` — draggable back to the
 *    pool). The pool's own count shows `workers.available − Σ staged` (a display subtraction, not
 *    a rule — the server still validates the real payment).
 *  - `'readonly'` — live, no build overlay: no drag source, no snap registration (pre-Iteration-4
 *    live behaviour, unchanged).
 *
 * Iteration 3.1 fix pass (item 6):
 *  - 6A: the worker icon is rendered at `--worker-icon-size-detail` (ResourceModal.css),
 *    doubled from its previous size.
 *  - 6B: the blue/green VALUE number is no longer shown on a per-planet card in this modal
 *    (the compact panel keeps its own value — see ResourceSummaryPanel.tsx, unchanged). The
 *    orange worker-count overlay stays. Above each column, the default resource "header"
 *    that's always true for every player (`catalog.resourceHeaders.crystal` / `.gas` — the
 *    SAME `resource-{crystal,gas}-default-processed.png` assets already copied by
 *    prep-assets.mjs and measured by assetDimensions.test.ts for Iteration 2's retired
 *    ResourceCards strip, just newly wired up here) is rendered once per column.
 *  - 6C: each card's DnD snappoint is registered on a small anchor pinned to the card's
 *    TOP-LEFT corner (`resource-modal__card-snap-anchor`), not the card's full bounding
 *    rect. Stacked cards cascade downward with a HIGHER z-index on top (see `stackOffset` /
 *    `DetailColumn` below): a covered card's exposed pixels are exactly its own top strip
 *    (height = that column's `stripHeightPx`), which always contains its own top-left
 *    corner — so this anchor is always inside the visible, reachable area, for every card
 *    in a stack, not just the topmost one (whose old full-rect CENTER could land underneath
 *    the next card and be undroppable).
 *
 * Iteration 3.1 fix pass, item 6B follow-up (worker-drop headers): the two default headers
 * are now ALSO snap targets, given the SAME drop capability as a per-planet card — dropping a
 * pool worker on a header calls `placeWorkerOnResource('default-crystal'|'default-gas', +1)`
 * (the pool's drop handler already resolves ANY non-pool target id, so no change was needed
 * there). Each header is backed by a synthetic `ResourceCardState` entry in the fixture
 * (`isDefault: true` — see types.ts) purely so `placeWorkerOnResource` (which looks a card up
 * by id in `resourceCards`) works on it completely unchanged. `CardSnapOverlay` below factors
 * the snap-anchor + worker-badge markup out of `DetailCard` so `HeaderCard` can reuse
 * the identical DnD/badge logic instead of duplicating it. Default cards are filtered OUT of
 * the per-planet grid (`groupResources` input) so they render exactly once, as a header only.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { ResourceType } from '../../engine/types'
import { useGameStore } from '../../state/gameStore'
import { useBuildStagingStore } from '../../state/buildStagingStore'
import { useBuildStore } from '../build/buildStore'
import { CARD_ASPECT } from '../common/cardGeometry'
import { SnapRegistry } from '../common/dnd/snapRegistry'
import { useDomDrag, useSnapTarget } from '../common/dnd/useDomDrag'
import type { VisibleBand } from '../common/dnd/useDomDrag'
import { RESOURCE_LABEL } from '../common/resourceLabels'
import { ResourceValueNumber } from './ResourceValueNumber'
import type { ResourceCardState } from '../../engine/types'
import { useIsLiveMode } from '../../live/liveReact'
// [Iteration 13, M8] Own import line, added ADDITIVELY — see `useDetailCardSize` below for why
// this file (whose placement M8 scales) has to scale its own detail columns to match.
import { scaledPx, useUiScale } from '../../state/uiScale'
import { classifyStaging } from '../../live/paymentClassification'
import {
  DETAIL_CARD_WIDTH_PX,
  depletionLabel,
  groupResources,
  resourceFieldHeightPx,
  stackOffset,
} from './resourceLayout'
import {
  isSevereForceMineOutcome,
  RESOURCE_MODAL_LIVE_HINT,
  RESOURCE_MODAL_STAGING_HINT,
  resourceModalMode,
  stagingForceMineHint,
  WORKER_DROP_ERROR_MS,
  workerDropRefusal,
} from './resourceModalPolicy'
import type { ResourceModalMode } from './resourceModalPolicy'
import { factionWorkerIconArt } from '../build/buildAssets'
import { RESOURCE_ICON_ART } from '../left/playerCardArt'
import { stagedTokens, stagedWorkerTotal } from '../../state/buildStaging'
import { leaderSlugFromHeroArt } from '../../state/factions'
import './ResourceModal.css'

/** The local player's own worker icon — their race and colour, not one fixed leader's. Every
 *  worker this modal draws is the viewer's own (it is their resource placement surface). */
function useLocalWorkerIcon(): string {
  const heroArt = useGameStore((s) => s.players.find((p) => p.id === s.localPlayerId)?.heroArt)
  return factionWorkerIconArt(leaderSlugFromHeroArt(heroArt))
}

/** Id of the worker-pool snap target (workers dragged here are returned to the pool). */
const POOL_TARGET_ID = 'worker-pool'
/** Ids of the two synthetic `isDefault` resource cards backing the always-present crystal/gas
 *  headers (see the file header comment + types.ts's `isDefault` doc comment). Must match the
 *  ids seeded in `playerView.ts`'s `resourceCards`. */
const DEFAULT_CRYSTAL_CARD_ID = 'default-crystal'
const DEFAULT_GAS_CARD_ID = 'default-gas'
/** The screen band the cards can be seen in: the scroll area below the sticky header (title, pool,
 *  hints). Card snap targets outside it don't resolve, so a worker dropped on the header lands in
 *  the pool, never on a card scrolled underneath it. Absent outside `ResourceModal`. */
const CardBandContext = createContext<(() => VisibleBand | null) | undefined>(undefined)

/** Snap radius (px) — generous, since detail cards are large. */
const SNAP_RADIUS_PX = 90
/**
 * Detail cards are large/readable (this is the "in detail" view), unlike the compact panel.
 * [Iteration 6, Stream J2] `DETAIL_CARD_WIDTH_PX` itself lives in `resourceLayout.ts` — see that
 * constant's own doc comment. [Iteration 13, M8] The module-level `DETAIL_CARD_HEIGHT_PX` that
 * used to sit here folded into this hook: the height is `Math.round(width * CARD_ASPECT)` and the
 * width is now scale-dependent, so a module constant could only ever have been the desktop one.
 *
 * [Iteration 13, M8 — docs .../iteration13/03-scaling-and-fit.md §2.5, §5] The detail column's
 * rendered size at the live `--ui-scale`. This is M8's ONE change to this file, and it is the
 * PLACEMENT CONSUMPTION half of the milestone rather than a restyle: `buildLayout.ts`'s
 * `RESOURCE_BUILD_PLACEMENT` derives the Resources panel's outer width from exactly two of these
 * columns (`RESOURCES_CARDS_PX = 2 * DETAIL_CARD_WIDTH_PX`) plus gaps, padding and borders, and
 * M8 scales that width so the panel fits on a phone. If the columns themselves did not scale with
 * it, a 130px panel would be asked to hold 232px of content — the panel would fit and its contents
 * would not, which is the same defect one level down.
 *
 * `scaledPx` (which ROUNDS) is right here, unlike in `buildLayout.ts`'s own `space2Px`: this is a
 * plain px NUMBER written into a `style` attribute, exactly the case doc 03 §2.5 names, not a
 * mirror of a CSS length. The ≤1px difference against the panel's own unrounded
 * `calc(232px * var(--ui-scale))` is absorbed by `.hud-modal`'s padding.
 *
 * At `--ui-scale: 1` (every viewport ≥1280×720 — hazard H8) `scaledPx(116, 1) === 116`, so every
 * desktop render is byte-identical to what shipped.
 */
function useDetailCardSize(): { widthPx: number; heightPx: number } {
  const scale = useUiScale()
  const widthPx = scaledPx(DETAIL_CARD_WIDTH_PX, scale)
  return { widthPx, heightPx: Math.round(widthPx * CARD_ASPECT) }
}

/** A worker token that can be dragged onto a snap target. Renders a resting token plus a
 *  floating clone (position:fixed, moved imperatively by the hook) while dragging. Generic
 *  over its drop behavior — the parent supplies `onDrop`.
 *
 * Bugfix (iteration 4 follow-up, "dragging FROM a card back to the pool has a huge offset"): the
 * floating clone is `position: fixed`, which is normally relative to the viewport — but CSS gives
 * ANY ancestor with a non-`none` `transform` a new containing block for `position: fixed`
 * descendants. A card's worker badge (`.resource-modal__card-workers`) carries exactly such a
 * transform (`translateY(-50%)`, to vertically center it on the snap anchor); the pool region does
 * not. So a card-sourced floating clone was rendered relative to that badge's own box instead of
 * the viewport, while a pool-sourced one (no transformed ancestor) tracked the cursor correctly —
 * the asymmetry the maintainer reported. `createPortal`ing the floating clone straight to
 * `document.body` (which has no transformed ancestor of its own) makes its containing block the
 * true viewport regardless of where the resting token lives, fixing the root cause for every
 * caller instead of nudging one call site. */
function DraggableWorker(props: {
  registry: SnapRegistry
  count: number
  label: string
  onDrop: (targetId: string | null) => void
  onActiveTargetChange: (targetId: string | null) => void
  /** hookup Phase 3, M4, doc 04 §4.3: true whenever this token must not be a drag source
   *  (live `'readonly'` mode, or a `'staging'`-mode FIXED badge). Default false (mock, untouched). */
  disabled?: boolean
  /** Iteration 4 follow-up ("infinite workers" defect): true only for the worker-POOL source when
   *  it has been drained to 0 (`workers.available` minus whatever is already staged) — purely a
   *  visual cue (dim + default cursor, same idiom as `BuildOverlay.css`'s
   *  `.staging-modal__clear:disabled`) so the new `stageWorker` pool clamp (buildStaging.ts) is
   *  something the player can SEE coming, instead of a drag that silently snaps back.
   *
   *  Deliberately NEVER folded into `disabled` (2nd follow-up — the maintainer's "always allow,
   *  but show it's illegal" decision): an exhausted pool must stay a real drag source, not become
   *  inert, exactly like the parking→map placement gesture stays draggable with no active
   *  `BuildFrame`. `stageWorker`'s own clamp already refuses the RESULT on drop; this prop only
   *  dims the SOURCE so the player sees that coming — it must never also block the gesture, or a
   *  transient/legitimate 0-available reading would silently brick staging the same way the
   *  reported defect did.
   *
   *  Also deliberately a separate flag from `disabled`: a `'staging'`-mode FIXED badge is also
   *  `disabled` for an unrelated, non-legality reason (it is gamestate-committed, not draggable at
   *  all, in any mode) and must not read as "out of workers" too. Default false. */
  exhausted?: boolean
}) {
  const {
    registry,
    count,
    label,
    onDrop,
    onActiveTargetChange,
    disabled = false,
    exhausted = false,
  } = props
  const workerIcon = useLocalWorkerIcon()
  const { floatRef, dragging, startDrag } = useDomDrag({
    registry,
    radius: SNAP_RADIUS_PX,
    onDrop,
    onActiveTargetChange,
  })

  return (
    <>
      <div
        className={`resource-modal__worker resource-modal__worker--source${
          exhausted ? ' resource-modal__worker--exhausted' : ''
        }`}
        role="button"
        tabIndex={0}
        aria-label={label}
        aria-disabled={disabled || undefined}
        style={dragging ? { opacity: 0.3 } : undefined}
        onPointerDown={disabled ? undefined : startDrag}
      >
        <img className="resource-modal__worker-icon" src={workerIcon} alt="" draggable={false} />
        <span className="resource-modal__worker-count">{count}</span>
      </div>
      {dragging &&
        createPortal(
          <div ref={floatRef} className="resource-modal__worker resource-modal__worker--floating">
            <img className="resource-modal__worker-icon" src={workerIcon} alt="" draggable={false} />
          </div>,
          document.body,
        )}
    </>
  )
}

/** The snap-target anchor + worker-count badge(s) shared by every drop target in this modal —
 *  both a per-planet `DetailCard` and a default-header `HeaderCard`. Registers the anchor at the
 *  caller's TOP-LEFT corner (item 6C) sized `anchorWidthPx` x `anchorHeightPx` (the parent must be
 *  `position: relative` and this rendered as its first absolutely positioned child), and — when
 *  workers sit on the card — one or two draggable worker clusters vertically centered on that
 *  same anchor. Factored out so headers get IDENTICAL DnD/badge behavior to a planet card, not a
 *  reimplementation of it.
 *
 * Iteration 4 (doc 03 §4.1): in `'staging'` mode this renders TWO visually distinct badges — the
 * FIXED count (`workersPlaced`, never draggable — "workers that are already fixed on resource
 * cards by gamestate need to stay fixed there") and the STAGED count
 * (`buildStagingStore.staged[cardId]`, draggable back to the pool, its own accent class
 * `resource-modal__card-workers--staged`). The snap-target anchor itself stays ENABLED in
 * `'staging'` (dropping a new pool worker here must still work) — only `'readonly'` disables the
 * anchor outright.
 *
 * Bugfix ("worker snapping on the resource cards is now wrong", reported from live use of the
 * build overlay's staging mode): `resource-modal__card-workers--staged` used to sit at `left: 46%`
 * (ResourceModal.css) — further right than the FIXED badge, to keep the two from overlapping each
 * other. But every resource card's printed value digit is baked into the art at the TOP-RIGHT
 * corner, inside the same top strip a covered card exposes; a badge that wide (one worker cluster
 * is ~65% of a 116px detail card's width at the doubled `--worker-icon-size-detail`) starting 46%
 * in lands right on top of it — the reported defect. It is now horizontally CENTERED instead (see
 * ResourceModal.css's comment on the class for the full reasoning and the accepted trade-off
 * against the FIXED badge) — `top` is untouched, so it stays vertically centered on the same
 * anchor as the FIXED badge and reachable/visible on a covered card exactly as item 6C intends.
 *
 * (sc-boardgame/ui-browser#9) Takes the WHOLE `card`, not scattered `cardId`/`cardType`/
 * `cardValue`/`workersPlaced` fields, so it also has what `classifyStaging` needs (`card.value` =
 * capacity, `card.workersPlaced`, `card.depletionState`, `card.isDefault`) without a longer prop
 * list — `HeaderCard` only ever renders this when its own `card` is defined, so the prop stays
 * non-optional here. */
function CardSnapOverlay(props: {
  card: ResourceCardState
  mode: ResourceModalMode
  registry: SnapRegistry
  anchorWidthPx: number
  anchorHeightPx: number
  onActiveTargetChange: (targetId: string | null) => void
}) {
  const { card, mode, registry, anchorWidthPx, anchorHeightPx, onActiveTargetChange } = props
  const { id: cardId, type: cardType, value: cardValue, workersPlaced } = card
  // 'readonly' disables the anchor entirely (no drop target at all); 'staging' keeps it enabled
  // (a new pool worker can still land here — it just mutates buildStagingStore, not gameStore).
  const anchorDisabled = mode === 'readonly'
  const snapRef = useSnapTarget(registry, cardId, anchorDisabled, useContext(CardBandContext))
  const placeWorkerOnResource = useGameStore((s) => s.placeWorkerOnResource)
  const stagePlace = useBuildStagingStore((s) => s.place)
  // Narrow selector: only this card's own staged count.
  const staged = useBuildStagingStore((s) => s.staged[cardId] ?? 0)
  // `stageWorker`'s pool clamp only matters for a positive delta (staging OUT of the pool), never
  // for the `-1` (return-to-pool) call below — but `place` always takes `available`, so read it
  // here too rather than special-casing the signature.
  const workersAvailable = useGameStore((s) => s.localPlayer.workers.available)
  // (sc-boardgame/ui-browser#9) What committing the CURRENTLY staged count would do to this card —
  // only meaningful in 'staging' mode (every other mode never stages anything against this card).
  // See `state/buildStaging.ts`'s header for why this is surfaced here rather than clamped there.
  const forceMineOutcome = mode === 'staging' ? classifyStaging(card, staged) : undefined
  const forceMineHint = stagingForceMineHint(mode, forceMineOutcome)

  return (
    <>
      {/* Item 6C: the snap target is this small top-left anchor, not the whole card/header —
          see the file header comment for why that's what keeps every stacked card (and, now,
          every header) reachable. */}
      <div
        ref={snapRef}
        className="resource-modal__card-snap-anchor"
        style={{ width: anchorWidthPx, height: anchorHeightPx }}
        aria-hidden="true"
      />
      {workersPlaced > 0 && (
        // Vertically centered on the anchor (same region the item 6C snap-anchor above
        // uses), not the full card height — a covered card's full-height center can sit
        // behind the next card in the stack (higher z-index, opaque art), which would hide
        // this badge; the anchor's own region is the one always exposed.
        <div className="resource-modal__card-workers" style={{ top: anchorHeightPx / 2 }}>
          <DraggableWorker
            registry={registry}
            count={workersPlaced}
            label={`${workersPlaced} worker(s) fixed on ${RESOURCE_LABEL[cardType]} (value ${cardValue})`}
            onActiveTargetChange={onActiveTargetChange}
            // FIXED badge is only ever draggable in mock mode — in 'staging' and 'readonly' a
            // gamestate-fixed worker "needs to stay fixed there" (doc 03 §4.1).
            disabled={mode !== 'mock'}
            onDrop={(targetId) => {
              if (mode === 'mock' && targetId === POOL_TARGET_ID) placeWorkerOnResource(cardId, -1)
            }}
          />
        </div>
      )}
      {mode === 'staging' && staged > 0 && (
        <div
          className="resource-modal__card-workers resource-modal__card-workers--staged"
          style={{ top: anchorHeightPx / 2 }}
        >
          <DraggableWorker
            registry={registry}
            count={staged}
            label={`Return a staged worker from ${RESOURCE_LABEL[cardType]} (value ${cardValue}) to the pool`}
            onActiveTargetChange={onActiveTargetChange}
            onDrop={(targetId) => {
              if (targetId === POOL_TARGET_ID) stagePlace(cardId, -1, workersAvailable)
            }}
          />
        </div>
      )}
      {/* (sc-boardgame/ui-browser#9) An honest, explicit depletion indicator — until this fix,
          depletion was communicated ONLY implicitly by which jpg `resourceArtManifest.ts` picked
          (the baked-in "PARTIALLY DEPLETED RESOURCE" banner). Shown in EVERY mode (a depleted card
          is depleted regardless of whether a build is being staged); the force-mine consequence
          line below it is 'staging'-mode only, since only staging can DO anything to the card.
          Additive: a non-depleted card with a NORMAL/no outcome renders neither line, exactly as
          before this fix. Bottom-anchored, not top — the printed value digit is baked into the
          card art at the top-right corner (see ResourceModal.css's `.resource-modal__card-workers`
          comment) and the item 6C snap anchor + worker badges already occupy the vertical center. */}
      {(depletionLabel(card.depletionState) !== undefined || forceMineHint !== undefined) && (
        <div className="resource-modal__card-status">
          {depletionLabel(card.depletionState) !== undefined && (
            <span
              className={`resource-modal__depletion-badge resource-modal__depletion-badge--${(
                card.depletionState ?? 'NONE'
              ).toLowerCase()}`}
            >
              {depletionLabel(card.depletionState)}
            </span>
          )}
          {forceMineHint !== undefined && (
            <span
              className={`resource-modal__force-mine-hint${
                isSevereForceMineOutcome(forceMineOutcome) ? ' resource-modal__force-mine-hint--severe' : ''
              }`}
            >
              {forceMineHint}
            </span>
          )}
        </div>
      )}
    </>
  )
}

/** One resource card in detail: the full art plus the shared `CardSnapOverlay` (snap target +
 *  worker badge(s)). NO value overlay in the modal (item 6B) — the compact panel keeps the
 *  value; here only the worker-count overlay(s) are shown. */
function DetailCard(props: {
  card: ResourceCardState
  registry: SnapRegistry
  offsetTop: number
  zIndex: number
  active: boolean
  stripHeightPx: number
  mode: ResourceModalMode
  onActiveTargetChange: (targetId: string | null) => void
}) {
  const { card, registry, offsetTop, zIndex, active, stripHeightPx, mode, onActiveTargetChange } = props
  const { widthPx, heightPx } = useDetailCardSize()

  return (
    <div
      className={`resource-modal__card resource-modal__card--${card.type}${
        active ? ' resource-modal__card--active' : ''
      }`}
      style={{
        width: widthPx,
        height: heightPx,
        top: offsetTop,
        zIndex,
      }}
    >
      <img
        className="resource-modal__card-art"
        src={card.art}
        alt={`${RESOURCE_LABEL[card.type]} resource`}
        draggable={false}
      />
      <CardSnapOverlay
        card={card}
        mode={mode}
        registry={registry}
        anchorWidthPx={widthPx}
        anchorHeightPx={stripHeightPx}
        onActiveTargetChange={onActiveTargetChange}
      />
    </div>
  )
}

/** One default crystal/gas HEADER, given the same worker-drop capability as a per-planet
 *  `DetailCard` (item 6B follow-up, see the file header comment) via the shared
 *  `CardSnapOverlay`. Unlike a `DetailCard`, a header is never stacked, so its anchor covers
 *  the header's FULL rendered size, not just a top strip. `card` is the backing `isDefault`
 *  resource-card entry (may be undefined if the fixture ever drifts — see `ResourceModal`;
 *  the header art still renders, just without a drop target, rather than crashing). */
function HeaderCard(props: {
  card: ResourceCardState | undefined
  src: string
  alt: string
  registry: SnapRegistry
  active: boolean
  widthPx: number
  heightPx: number
  mode: ResourceModalMode
  onActiveTargetChange: (targetId: string | null) => void
}) {
  const { card, src, alt, registry, active, widthPx, heightPx, mode, onActiveTargetChange } = props
  const granted = card?.grantedBy !== undefined

  return (
    <div
      className={`resource-modal__header${active ? ' resource-modal__header--active' : ''}${
        granted ? ` resource-modal__header--granted resource-modal__header--${card!.type}` : ''
      }`}
      style={{ width: widthPx, height: heightPx }}
      title={card?.grantedBy}
    >
      <img
        className="resource-modal__column-header"
        src={src}
        alt={alt}
        style={{ width: widthPx, height: heightPx }}
        draggable={false}
      />
      {/* A Leadership-granted field uses the number-free default field art (`card.art`): draw its
          own value where the default fields have theirs printed, in the printed numerals' style. */}
      {granted && (
        <ResourceValueNumber
          className="resource-modal__granted-value"
          value={card!.value}
          type={card!.type}
          heightPx={Math.round(heightPx * 0.62)}
        />
      )}
      {card && (
        <CardSnapOverlay
          card={card}
          mode={mode}
          registry={registry}
          anchorWidthPx={widthPx}
          anchorHeightPx={heightPx}
          onActiveTargetChange={onActiveTargetChange}
        />
      )}
    </div>
  )
}

/**
 * The pool's staging controls, a row along the bottom of the Worker Pool box (staging mode only —
 * nothing is staged in any other mode):
 *
 *  - **Auto** (maintainer: *"a toggle button at the top somewhere that auto-allocates workers to
 *    resource fields depending on what units / buildings / cards are dragged into the staging
 *    area"*) — a real on/off switch. It only flips `buildStagingStore.autoAllocate`; the allocation
 *    itself runs in `StagingModal.tsx`, which owns the Requested cost (`autoAllocateWorkers` in
 *    `hud/build/buildResources.ts` has the rule).
 *  - **Return workers** (maintainer: *"a oneshot button 'return workers' that returns all non-fixed
 *    (planned) workers to the pool"*) — empties the staged map; workers already fixed on a card by
 *    an earlier build are not staging and stay put. It also switches Auto off, or Auto would put
 *    them straight back the next time the staging changes.
 */
function PoolControls() {
  const auto = useBuildStagingStore((s) => s.autoAllocate)
  const setAuto = useBuildStagingStore((s) => s.setAutoAllocate)
  const hasStaged = useBuildStagingStore((s) => stagedWorkerTotal(s.staged) > 0)
  return (
    <div className="resource-modal__pool-controls">
      <button
        type="button"
        role="switch"
        aria-checked={auto}
        aria-label="Auto-place workers"
        className={`resource-modal__switch${auto ? ' resource-modal__switch--on' : ''}`}
        title="Place workers automatically to pay for what is staged for this step"
        onClick={() => setAuto(!auto)}
      >
        <span className="resource-modal__switch-track" aria-hidden="true">
          <span className="resource-modal__switch-thumb" />
        </span>
        <span className="resource-modal__switch-label">Auto</span>
      </button>
      <button
        type="button"
        className="resource-modal__return"
        aria-label="Return workers"
        disabled={!hasStaged}
        onClick={() => {
          setAuto(false)
          // Workers only: marked resource tokens stay marked (the token row puts those back).
          const store = useBuildStagingStore.getState()
          store.setStaged({})
        }}
      >
        Return<span className="resource-modal__return-more"> workers</span>
      </button>
    </div>
  )
}

/**
 * The round resource tokens (Brood War, `RES-BW-105`), one cell per type, sitting between the Worker
 * Pool and the default fields, each over its own type's column (maintainer: *"a stack of tokens with
 * a number indicating how many there are. Clicking that stack displays one resource token slightly
 * greyed out on the right of the stack with an orange number indicating how many are used in this
 * payment step"*).
 *
 *  - The STACK shows the tokens still free (held minus marked). Clicking it marks one more for the
 *    payment (`buildStagingStore.placeToken`, clamped at what is held) — in `'staging'` mode (and the
 *    offline `'mock'` demo); `'readonly'` (live, no payment step open) only shows the count.
 *  - The greyed MARKED token, right of the stack, shows how many are marked, in orange. Clicking it
 *    gives one back to the stack.
 *  - A payment spends marked tokens first (`stagedToPaymentWire`), and an accepted one removes exactly
 *    the tokens it used — the same `spent`/`consume` path as workers — so the next re-seed's smaller
 *    `resourceTokens` count and the cleared mark arrive together.
 *
 * Renders nothing when the player holds no tokens of either type (every base-game player).
 */
/** Each disc of a token stack sits this far right of / above the one under it. */
const STACK_STEP_X_PX = 2
const STACK_STEP_Y_PX = 4

function ResourceTokenRow(props: { mode: ResourceModalMode; widthPx: number }) {
  const { mode, widthPx } = props
  const held = useGameStore((s) => s.localPlayer.resourceTokens)
  const staged = useBuildStagingStore((s) => s.staged)
  const placeToken = useBuildStagingStore((s) => s.placeToken)
  const marked = mode === 'readonly' ? { crystal: 0, gas: 0 } : stagedTokens(staged)
  const heldCrystal = held?.crystal ?? 0
  const heldGas = held?.gas ?? 0
  if (heldCrystal <= 0 && heldGas <= 0) return null

  return (
    <div className="resource-modal__token-row">
      {(['crystal', 'gas'] as const).map((type) => {
        const total = type === 'crystal' ? heldCrystal : heldGas
        if (total <= 0) return <div key={type} style={{ width: widthPx, flexShrink: 0 }} />
        const used = Math.min(marked[type], total)
        const free = total - used
        const interactive = mode !== 'readonly'
        // Up to three discs drawn for the stack (one faint outline once every token is marked).
        const layers = Math.min(Math.max(free, 1), 3)
        const label = RESOURCE_LABEL[type].toLowerCase()
        return (
          <div key={type} className={`resource-modal__tokens resource-modal__tokens--${type}`} style={{ width: widthPx }}>
            <button
              type="button"
              className="resource-modal__token-stack"
              aria-label={
                interactive
                  ? `Use a ${label} resource token for this payment (${free} left)`
                  : `${free} ${label} resource token(s)`
              }
              disabled={!interactive || free <= 0}
              onClick={() => placeToken(type, +1, total)}
            >
              {Array.from({ length: layers }, (_, i) => (
                <img
                  key={i}
                  className={`resource-modal__token-disc${free <= 0 ? ' resource-modal__token-disc--empty' : ''}`}
                  src={RESOURCE_ICON_ART[type]}
                  alt=""
                  draggable={false}
                  style={{ bottom: i * STACK_STEP_Y_PX, left: i * STACK_STEP_X_PX }}
                />
              ))}
              {/* Centred on the TOP disc of the stack, which sits offset from the bottom one. */}
              <span
                className="resource-modal__token-count"
                style={{
                  left: `calc(var(--token-disc) / 2 + ${(layers - 1) * STACK_STEP_X_PX}px)`,
                  bottom: `calc(var(--token-disc) / 2 + ${(layers - 1) * STACK_STEP_Y_PX}px)`,
                }}
              >
                {free}
              </span>
            </button>
            {used > 0 && (
              <button
                type="button"
                className="resource-modal__token-marked"
                aria-label={`${used} ${label} resource token(s) used in this payment — click to put one back`}
                onClick={() => placeToken(type, -1, total)}
              >
                <img className="resource-modal__token-disc" src={RESOURCE_ICON_ART[type]} alt="" draggable={false} />
                <span className="resource-modal__token-used">{used}</span>
              </button>
            )}
          </div>
        )
      })}
    </div>
  )
}

export function ResourceModal() {
  const resourceCards = useGameStore((s) => s.localPlayer.resourceCards)
  const workers = useGameStore((s) => s.localPlayer.workers)
  const resourceHeaders = useGameStore((s) => s.catalog.resourceHeaders)
  const placeWorkerOnResource = useGameStore((s) => s.placeWorkerOnResource)
  const stagePlace = useBuildStagingStore((s) => s.place)
  const staged = useBuildStagingStore((s) => s.staged)

  // Iteration 4 (doc 03 §4): the modal's mode is now 3-way, not a boolean. Mock mode
  // (`live === false`) is entirely untouched — `resourceModalMode` returns `'mock'` regardless of
  // `buildOpen`, so every existing mock-mode test keeps passing unmodified.
  const live = useIsLiveMode()
  const buildOpen = useBuildStore((s) => s.open)
  const mode = resourceModalMode(live, buildOpen)
  const dndDisabled = mode === 'readonly'

  // One registry per open modal instance (stable across re-renders).
  const registry = useMemo(() => new SnapRegistry(), [])
  const [activeTarget, setActiveTarget] = useState<string | null>(null)

  // Item 6B follow-up: the two default header cards are looked up by id, not rendered via
  // `groupResources`/the per-planet grid — see the `rows` filter below and the file header
  // comment. `find` (not a Map) is fine at this size (2 cards among a handful).
  const crystalHeaderCard = resourceCards.find((c) => c.id === DEFAULT_CRYSTAL_CARD_ID)
  const gasHeaderCard = resourceCards.find((c) => c.id === DEFAULT_GAS_CARD_ID)
  // Default cards are excluded from the per-planet grid — they render ONLY as the two
  // headers above (item 6B), never duplicated as a planet-row card.
  const rows = groupResources(resourceCards.filter((c) => !c.isDefault))
  // Leadership-granted permanent fields (Endless Hunger, Orbital Platform): directly under the
  // default headers and above every planet row, each field in its own type's column.
  const grantedRows = grantedFieldRows(resourceCards)
  const poolRef = useSnapTarget(registry, POOL_TARGET_ID, dndDisabled)

  // Iteration 4 (doc 03 §4.1): the pool's own count is `workers.available − Σ staged` — a
  // DISPLAY subtraction, only relevant in 'staging' mode (staged is always empty otherwise). It is
  // NOT where the pool limit is enforced (that's `stageWorker`, buildStaging.ts, working from the
  // raw `workers.available` — see its module header for the iteration-4 reversal); `poolCount`
  // here only needs to agree with that reducer's own arithmetic so the badge and the enforced
  // limit read as one number to the player.
  const stagedTotal = stagedWorkerTotal(staged)
  const poolCount = mode === 'staging' ? workers.available - stagedTotal : workers.available
  // Iteration 4 follow-up ("infinite workers" defect): once the pool is drained the drag source
  // should READ as unavailable rather than silently no-op on drop (see DraggableWorker's
  // `exhausted` doc comment). Meaningless in 'readonly' (no drag source exists there at all,
  // `dndDisabled` already covers it), so gated to the two modes where dragging is otherwise live.
  //
  // VISUAL ONLY — deliberately NOT folded into `disabled` below (2nd follow-up, the maintainer's
  // "always allow, but show it's illegal" decision, which also governs the parking→map placement
  // gesture another agent implements): staging must stay draggable regardless of whether this
  // particular drag would currently be refused, exactly like a legality check never gates a
  // gesture start elsewhere in this codebase (hookup guide §3.1 — no client-side rulebook, and a
  // quantity limit read from already-known client state is the same kind of thing). The actual
  // refusal is `stageWorker`'s job (buildStaging.ts's pool clamp, on the DROP) — this flag only
  // dims the source so the player sees the limit coming, same as before, just no longer also
  // preventing the gesture from starting.
  const poolExhausted = mode !== 'readonly' && poolCount <= 0

  // An illegal drop is refused up front with a short message instead of being staged and later
  // rejected by the server: an empty pool, or a card the worker can't legally go on.
  const [dropError, setDropError] = useState<string | null>(null)
  useEffect(() => {
    if (dropError === null) return
    const timer = setTimeout(() => setDropError(null), WORKER_DROP_ERROR_MS)
    return () => clearTimeout(timer)
  }, [dropError])
  const dropPoolWorker = (targetId: string) => {
    const card = resourceCards.find((c) => c.id === targetId)
    if (!card) return
    // `workersPlaced` already counts mock-placed workers; staging adds this card's staged ones.
    const paying = mode === 'staging' ? (staged[targetId] ?? 0) + 1 : 1
    const refusal = workerDropRefusal(poolCount, classifyStaging(card, paying), card.isDefault === true)
    if (refusal !== undefined) {
      setDropError(refusal)
      return
    }
    setDropError(null)
    if (mode === 'staging') stagePlace(targetId, +1, workers.available)
    else if (mode === 'mock') placeWorkerOnResource(targetId, +1)
  }

  // The header (title, pool, hints) is sticky: the cards scroll under it, so the pool stays in
  // reach however many cards there are. Cards hidden beneath it stop being drop targets.
  const headRef = useRef<HTMLDivElement | null>(null)
  const cardBand = useCallback((): VisibleBand | null => {
    const head = headRef.current
    // `.resource-modal` → `.hud-modal__content`, the element that scrolls.
    const scroller = head?.parentElement?.parentElement
    if (!head || !scroller) return null
    return { top: head.getBoundingClientRect().bottom, bottom: scroller.getBoundingClientRect().bottom }
  }, [])
  // [Iteration 13, M8] The two always-present crystal/gas HEADERS render at the same scaled
  // column width the stacked detail cards below them do — see `useDetailCardSize`.
  const { widthPx: detailCardWidthPx } = useDetailCardSize()

  return (
    <div className="resource-modal">
      <div className="resource-modal__head" ref={headRef}>
        <div className="resource-modal__head-row">
          <h2 className="resource-modal__title">Resources</h2>
        </div>

        <div
          ref={poolRef}
          className={`resource-modal__pool${
            activeTarget === POOL_TARGET_ID ? ' resource-modal__pool--active' : ''
          }`}
        >
          <span className="resource-modal__pool-label">Worker Pool</span>
          <DraggableWorker
            registry={registry}
            count={poolCount}
            label="Drag a worker from the pool onto a resource"
            onActiveTargetChange={setActiveTarget}
            disabled={dndDisabled}
            exhausted={poolExhausted}
            onDrop={(targetId) => {
              // Dropping a pool worker on a resource card places it there (+1), unless that is
              // illegal. A drop on the pool itself (or a miss) is a no-op snap-back.
              if (!targetId || targetId === POOL_TARGET_ID) return
              dropPoolWorker(targetId)
            }}
          />
          {mode === 'staging' && <PoolControls />}
        </div>

        {mode === 'readonly' && <p className="resource-modal__live-hint">{RESOURCE_MODAL_LIVE_HINT}</p>}
        {mode === 'staging' && <p className="resource-modal__live-hint">{RESOURCE_MODAL_STAGING_HINT}</p>}
        {dropError !== null && (
          <p className="resource-modal__drop-error" role="alert">
            {dropError}
          </p>
        )}
      </div>

      <CardBandContext.Provider value={cardBand}>
        <div className="resource-modal__grid">
          <ResourceTokenRow mode={mode} widthPx={detailCardWidthPx} />

          {/* Item 6B: the default crystal/gas headers — the resource everyone always has,
              shown once above each column, ABOVE every planet row. Item 6B follow-up: each is
              also a worker-drop snap target, backed by its own `isDefault` resource-card entry
              (see the file header comment + HeaderCard/CardSnapOverlay above). */}
          <div className="resource-modal__header-row">
            <HeaderCard
              card={crystalHeaderCard}
              src={resourceHeaders.crystal}
              alt={`${RESOURCE_LABEL.crystal} (default resource)`}
              registry={registry}
              active={activeTarget === DEFAULT_CRYSTAL_CARD_ID}
              widthPx={detailCardWidthPx}
              heightPx={resourceFieldHeightPx('crystal', detailCardWidthPx)}
              mode={mode}
              onActiveTargetChange={setActiveTarget}
            />
            <HeaderCard
              card={gasHeaderCard}
              src={resourceHeaders.gas}
              alt={`${RESOURCE_LABEL.gas} (default resource)`}
              registry={registry}
              active={activeTarget === DEFAULT_GAS_CARD_ID}
              widthPx={detailCardWidthPx}
              heightPx={resourceFieldHeightPx('gas', detailCardWidthPx)}
              mode={mode}
              onActiveTargetChange={setActiveTarget}
            />
          </div>

          {grantedRows.map((row, i) => (
            <div className="resource-modal__header-row" key={`granted-${i}`}>
              {(['crystal', 'gas'] as const).map((type) => {
                const card = row[type]
                if (!card) return <div key={type} style={{ width: detailCardWidthPx, flexShrink: 0 }} />
                return (
                  <HeaderCard
                    key={type}
                    card={card}
                    src={card.art}
                    alt={`${RESOURCE_LABEL[type]} ${card.value} (permanent, from ${card.grantedBy})`}
                    registry={registry}
                    active={activeTarget === card.id}
                    widthPx={detailCardWidthPx}
                    heightPx={resourceFieldHeightPx(type, detailCardWidthPx)}
                    mode={mode}
                    onActiveTargetChange={setActiveTarget}
                  />
                )
              })}
            </div>
          ))}

          {rows.map((row) => (
            <div className="resource-modal__row" key={row.planetId}>
              {row.columns.map((column) => (
                <DetailColumn
                  key={column.type}
                  type={column.type}
                  cards={column.cards}
                  registry={registry}
                  activeTarget={activeTarget}
                  mode={mode}
                  onActiveTargetChange={setActiveTarget}
                />
              ))}
            </div>
          ))}
        </div>
      </CardBandContext.Provider>
    </div>
  )
}

/** The Leadership-granted permanent fields (`grantedBy` set), paired into rows: the n-th granted
 *  crystal field beside the n-th granted gas field, so each sits in its own type's column. */
function grantedFieldRows(
  cards: readonly ResourceCardState[],
): { crystal?: ResourceCardState; gas?: ResourceCardState }[] {
  const granted = cards.filter((c) => c.grantedBy !== undefined)
  const crystal = granted.filter((c) => c.type === 'crystal')
  const gas = granted.filter((c) => c.type === 'gas')
  return Array.from({ length: Math.max(crystal.length, gas.length) }, (_, i) => ({ crystal: crystal[i], gas: gas[i] }))
}

/** A same-planet same-type stack of detail cards (reuses `stackOffset`, at the detail width).
 *  An empty column still reserves space so crystal/gas stay in aligned columns. */
function DetailColumn(props: {
  type: ResourceType
  cards: ResourceCardState[]
  registry: SnapRegistry
  activeTarget: string | null
  mode: ResourceModalMode
  onActiveTargetChange: (targetId: string | null) => void
}) {
  const { type, cards, registry, activeTarget, mode, onActiveTargetChange } = props
  const { widthPx, heightPx } = useDetailCardSize()
  const stripHeight = resourceFieldHeightPx(type, widthPx)
  const stackHeight =
    cards.length === 0 ? heightPx : heightPx + stackOffset(cards.length - 1, stripHeight)

  return (
    <div className="resource-modal__column" style={{ width: widthPx, height: stackHeight }}>
      {cards.map((card, i) => (
        <DetailCard
          key={card.id}
          card={card}
          registry={registry}
          offsetTop={stackOffset(i, stripHeight)}
          zIndex={i + 1}
          active={activeTarget === card.id}
          stripHeightPx={stripHeight}
          mode={mode}
          onActiveTargetChange={onActiveTargetChange}
        />
      ))}
    </div>
  )
}
