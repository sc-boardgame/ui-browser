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
 * `{kind:'unsupported'}` renders the plan's own reason as a plain, non-lying line plus an "open in
 * console ▸" row — the same escape hatch `CommandChooser.tsx:101-109` already ships, and the same
 * *plain panel open* it uses for its `>1`-candidate case (`useConsoleStore.setState({open: true})`),
 * never `openConfirmFor`'s pre-navigated confirm screen. The card itself stays in the tray, still
 * visible and still selectable: this component never removes anything from the row.
 *
 * Position-agnostic on purpose (no `position`/`bottom`/anchoring of its own) so that if the
 * maintainer prefers a visually distinct second strip, the change is one mount point and one CSS
 * rule — `01-architecture.md` §2.2's own stated alternative, and `06-open-questions.md` Q1.
 *
 * ── The `handoff` plan (M5) ──────────────────────────────────────────────────────────────────
 * `{kind:'handoff', target:'overlayTechnology'}` (Technological Advance/Breakthrough — the only
 * target `eventCardPlay.ts` returns as of M5) renders a real button rather than a bare hint line.
 * Opening the Build overlay is NOT a submit — no command is selected or sent, so this stays
 * outside `submitEventCardOption`'s three-type contract entirely and needs no new `submit*`
 * (`01-architecture.md` §4.4's narrowness rule is about SUBMITTING, which this never does). The
 * click instead bumps `uiStore.buildOverlayOpenRequest`, a plain store write — the state/-bridge
 * `hud/build/BuildOverlay.tsx`'s own effect turns into `openOverlay()`, because `live/hud/**` may
 * never import `hud/build/buildStore` directly (`src/live/importBoundary.test.ts` rule 2). WHICH
 * page opens is still `legal`'s call (`useCardFundedTechnologiesOnOffer`'s `page === null`
 * fallback in `BuildingModal.tsx`) — this component never touches `overlayPageForFrame`.
 *
 * ── `overlayUpgrades` (M6b) — the SAME bridge, a different page ────────────────────────────────
 * Base Construction / Brilliant Engineering hand off to `overlayUpgrades`, and the click handler
 * bumps the EXACT SAME `uiStore.buildOverlayOpenRequest` `openTechnologyOverlay` does — opening
 * the overlay is page-agnostic, per this milestone's own brief. Which page it lands on is, once
 * again, `legal`'s call: `useCardFundedBuildingOrModulesOnOffer()`'s own `page === null` fallback
 * in `BuildingModal.tsx`, the `overlayTechnology` story one command over.
 *
 * ── `grantedUnitStaging` renders a HINT, not a button (defect fix over M3×M7) ───────────────────
 * Deliberately no case for this target below, unlike `overlayTechnology`: `EventCardStaging.tsx`
 * (`hud/event/`) opens itself, unconditionally, off the SAME `legal` presence the classifier is
 * reading to produce this very plan — see that component's header, *"'Open' is emergent, not an
 * action... There is no `openStaging()` anywhere in this repo."* By the time this plan exists, the
 * staging tiles are already on screen. A button that "opens" them would be a second affordance for
 * the one thing the tray selection already did — exactly the two-surfaces defect this fix removes
 * (README D1/D2). So it falls through to the plain hint line below, same as any other
 * not-yet-wired target, and `eventCardPlay.ts` gives it hint text that says so
 * (`HINT_GRANTED_UNIT_STAGING`) rather than the old "use the console for now" line.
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
import { useConsoleStore } from '../../console/consoleStore'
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
import './EventCardOptionsRow.css'

/** The console escape hatch for an unsupported card. Opens the panel on whatever it was last
 *  showing — deliberately NOT `openConfirmFor(cmd)`, which pre-navigates to the console's
 *  `ResolutionEditor` and is the redirect this iteration exists to remove
 *  (`01-architecture.md` §4.4). Mirrors `CommandChooser.tsx`'s own `>1`-candidate branch. */
function openConsolePanel(): void {
  useConsoleStore.setState({ open: true })
}

function ConsoleEscapeRow() {
  return (
    <button
      type="button"
      className="live-commands__row event-card-options__console"
      onClick={openConsolePanel}
    >
      open in console ▸
    </button>
  )
}

/** [Iteration 11, M5] Opens the Build overlay for the `overlayTechnology` handoff — see this
 *  file's header. A plain store write, never a submit: no `Command` is selected or sent.
 *
 *  [Iteration 11, M6b] Reused VERBATIM for `overlayUpgrades` too (called from that branch below) —
 *  opening the overlay is page-agnostic, so there is no second `open*Overlay` function to write. */
function openTechnologyOverlay(): void {
  useUiStore.getState().requestBuildOverlayOpen()
}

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
    // [Iteration 11, M5/M6b] `overlayTechnology` and `overlayUpgrades` both open the SAME Build
    // overlay through the SAME store bridge — opening it is page-agnostic. `grantedUnitStaging`
    // is DELIBERATELY left out of this if-chain forever, not just "not yet" — see this file's
    // header: the staging area already opens itself off the same `legal` fact this plan is built
    // from, so a button here would be a second surface for one action.
    if (plan.target === 'overlayTechnology' || plan.target === 'overlayUpgrades') {
      return (
        <button type="button" className="live-commands__row" onClick={openTechnologyOverlay}>
          {plan.hint}
        </button>
      )
    }
    return <div className="event-card-options__hint">{plan.hint}</div>
  }

  return (
    <>
      <div className="event-card-options__hint">{plan.reason}</div>
      <ConsoleEscapeRow />
    </>
  )
}
