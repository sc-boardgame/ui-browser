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
 * `overlayUpgrades`/`grantedUnitStaging` (M6b/M7's own targets) have no case below yet and fall
 * through to the plain hint line, unchanged from M3 — each milestone adds its own branch here
 * alongside its own row in `eventCardPlay.ts`'s `handoffFor`.
 */
import { useConsoleStore } from '../../console/consoleStore'
import { useUiStore } from '../../state/uiStore'
import { submitEventCardOption } from '../liveGestures'
import type { EventCardPlayPlan } from '../eventCardPlay'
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
 *  file's header. A plain store write, never a submit: no `Command` is selected or sent. */
function openTechnologyOverlay(): void {
  useUiStore.getState().requestBuildOverlayOpen()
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

  if (plan.kind === 'handoff') {
    // [Iteration 11, M5] `overlayTechnology` is the only target wired so far. M6b
    // (`overlayUpgrades`) and M7 (`grantedUnitStaging`) each add their own case here alongside
    // their own row in `eventCardPlay.ts`'s `handoffFor` — until then those targets fall through
    // to the plain hint line below, which renders the plan's own hint rather than a button that
    // would claim to do something no code does.
    if (plan.target === 'overlayTechnology') {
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
