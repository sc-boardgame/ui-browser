/**
 * Parent of the two coordinated build modals — the single component a trigger mounts. When
 * `buildStore.open` is true it renders BOTH modals together (per the brief they open as a pair):
 * the building modal far-RIGHT and the staging modal CENTER-TOP, wrapped in a
 * `<BuildDragProvider>` so a tile dragged out of the building modal can be dropped into the staging
 * area (they live in separate `<Modal>` portals, bridged by the drag controller + the
 * `stagingDropTarget` singleton).
 *
 * Both `<Modal>`s use `dismissOnClickAway={false}` + `dismissOnEscape={false}` (brief requirement)
 * so neither closes the other, and interacting with the map behind them doesn't close them — only
 * each modal's own `×` (which closes the whole overlay) does. This is a client-only prototype:
 * everything it touches is the local `buildStore`; nothing is sent to the server.
 *
 * [Iteration 4, item 1 — docs .../iteration4/01 §4] The build overlay also drives the resource
 * detail modal's open state from ITS OWN mount/unmount lifecycle (a plain `useEffect`), not from
 * inside `buildStore.openOverlay`'s `set` — a zustand setter reaching into another store is the
 * kind of hidden coupling this repo avoids everywhere else. The effect is declared above the
 * `if (!open) return null` guard so hook order never depends on `open` (React rule); the guard
 * inside the effect body is what actually skips the no-op case.
 *
 * [Iteration 4, item 4 — docs .../iteration4/03 §9] The SAME effect's cleanup also clears
 * `buildStagingStore` — the build overlay closing must not let a staged-but-uncommitted worker
 * assignment survive into the next time it opens (doc 03's acceptance: "closing and reopening the
 * build overlay does not resurrect stale staged workers").
 *
 * [Iteration 4, item 5 — docs .../iteration4/04 §6] …and `placementStore.clearPending()`, the
 * belt-and-braces safety net for the one path that could leak a provisional unit: a hard failure
 * mid-await (torn-down session, navigation). Every pending entry is otherwise created AND removed
 * inside one awaited `submitBuildPlacement`, so no `gameStore.seed`/`viewSeq` subscription is
 * needed to reap them — that would be a second update path of exactly the kind hookup guide §2.4
 * forbids.
 *
 * While a placement drag is in flight both modals get the `hud-modal--placement-drag` modifier so
 * they fade back and let the real model on the board show through (doc 04 §4.2); the resource
 * modal does the same from `ResourceSummaryPanel`, which owns its own `<Modal>`.
 *
 * [Iteration 5, Stream 8 part B — docs .../iteration5/09 §1/§2.1] **Live mode only** (§8): the
 * overlay's visible PAGE is derived from the live wire view's `Frame.BuildFrame.step`
 * (`useOverlayPage()`, never a local page counter), and a step CHANGE — from anywhere, not just
 * this session's own Next-step click — clears the cart/pending placement/staged workers
 * (`buildStepFlow.handleBuildStepChange`). `prevPageRef` is seeded with the FIRST observed page (at
 * mount) rather than `null`, so mounting on an already-open step never fires a spurious clear —
 * `buildStore.openOverlay`'s own "cart deliberately NOT cleared on open" contract (above) stays
 * true in live mode too; only a REAL transition clears. A transition INTO "no BuildFrame at all"
 * (the order closed, doc 09 §1's "no BuildFrame came back") also closes the overlay — the same
 * effect, not a second one. Mock mode is untouched: `useOverlayPage()` returns `null`
 * unconditionally there (gated at the hook's own entry via `useIsLiveMode()`, per hookup guide
 * §3.4), so `handleBuildStepChange(null, null, ...)` is always a no-op and this effect never fires.
 *
 * [Iteration 6, Stream D1 — docs .../iteration6/06-build-resource-modal-fixes.md §1] The SAME
 * effect now also OPENS the overlay: `buildOverlayLifecycleAction(prev, page, changed)` is the
 * mirror image of the close rule above — a real transition FROM no page TO a page (a fresh Build
 * order just opened for this viewer) calls `openOverlay()`, and the resource detail modal comes
 * along for free via the effect just above (it reacts to `open` becoming `true`). This component
 * is mounted unconditionally by its parent (`hud/bottom/BuildableUnits.tsx` renders `<BuildOverlay
 * />` as a plain sibling, never behind an `if`), which is what lets this effect run and observe a
 * step CHANGE even while the overlay itself is currently closed — the precondition an auto-*open*
 * needs that an auto-*close* (already open, by definition) never had to worry about. Steady state
 * never re-fires either branch: dismissing the overlay with its own `×` while the order stays open
 * does not change `page`, so `changed` stays `false` — this is the property that keeps the `×`
 * able to actually dismiss the overlay instead of having it spring back on the next render. See
 * `buildOverlayLifecycleAction`'s own doc comment (`buildStepFlow.ts`) for the full account,
 * including the documented, deliberate non-firing on a browser reload mid-Build-order (the
 * `prevPageRef` seeding above already covers why).
 *
 * [Iteration 6, Stream H1 — docs .../iteration6/10-technology-purchase.md §2] `useOverlayPage()`
 * (renamed from `useBuildPage()`) now ALSO derives a page from a Research order's own `TECHNOLOGY`
 * step, so this same auto-open/clear-on-change machinery opens/closes the overlay for a Research
 * order with no changes needed here — the effects above are keyed purely on the derived `page`
 * value, never on which frame kind produced it. This file renders only `BuildingModal`'s three
 * Build-page bodies; the Technology page body is a sibling stream's addition (doc 10 §3).
 *
 * [Iteration 6, Stream I-a — docs .../iteration6/11-strategy-payment.md §2–§4] `useOverlayPage()`
 * widens a THIRD time, to `'STRATEGY'` (derived from a `RegroupingFrame`, not any order — see
 * `buildStepFlow.ts`'s header) — the SAME auto-open/auto-close/clear-on-change machinery above
 * fires identically for it, with zero new lifecycle code. The one thing this component DOES
 * special-case: the staging modal is NOT mounted for `'STRATEGY'` (below) — Industrial
 * Strategy buys nothing, so there is no cart to park in it, and its own Requested/Available cost
 * readout would show a misleading `0/0` (it sums `buildStore.items`, which stays empty on this
 * page) rather than the card's actual printed cost. The resource modal still opens automatically
 * via the effect above (unconditional on which page), which is the ONLY modal doc 11 §3's
 * recommended shape actually needs beside the Building modal's own cost readout.
 *
 * [Iteration 11, M5 — docs `.../iteration11/03-resolution-kinds/10-purchaseTechnology.md`] Closes
 * the card-funded technology purchase's own auto-open gap (`10-known-limitations.md:613-620`)
 * WITHOUT widening `overlayPageForFrame`: a new effect (below) watches
 * `uiStore.buildOverlayOpenRequest`, a pulse the event-card options row bumps after the player
 * SELECTS Technological Advance/Breakthrough in the tray, and calls `openOverlay()` — the same
 * open this component already exposes to `hud/bottom/BuildableUnits.tsx`'s manual "Build" button.
 * See that effect's own comment for the full account of why a `state/`-bridge field is needed at
 * all (`live/** ↛ hud/**`).
 */
import { useEffect, useRef } from 'react'
import { Modal } from '../common/Modal'
import { useGameStore } from '../../state/gameStore'
import { useUiStore } from '../../state/uiStore'
import { useBuildStagingStore } from '../../state/buildStagingStore'
import { usePlacementStore } from '../../state/placementStore'
import { PLACEMENT_DRAG_MODAL_CLASS } from './placementModalClass'
import { factionColorFromHeroArt, leaderSlugFromHeroArt, RACE_BY_SLUG } from '../../state/factions'
import { useBuildStore } from './buildStore'
import { availableBuildTracks } from './buildAvailability'
import { useOverlayPage } from '../../live/liveReact'
import { buildOverlayLifecycleAction, handleBuildStepChange } from '../../live/buildStepFlow'
import { BuildDragProvider } from './BuildDragContext'
import { BuildingModal } from './BuildingModal'
import { StagingModal } from './StagingModal'
import { INVENTORY_PLACEMENT, STAGING_PLACEMENT } from './buildLayout'
import './BuildOverlay.css'

export function BuildOverlay() {
  const open = useBuildStore((s) => s.open)
  const closeOverlay = useBuildStore((s) => s.closeOverlay)
  const openOverlay = useBuildStore((s) => s.openOverlay)

  const players = useGameStore((s) => s.players)
  const localPlayerId = useGameStore((s) => s.localPlayerId)
  const catalog = useGameStore((s) => s.catalog)
  const buildingLevels = useGameStore((s) => s.localPlayer.buildingLevels)

  const me = players.find((p) => p.id === localPlayerId)
  const leaderSlug = leaderSlugFromHeroArt(me?.heroArt)
  const race = RACE_BY_SLUG[leaderSlug]
  const color = factionColorFromHeroArt(me?.heroArt)

  // Discrete (drag start/end only) — never a per-move subscription.
  const placementDragging = usePlacementStore((s) => s.drag !== null)
  const dragClass = placementDragging ? PLACEMENT_DRAG_MODAL_CLASS : undefined

  // [Iteration 5, doc 09 §1/§2.1; widened Iteration 6 doc 10 §2] `null` unconditionally in mock
  // mode (§8) or when there is no open BuildFrame/ResearchFrame right now — see this file's header
  // for the full derivation story.
  const page = useOverlayPage()
  const prevPageRef = useRef(page) // seeded with the FIRST observed page — see header comment

  // [Iteration 6, Stream J3 — doc `.../iteration6/12-inventory-overlay.md` §3] The two modals now
  // want DIFFERENT shapes of the same roster, so it is resolved twice rather than once:
  //
  //  - `catalogTracks` — the STATIC, unfiltered per-race roster, straight to the Inventory. Its
  //    Units page is a browsable catalogue that must be able to render a NOT-yet-unlocked unit
  //    (greyed, "Requires Barracks 2"), which a pre-filtered list can never do. It classifies the
  //    roster itself via `buildUnitRoster` — same `buildingLevels`, same comparison, different
  //    answer shape. See `buildAvailability.ts`'s header.
  //  - `tracks` — the same roster filtered by `availableBuildTracks` to what THIS player has
  //    actually built, threaded into `StagingModal` purely as `buildCost.unitCostFromTracks`'s
  //    unit→cost lookup table. Unchanged, byte for byte, by this milestone: only an unlocked unit
  //    can ever be staged, so the filter can never lose a row that readout needs.
  //
  // (`availableBuildTracks`'s header records the live defect the filter closed: the modal used to
  // render `catalog.buildTracks[race]` unfiltered, showing every unit on every track as though
  // every building were at its max level. The Inventory does NOT reopen it — it renders the same
  // per-player fact as an explicit locked STATE instead of a filter, which is what the original
  // complaint ("the available units are not correct") actually asked for.)
  const catalogTracks = catalog.buildTracks[race] ?? []
  const tracks = availableBuildTracks(catalogTracks, buildingLevels)
  const raceCosts = catalog.raceBuildCosts[race] ?? {
    worker: { crystal: 0, gas: 0 },
    transport: { crystal: 0, gas: 0 },
    base: { crystal: 0, gas: 0 },
  }

  useEffect(() => {
    if (!open) return
    useUiStore.getState().openResourceModal('build')
    return () => {
      useUiStore.getState().closeResourceModalIfBuildOwned()
      useBuildStagingStore.getState().clear()
      usePlacementStore.getState().clearPending()
    }
  }, [open])

  // [Iteration 5, doc 09 §2.1] Keyed on the DERIVED STEP, not the Next-step button's click handler
  // — see the header comment for why. Runs whether or not the overlay is currently open (the ref
  // must stay live so a step change while CLOSED doesn't get misread as a change on the next
  // reopen); the clearing calls themselves are harmless no-ops against an already-empty
  // cart/pending/staging.
  useEffect(() => {
    const prev = prevPageRef.current
    prevPageRef.current = page
    const changed = handleBuildStepChange(prev, page, {
      clearItems: () => useBuildStore.getState().clearItems(),
      clearPending: () => usePlacementStore.getState().clearPending(),
      clearStaging: () => useBuildStagingStore.getState().clear(),
    })
    // doc 09 §1 / doc 06 §1.2 (Iteration 6, Stream D1): `buildOverlayLifecycleAction` derives both
    // halves from the same (prev, next, changed) observation — 'close' when a real transition
    // lands on "no BuildFrame" (the order closed), 'open' when a real transition moves FROM no
    // page TO a page (a fresh Build order just opened for this viewer; the resource modal comes
    // along for free via the effect above, which reacts to `open`). Neither ever fires on steady
    // state, which is what keeps the overlay dismissible: closing it with its own `×` while the
    // order stays open does not change `page`, so `changed` is false and nothing re-fires.
    const action = buildOverlayLifecycleAction(prev, page, changed)
    if (action === 'close') closeOverlay()
    if (action === 'open') openOverlay()
  }, [page, closeOverlay, openOverlay])

  // [Iteration 11, M5 — `.../iteration11/03-resolution-kinds/10-purchaseTechnology.md`] A player
  // who selects Technological Advance/Breakthrough in the event-card tray needs THIS overlay
  // opened, but the button that asks (`live/hud/EventCardOptionsRow.tsx`) may never import this
  // file's `buildStore` directly — `live/**` never imports `hud/**`
  // (`src/live/importBoundary.test.ts` rule 2). It posts the request through
  // `uiStore.buildOverlayOpenRequest` instead, the state/-bridge shape `01-architecture.md` §2.1
  // names for exactly this situation (a `live/**` trigger actionable only by a `hud/**`
  // component). This component is already mounted unconditionally (this file's own header), so
  // the effect below is always live to observe the request even while the overlay is currently
  // closed — the same precondition the step-change effect above already relies on. A PULSE
  // (compare-by-ref, mirroring `prevPageRef` above) rather than a boolean, so a request can never
  // be silently missed between renders. It never selects a PAGE: `legal`/the wire view still do
  // that — the request simply opens the overlay, and `BuildingModal.tsx`'s existing
  // `cardFundedPage` derivation (`page === null && cardFundedOffers.length > 0`) takes it from
  // there exactly as it already does for a player who opens the overlay themselves.
  // `overlayPageForFrame` is untouched by this addition.
  const buildOverlayOpenRequest = useUiStore((s) => s.buildOverlayOpenRequest)
  const prevOpenRequestRef = useRef(buildOverlayOpenRequest)
  useEffect(() => {
    if (buildOverlayOpenRequest === prevOpenRequestRef.current) return
    prevOpenRequestRef.current = buildOverlayOpenRequest
    openOverlay()
  }, [buildOverlayOpenRequest, openOverlay])

  if (!open) return null

  // [Iteration 6, Stream I-a] The Strategy page has nothing to park — see this file's header.
  const isStrategy = page === 'STRATEGY'

  return (
    <BuildDragProvider>
      <Modal
        open
        onClose={closeOverlay}
        ariaLabel={isStrategy ? 'Build — strategy' : 'Build — buildings'}
        placement={INVENTORY_PLACEMENT}
        dismissOnClickAway={false}
        dismissOnEscape={false}
        className={dragClass}
      >
        <BuildingModal
          race={race}
          color={color}
          leaderSlug={leaderSlug}
          tracks={catalogTracks}
          raceCosts={raceCosts}
        />
      </Modal>

      {!isStrategy && (
        <Modal
          open
          onClose={closeOverlay}
          ariaLabel="Build — staging"
          placement={STAGING_PLACEMENT}
          dismissOnClickAway={false}
          dismissOnEscape={false}
          className={dragClass}
          /* [maintainer] *"there should be only one close button for the entire inventory (all 3
             panels)"*. The three panels are one surface that opens and closes as a unit — this
             `onClose` is `closeOverlay`, exactly the same handler the Inventory panel's own `×`
             already calls — so three crosses were three controls for one action, and the player
             had to learn that any of them did the whole thing rather than just its own panel. The
             Inventory (right, the largest and the one the overlay is named for) keeps the `×`; this
             panel and the Resources panel drop theirs.

             `showClose={false}` is the prop that already exists for exactly this — see its doc
             comment on `ModalProps`; `<CombatViewport>` is the other consumer. Dismissal is
             otherwise untouched: click-away and Escape were already `false` on both panels, so the
             surviving `×` is the only exit either way, which is the point. */
          showClose={false}
        >
          <StagingModal
            race={race}
            color={color}
            leaderSlug={leaderSlug}
            tracks={tracks}
            raceCosts={raceCosts}
          />
        </Modal>
      )}
    </BuildDragProvider>
  )
}
