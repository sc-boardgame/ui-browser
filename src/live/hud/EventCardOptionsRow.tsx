/**
 * EventCardOptionsRow — R4's "the selected event card's options, in the button area" (iteration 11,
 * M3; doc `.../iteration11/01-architecture.md` §2.2).
 *
 * A **gesture-owned row**, rendered by `CommandsArea.tsx` in its own block on
 * `StartingForcesConfirmRow`'s exact precedent (`CommandsArea.tsx:147-174`, rendered at `:213-217`):
 * it reads its own source (`useEventCardPlayOptions()` → the pure `live/eventCardPlay.ts`), is
 * **not** produced by `commandsAreaEntries`, and its command types stay in `EXCLUDED_COMMAND_TYPES`
 * with reason strings that name this row by name. So it is a *sibling surface* architecturally —
 * its own source, its own store, its own tests — while being *the same bar* on screen, which is
 * what R4's own words ("options in the button area", singular) ask for.
 *
 * **Why not an entry in `commandsAreaEntries`' flat list** (`01-architecture.md` §2.2, four
 * reasons, condensed): the governing rule puts a command with a board target on the board and this
 * one now has one (`12-live-map.md:668-671`); "every command has exactly one surface" forbids
 * doing both, learned from the `UseIndustrialStrategy` two-Decline-buttons defect (`:751-753`);
 * and `commandsAreaEntries` structurally cannot express options scoped to a *selection* — it is a
 * flat, single-level narrowing of `legal` whose rows submit directly (`commandsArea.ts:351-354`).
 *
 * ── The three things this component must never do ───────────────────────────────────────────
 *  1. **No Decline affordance.** `DeclineEventCards` already reaches the Commands bar unaided
 *     (`commandsArea.ts:107`, prompted at `:307-311`) and has no board target, so the bar is its
 *     one correct surface. A second one here would be the `UseIndustrialStrategy` defect for the
 *     third time and the `DeclineBasePlacement` decision for the second (README D2). Pinned by a
 *     named negative test.
 *  2. **No `openConfirmFor`.** Both in-scope commands carry `editable: ['eventCardResolution']`,
 *     so `submitAndReport` would hand them to the console's `ResolutionEditor` — the surface this
 *     iteration exists to stop needing. Every button goes through `submitEventCardOption`, which
 *     throws on anything outside the three in-scope types (`01-architecture.md` §4.4).
 *  3. **No constructed command.** Every button submits a `Command` carried by reference out of
 *     `liveStore.legal` by `eventCardPlay.ts`. Nothing here builds, narrows or substitutes one.
 *
 * ── Honest degradation, rendered ────────────────────────────────────────────────────────────
 * `{kind:'unsupported'}` renders the plan's own reason as a plain, non-lying line, followed by the
 * offered answers the plan lists (`plan.options`, each a `legal` element by reference) as ordinary
 * buttons. There is no console escape hatch: everything playable is playable from this bar. The
 * card itself stays in the tray, still visible and still selectable.
 *
 * ── `{kind:'form'}` ────────────────────────────────────────────────────────────────────────────
 * Surprise Assault / Inspiring Leadership compose in this bar (`EventCardFormRows.tsx`), keyed by
 * the selected card so a new selection starts from scratch.
 *
 * Position-agnostic on purpose (no `position`/`bottom`/anchoring of its own) so that if the
 * maintainer prefers a visually distinct second strip, the change is one mount point and one CSS
 * rule — `01-architecture.md` §2.2's own stated alternative, and `06-open-questions.md` Q1.
 *
 * ── The `handoff` plan (M5/M6b), and its M12 correction ─────────────────────────────────────────
 * `{kind:'handoff', target:'overlayTechnology'|'overlayUpgrades'}` (Technological
 * Advance/Breakthrough and Base Construction/Brilliant Engineering) hands off to the Build
 * overlay. **[Iteration 12, M12 — CORRECTION over M5/M6b's own doc, which is below for history]**
 * M5/M6b originally rendered a real button here (*"Buy a technology…"* / *"Buy a building or
 * module…"*) that did nothing but bump `uiStore.buildOverlayOpenRequest`. That button is now
 * GONE: selecting the card is already an unambiguous statement of intent
 * (`01-event-card-action-matrix.md` §4.5), so this component bumps the SAME request itself, the
 * instant the plan becomes one of these two handoffs — see this file's own M12 section at the
 * bottom (`usePurchaseHandoffAutoOpen`) — and both targets render nothing but the plain hint line
 * every other handoff target already used. This is the exact `grantedUnitStaging` idiom described
 * next, one milestone later: *"the overlay opens itself; a button that also 'opens' it would be
 * the same two-surfaces defect from the other direction."* The bridge itself is UNCHANGED — still
 * a plain store write, never a submit (`01-architecture.md` §4.4's narrowness rule is about
 * SUBMITTING, which this never does), still crossing to `hud/build/BuildOverlay.tsx`'s own effect
 * because `live/hud/**` may never import `hud/build/buildStore` directly
 * (`src/live/importBoundary.test.ts` rule 2), and WHICH page opens is still `legal`'s call
 * (`BuildingModal.tsx`'s `page === null` fallbacks) — this component still never touches
 * `overlayPageForFrame`.
 *
 * *(M5's original account, for the historical record: "the click instead bumps
 * `uiStore.buildOverlayOpenRequest`… opening the overlay is page-agnostic, per this milestone's
 * own brief." M6b's account was the exact same sentence one target over. Both are true of the
 * BRIDGE today; only the trigger — a click vs. an effect — changed.)*
 *
 * ── `grantedUnitStaging` renders a HINT, not a button (defect fix over M3×M7) ───────────────────
 * `EventCardStaging.tsx` (`hud/event/`) opens itself, unconditionally, off the SAME `legal`
 * presence the classifier is reading to produce this very plan — see that component's header,
 * *"'Open' is emergent, not an action... There is no `openStaging()` anywhere in this repo."* By
 * the time this plan exists, the staging tiles are already on screen. A button that "opens" them
 * would be a second affordance for the one thing the tray selection already did — exactly the
 * two-surfaces defect this fix removes (README D1/D2). So it falls through to the plain hint line
 * below, same as every handoff target now does (M12), and `eventCardPlay.ts` gives it hint text
 * that says so (`HINT_GRANTED_UNIT_STAGING`) rather than the old "use the console for now" line.
 *
 * ── [Iteration 12, M1] The `branch` and `target` plans ───────────────────────────────────────────
 * Two more branches, and the governing rule is the one this whole iteration derives from: *the
 * button area is for actions with no board referent; anything that names a thing on the board is
 * chosen by pointing at that thing.* So this component grows NO list of board things. What it
 * renders for the two new plans is exactly the three surfaces the button area keeps
 * (`02-architecture.md` §5):
 *
 *  - **`target`** → the plan's `abstentions` (Rich Vein's *"don't un-deplete anything"*, The End
 *    Draws Near's *"take 1 conquest point"* — real offered options that have no board referent by
 *    definition), plus one line saying what to point at, plus **Cancel**. The targets themselves are
 *    on the map; enumerating them here too would be hazard H2 — two surfaces for one `legal` fact,
 *    which is the exact defect iteration 11 shipped.
 *  - **`branch`** → one row per branch (R-D: *"first choose via buttonarea what you want to do, then
 *    execute corresponding ui interaction"*). A branch is the choice between two KINDS of action and
 *    has no board referent either, which is why it is legitimately a button row. **Pressing one
 *    submits nothing** — it records the branch and, critically, the `ResolutionModel` it came from
 *    (hazard H10) — and the board takes over.
 *
 * **Cancel is not optional.** `eventCardTrayToggleVisible` returns `false` once a card is selected,
 * so once the tray auto-hides there is no other way back to the card row (`02-architecture.md`
 * §4.1). It clears the tray selection, which un-hides the tray and clears the composition through
 * `EventCardTray.tsx`'s existing effects — one store write, no second lifetime to maintain.
 *
 * Neither new branch marks a surface root with `data-event-card-surface`: both render INSIDE
 * `CommandsArea`'s `.live-commands` bar, which already carries it (`CommandsArea.tsx:223`), and
 * `isEventCardSelectionSurface` walks ancestors with `closest()`. `EventCardOptionsRow.gesture
 * .test.tsx` proves that with a real `pointerdown` + `click` rather than trusting the reading (H1).
 *
 * ── [Iteration 12, M4] `target`'s Confirm row, when `compose` is non-null ───────────────────────
 * A single-click `target` plan (`compose: null`) is unchanged by this milestone. When the plan is a
 * COMPOSITION — the player accumulates targets on the board via `eventCardComposeStore.toggle`
 * (written by the map's click handler, read here) — one more row appears between the abstentions and
 * Cancel: `ConfirmComposeRow`. It is disabled outside `[compose.min, compose.max]` and, when pressed,
 * calls `compose.confirm(picked)` — the ONE function (built in `eventCardPlay.ts`'s own M4 section)
 * that matches the picks against the real offered candidates and calls
 * `toResolution`/`withResolution` against the model and carrier that plan was built from (hazard
 * H10 — never re-derived here). Still inside `.live-commands`, so it inherits
 * `data-event-card-surface` the same way the `branch`/`target` rows above already do.
 */
import { useEffect } from 'react'
import { useUiStore } from '../../state/uiStore'
import {
  confirmEventCardTransportRelocate,
  eventCardTransportRelocateInfo,
  submitEventCardOption,
} from '../liveGestures'
import type { EventCardTransportRelocateInfo } from '../liveGestures'
import { useLiveStore } from '../liveStore'
import type { EventCardComposeSession, EventCardPlayPlan } from '../eventCardPlay'
import { HINT_TARGET_BY_KIND, LABEL_CANCEL_TARGETING, LABEL_CONFIRM_COMPOSE } from '../eventCardPlay'
import { useEventCardPlayStore } from './eventCardPlayStore'
import { useEventCardComposeStore } from './eventCardComposeStore'
import { ExecuteLeadershipCardFormRows, RelocateUnitsFormRows } from './EventCardFormRows'
import './EventCardOptionsRow.css'

/** [Iteration 12, M1] The way back — see `LABEL_CANCEL_TARGETING`'s own header. Clearing the tray
 *  selection is the WHOLE action: `EventCardTray.tsx`'s existing effects turn that one store write
 *  into "the tray reappears and the composition is dropped", so there is no second lifetime here
 *  that could fall out of step with the tray's. */
function cancelTargeting(): void {
  useEventCardPlayStore.getState().clearSelection()
  useEventCardComposeStore.getState().clear()
}

function CancelTargetingRow() {
  return (
    <button
      type="button"
      className="live-commands__row event-card-options__cancel"
      onClick={cancelTargeting}
    >
      {LABEL_CANCEL_TARGETING}
    </button>
  )
}

/**
 * [Iteration 12, M4] The multi-area composer's Confirm row — only rendered when the current
 * `target` plan's `compose` is non-null (`04-milestones.md` §2.6 M4's "done when").
 *
 * Reads `picked` through the HOOK (not `.getState()`) so the button's enabled state and its count
 * re-render as the player clicks areas on the map — the map writes `picked` via
 * `eventCardComposeStore.toggle`, this row only reads it.
 *
 * Pressing it calls `compose.confirm(picked)` — the ONE function that knows how to match `picked`
 * against the real offered candidates and call `toResolution`/`withResolution` (hazard H10: `model`
 * is bound inside that closure at plan-build time and never re-derived here). `null` back means the
 * picks are out of bounds or matched nothing real; nothing is submitted either way without a
 * command in hand.
 */
function ConfirmComposeRow({ compose }: { compose: EventCardComposeSession }) {
  const picked = useEventCardComposeStore((s) => s.picked)
  const inBounds = picked.length >= compose.min && picked.length <= compose.max
  return (
    <button
      type="button"
      className="live-commands__row event-card-options__confirm"
      disabled={!inBounds}
      onClick={() => {
        const command = compose.confirm(picked)
        if (command) void submitEventCardOption(command)
      }}
    >
      {LABEL_CONFIRM_COMPOSE} ({picked.length}/{compose.max})
    </button>
  )
}

/**
 * [Iteration 12, M10b] The relocate branch's own Confirm row — closes the gap M10 deliberately left
 * open (`liveGestures.ts`'s `confirmEventCardTransportRelocate` doc comment: *"this milestone's own
 * file-ownership row… lists no HUD component… wiring an actual button is
 * `EventCardOptionsRow.tsx`/`EventCardStaging.tsx` territory"*). The `gainTransports` sibling of
 * this row, `ConfirmTransportGainRow`, lives in `hud/event/EventCardStaging.tsx` because that
 * branch's affordance IS a staging tile; this branch's affordance is dragging an EXISTING transport
 * marker already on the board (`RouteMarkers.tsx`), which has no staging surface to sit beside — so
 * this row lives here instead, beside the branch buttons that put the player into this mode.
 *
 * **Why not a NEW `plan.kind`, and why not `ConfirmComposeRow` reused:** Emergency Rerouting's plan
 * stays `{kind:'branch'}` even after a branch is chosen — `eventCardPlay.ts`'s `branchPlanFor` never
 * reads `eventCardComposeStore.branch` at all, proved by `EventCardOptionsRow.branch.test.tsx`'s own
 * "the row survives its own pointerdown" case — so there is no `{kind:'target', compose}` plan for
 * this session to ride on. Reusing `ConfirmComposeRow` would mean inventing a fake
 * `EventCardComposeSession.confirm` that reimplements `buildRelocateTransportsCommand` here, which
 * is exactly the H10 re-derivation this milestone's brief forbids — so this calls the ONE exported
 * function, `confirmEventCardTransportRelocate`, and touches no model at all.
 *
 * This is its own small subscribing component (not a plain read inside the `branch` case below), on
 * `hud/event/EventCardStaging.tsx`'s own local-hook precedent (`useEventCardTransportGainInfo`):
 * it subscribes to every store fact that can change the answer — `legal`, the tray's selection, and
 * the compose session's `branch`/`model`/`picked` — then reads the answer SYNCHRONOUSLY through
 * `eventCardTransportRelocateInfo()` (hazard H7 — never cache the session itself in React state).
 * `info` is `null` whenever there is no active `relocateTransports` session (no card selected, a
 * DIFFERENT branch chosen — M9's "gain" — or the "move" branch never chosen at all), so this row
 * renders nothing outside the one case it exists for. The label reuses `LABEL_CONFIRM_COMPOSE`, the
 * SAME UI-chrome string `ConfirmComposeRow` already prints — never a new hand-written one.
 */
function useEventCardTransportRelocateInfoLive(): EventCardTransportRelocateInfo | null {
  useLiveStore((s) => s.legal)
  useEventCardPlayStore((s) => s.selectedCardId)
  useEventCardComposeStore((s) => s.branch)
  useEventCardComposeStore((s) => s.model)
  useEventCardComposeStore((s) => s.picked)
  return eventCardTransportRelocateInfo()
}

function ConfirmTransportRelocateRow() {
  const info = useEventCardTransportRelocateInfoLive()
  if (!info) return null
  return (
    <button
      type="button"
      className="live-commands__row event-card-options__confirm"
      disabled={!info.canConfirm}
      onClick={confirmEventCardTransportRelocate}
    >
      {LABEL_CONFIRM_COMPOSE} ({info.pickedCount}/{info.max})
    </button>
  )
}

export function EventCardOptionsRow({ plan }: { plan: EventCardPlayPlan }) {
  // [Iteration 12, M12] Called unconditionally, before any of the kind-narrowed early returns
  // below, per the Rules of Hooks — see this file's own M12 section at the bottom for what it
  // does and why it is safe against the open/close loop hazard.
  usePurchaseHandoffAutoOpen(plan)
  const selectedCardId = useEventCardPlayStore((s) => s.selectedCardId)

  if (plan.kind === 'confirm') {
    return (
      <button
        type="button"
        className="live-commands__row"
        onClick={() => void submitEventCardOption(plan.command)}
      >
        {plan.label}
      </button>
    )
  }

  if (plan.kind === 'form') {
    return plan.form.kind === 'relocateUnits' ? (
      <RelocateUnitsFormRows key={selectedCardId ?? ''} form={plan.form} />
    ) : (
      <ExecuteLeadershipCardFormRows key={selectedCardId ?? ''} form={plan.form} />
    )
  }

  if (plan.kind === 'pick') {
    return (
      <>
        {plan.options.map((option, i) => (
          <button
            key={`event-card-option-${i}`}
            type="button"
            className="live-commands__row"
            onClick={() => void submitEventCardOption(option.command)}
          >
            {option.label}
          </button>
        ))}
      </>
    )
  }

  // [Iteration 12, M1] R-D's branch step. Pressing a row records the branch AND the
  // `ResolutionModel` it represents — one call, because recording one without the other is exactly
  // the H10 failure `toResolution` throws on — and SUBMITS NOTHING. The board takes over from here.
  if (plan.kind === 'branch') {
    return (
      <>
        {plan.options.map((option, i) => (
          <button
            key={`event-card-branch-${i}`}
            type="button"
            className="live-commands__row"
            onClick={() => useEventCardComposeStore.getState().setBranch(option.kind, option.model)}
          >
            {option.label}
          </button>
        ))}
        {/* [Iteration 12, M10b] Only renders once the "move" branch is chosen AND at least one
            transport has been dragged — see this row's own doc comment for why it lives here
            rather than on a `target`/`compose` plan. */}
        <ConfirmTransportRelocateRow />
        <CancelTargetingRow />
      </>
    )
  }

  // [Iteration 12, M1] The board is the input surface. Deliberately NO list of targets here — they
  // are on the map, and a second list would be hazard H2. What stays is the honest remainder: the
  // genuine no-referent options, one line saying what to point at, and the way back.
  if (plan.kind === 'target') {
    return (
      <>
        <div className="event-card-options__hint">{HINT_TARGET_BY_KIND[plan.targetKind]}</div>
        {plan.abstentions.map((option, i) => (
          <button
            key={`event-card-abstention-${i}`}
            type="button"
            className="live-commands__row"
            onClick={() => void submitEventCardOption(option.command)}
          >
            {option.label}
          </button>
        ))}
        {/* [Iteration 12, M4] The multi-area composer's Confirm row — only when this plan is a
            composition (`plan.compose !== null`); a single-click target plan never renders it. */}
        {plan.compose && <ConfirmComposeRow compose={plan.compose} />}
        <CancelTargetingRow />
      </>
    )
  }

  if (plan.kind === 'handoff') {
    // [Iteration 12, M12] Every handoff target renders the SAME plain hint line now, `overlayTechnology`
    // /`overlayUpgrades` included — `usePurchaseHandoffAutoOpen` above already opened the Build
    // overlay for those two, and `grantedUnitStaging`'s own staging area already opens itself off
    // the same `legal` fact. A button here for either would be hazard H2 — a second surface for
    // one `legal` fact — so there is exactly one: the effect (or, for `grantedUnitStaging`, the
    // staging component's own self-gate).
    return <div className="event-card-options__hint">{plan.hint}</div>
  }

  return (
    <>
      <div className="event-card-options__hint">{plan.reason}</div>
      {plan.options.map((option, i) => (
        <button
          key={`event-card-offer-${i}`}
          type="button"
          className="live-commands__row"
          onClick={() => void submitEventCardOption(option.command)}
        >
          {option.label}
        </button>
      ))}
    </>
  )
}

// ═══════════════════════════════════════════════════════════════════════════════════════════════
// [Iteration 12, M12 — doc `.../iteration12/01-event-card-action-matrix.md` §4.5] The purchase
// handoff's own auto-open effect. Own headed section, appended below everything else in this
// file; nothing above this line (other than the one `usePurchaseHandoffAutoOpen(plan)` call site
// inside `EventCardOptionsRow`, commented there) belongs to M12.
// ═══════════════════════════════════════════════════════════════════════════════════════════════

/**
 * Opens the Build overlay itself the instant the selected card's plan becomes a purchase handoff
 * (`overlayTechnology`/`overlayUpgrades`) — the granted-unit staging area's own idiom
 * (`EventCardStaging.tsx`'s header: *"'Open' is emergent, not an action"*), applied to the ONE
 * other handoff family that used to need a press. Bumps the exact same
 * `uiStore.buildOverlayOpenRequest` pulse the old button used to bump on click
 * (`hud/build/BuildOverlay.tsx`'s own request-watching effect, unchanged by this milestone) — only
 * the TRIGGER moved, from a `pointerdown`/`click` to this effect.
 *
 * ── Why this can never become an open/close loop (the hazard this milestone's brief names as the
 *    most likely way it goes wrong) ──────────────────────────────────────────────────────────────
 * The effect's dependency array is two PRIMITIVES — `isPurchaseHandoff` (a boolean) and
 * `selectedCardId` (the tray's own selection cursor) — never the `plan` object itself, which is a
 * fresh value every render. So the effect only re-fires on a genuine EDGE: the plan just became
 * one of these two handoffs, or the player selected a DIFFERENT card that also is one. It does
 * NOT re-fire on:
 *
 *  - an unrelated re-render while the SAME card stays selected and the plan stays the SAME handoff
 *    (a new `legal` frame, a sibling store update, …) — `isPurchaseHandoff` and `selectedCardId`
 *    both compare equal to their previous values, so React skips the effect entirely;
 *  - the player closing the overlay with its own `×` (`buildStore.closeOverlay()`) — that write
 *    lives entirely in `hud/build/buildStore`, which this effect never reads, so closing it cannot
 *    itself trigger a re-run of this hook, and even if some UNRELATED re-render did happen to run
 *    it again, the deps guard above means it would not call `requestBuildOverlayOpen()` a second
 *    time for the same selection.
 *
 * Reselecting the SAME card (deselect, then select again) DOES reopen it — `selectedCardId` goes
 * `id → null → id`, a genuine edge each way — which is the "sensible state" this milestone's brief
 * asks for: the player who dismissed the overlay can always get it back by working the tray, the
 * same way `EventCardStaging.tsx`'s own dismiss-is-a-no-op modal relies on deselecting the card as
 * ITS way back (this file's header, `LABEL_CANCEL_TARGETING`).
 *
 * `useEventCardPlayStore` is already imported by this file (`cancelTargeting` above uses it), so
 * this adds no new cross-module dependency; `useUiStore` is read here for the SAME
 * `buildOverlayOpenRequest` field the removed `openTechnologyOverlay` click handler used to write.
 */
function usePurchaseHandoffAutoOpen(plan: EventCardPlayPlan): void {
  const selectedCardId = useEventCardPlayStore((s) => s.selectedCardId)
  const isPurchaseHandoff =
    plan.kind === 'handoff' && (plan.target === 'overlayTechnology' || plan.target === 'overlayUpgrades')
  useEffect(() => {
    if (isPurchaseHandoff) useUiStore.getState().requestBuildOverlayOpen()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `selectedCardId` is the edge signal
    // on purpose (see this function's own header); `requestBuildOverlayOpen` is a stable action
    // read via `.getState()`, never through the reactive selector, so it is deliberately not a dep.
  }, [isPurchaseHandoff, selectedCardId])
}
