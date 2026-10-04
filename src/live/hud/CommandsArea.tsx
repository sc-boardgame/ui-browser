/**
 * CommandsArea — the bottom-centre "Commands" strip (Iteration 6, Stream E, doc 07). Renders the
 * LEGAL commands that need no board target at all as plain buttons: Tier 1 ("prompted" — the
 * engine is waiting on you — auto-expanded) above Tier 2 (rare, behind the "Commands ▲" toggle;
 * today just `UseDoubleTime`, since destroy moved to entity clicks, doc 08). **Renders nothing at
 * all** the moment neither tier has anything to show (doc 07 §5) — the empty case doc 05 §4 step
 * 12 calls the most likely way this ships wrong, so it is exercised directly in
 * `commandsArea.test.ts` rather than only implied by this component.
 *
 * Live-only, like every sibling in this folder (`CommandChooser`, `LiveToasts`): mounted by
 * `LiveHud.tsx`, which already gates on `useIsLiveMode()`, so mock mode mounts nothing new here —
 * no listeners, no DOM.
 *
 * All classification/filtering logic lives in the pure `../commandsArea.ts` — this component only
 * renders its output and owns the genuinely-local UI state: whether Tier 2 is expanded, and
 * (M11) whether a `UseSpecializedStrategy` row's own inline menu is open (component-local
 * `useState`, not a store — doc 07 §5, the same reasoning that keeps `menuNav`'s state out of
 * `consoleStore`).
 *
 * Most buttons submit verbatim through `submitAndReport` (doc 07 §7) — never a chooser, never a
 * console hand-off. `liveLabelCtx()`/`labelCommand` are the same label source `CommandChooser` and
 * `contextBanner` use, never a hand-written string.
 *
 * BUILT IN M11 (doc 07 §4(b), README §5 decision 4) — the Strategy family's remaining bend of the
 * "no editable aspect" rule (this family only, never `DiscardCombatCards`):
 *  - `UseSpecializedStrategy` gets `StrategyCardSetRow` below: a small menu that opens IN THE BAR
 *    (never a popover, never the console) offering the player's own recoverable combat cards
 *    (`sc-console/core`'s pure `recoverableCardChoices` — the same helper `CardSetEditor.tsx`
 *    drives, reused here per doc 07 §4(b) — never the component). Confirm narrows the offered
 *    command's `cards` field via the pure `withCards` and submits through
 *    `submitStrategyChoice`, not `submitAndReport`: the latter treats ANY `editable`-aspect
 *    command as an `openConfirmFor`/console-confirm candidate, which would silently reopen the
 *    console this iteration exists to close (README §5 decision 5). See
 *    `liveGestures.submitStrategyChoice`'s own doc comment for why this bypass exists and why it
 *    is deliberately narrow. Cancel closes the menu with no command sent at all.
 *
 * **CORRECTION (iteration6 integration fix — two-surfaces defect):** `UseIndustrialStrategy` used
 * to render here too, as a plain `CommandRow` submitting the engine's canonical payment verbatim
 * through `submitStrategyChoice`. It moved OUT — `commandsArea.ts`'s `COMMANDS_AREA_TIERS` no
 * longer offers it in the bar at all, because it duplicated the overlay's Strategy page
 * (`hud/build/BuildingModal.tsx`'s `StrategyPage`, doc 11 §2–§4), which composes its payment from
 * staged workers and is the one surface doc 05's acceptance checklist pins for "Pay and Decline."
 * `DeclineStrategyChoice` moved out alongside it for the same reason — the overlay's Strategy page
 * has its own Decline button, and two Decline buttons on screen for the same choice was the
 * defect. See `commandsArea.ts`'s header for the full account.
 */
import { useEffect, useState } from 'react'
import { labelCommand, recoverableCardChoices, withCards } from 'sc-console/core'
import type { CardId, Command, UseSpecializedStrategy } from 'sc-console/core'
import { useBoardGestureHints, useCommandsAreaEntries, useDecisionPanelGroups } from '../liveReact'
import type { DecisionPanelGroup } from '../commandsArea'
import { liveLabelCtx, submitAndReport, submitStrategyChoice } from '../liveGestures'
import { commandsAreaVisibility } from '../commandsArea'
// [Iteration 7, Stream C, doc 05 §5] Own imports for the gesture-owned starting-forces Confirm
// row — added ADDITIVELY; nothing above this line is touched.
import { useStartingForcesConfirm } from '../liveReact'
import { submitStartingForces } from '../liveGestures'
// [Iteration 11, M3, doc `.../iteration11/01-architecture.md` §2.2] Own imports for the second
// gesture-owned row, the event-card options row — added ADDITIVELY beside Stream C's; nothing
// above this line is touched.
import { useEventCardPlayOptions, useEventCardStagingOpen } from '../liveReact'
import { EventCardOptionsRow } from './EventCardOptionsRow'
import { EVENT_CARD_SURFACE_ATTR } from './eventCardSurfaces'
// [Hand-discard hookup] Own imports for the THIRD gesture-owned row — added ADDITIVELY beside
// Stream C's and Iteration 11's; nothing above this line is touched.
import { useHandDiscardRow } from '../liveReact'
import { submitHandDiscard } from '../liveGestures'
// sc-boardgame/ui-browser#90: the special Research card pick's Confirm/Decline row.
import { useSpecialResearchRow } from '../liveReact'
import { confirmSpecialResearchCard, declineSpecialResearchCard } from '../liveGestures'
// Storage Facilities' Regrouping token grant: a composed split, not a candidate button.
import { useRegroupingTokenCap } from '../liveReact'
import { submitRegroupingResourceTokens } from '../liveGestures'
import { ResourceTokenSplit } from './ResourceTokenSplit'
import './CommandsArea.css'

function CommandRow({ cmd }: { cmd: Command }) {
  // Built fresh per render (only rendered while the bar is visible) — mirrors CommandChooser.tsx's
  // own `liveLabelCtx()` call site.
  const labelCtx = liveLabelCtx()
  // Every type this row renders has no `editable` aspect at all (pinned by `commandsArea.test.ts`
  // — `UseSpecializedStrategy`, the one exception, is dispatched to `StrategyCardSetRow` instead,
  // never to this component; see `CommandsAreaRow` below), so `submitAndReport`'s direct-submit
  // branch is always the one that actually runs. [integration fix, this file's header CORRECTION]
  // `UseIndustrialStrategy` used to be the one plain-button exception routed through
  // `submitStrategyChoice` here; it no longer reaches this bar at all.
  return (
    <button
      type="button"
      className="live-commands__row"
      onClick={() => void submitAndReport(cmd)}
    >
      {labelCommand(cmd, labelCtx)}
    </button>
  )
}

/**
 * StrategyCardSetRow — the M11 inline menu for `UseSpecializedStrategy` (doc 07 §4(b)). Collapsed,
 * it is an ordinary-looking row (`labelCommand`'s own "recover N combat card(s)" text). Clicking it
 * opens a small checkbox list, sourced from `recoverableCardChoices(view, cmd.cards, catalog)` —
 * the viewer's own discard pile + combat-card draw pile, never the hand (that's
 * `DiscardCombatCards`'s different source, and `DiscardCombatCards` never reaches this component at
 * all — it stays excluded, doc 07 §4(b)). Confirm submits `withCards(cmd, [...selected])` through
 * `submitStrategyChoice`; Cancel closes the menu without sending anything. Never a popover, never a
 * console hand-off — the menu's DOM lives directly inside `.live-commands`.
 */
function StrategyCardSetRow({ cmd }: { cmd: UseSpecializedStrategy }) {
  const labelCtx = liveLabelCtx()
  const [open, setOpen] = useState(false)
  const choices = labelCtx.view ? recoverableCardChoices(labelCtx.view, cmd.cards, labelCtx.catalog) : []
  // Lazy-initialized from the offered command's OWN canonical set (mirrors `CardSetEditor.tsx`'s
  // identical pattern) — the player starts from what the engine suggested and edits from there,
  // never from an empty selection.
  const [selected, setSelected] = useState<Set<CardId>>(
    () => new Set(choices.filter((c) => c.checked).map((c) => c.value)),
  )

  function toggle(value: CardId) {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(value)) next.delete(value)
      else next.add(value)
      return next
    })
  }

  function confirm() {
    void submitStrategyChoice(withCards(cmd, [...selected]))
    setOpen(false)
  }

  if (!open) {
    return (
      <button type="button" className="live-commands__row" onClick={() => setOpen(true)}>
        {labelCommand(cmd, labelCtx)}
      </button>
    )
  }

  return (
    <div className="live-commands__strategy-menu">
      {choices.length === 0 ? (
        <div className="live-commands__strategy-menu-hint">(no recoverable cards in discard/draw pile)</div>
      ) : (
        choices.map((c) => (
          <label className="live-commands__strategy-menu-check" key={c.value}>
            <input type="checkbox" checked={selected.has(c.value)} onChange={() => toggle(c.value)} />
            <span>{c.label}</span>
          </label>
        ))
      )}
      <div className="live-commands__strategy-menu-actions">
        <button type="button" className="live-commands__row" onClick={confirm}>
          Confirm
        </button>
        <button type="button" className="live-commands__row" onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
    </div>
  )
}

/**
 * StartingForcesConfirmRow — the gesture-owned Commands-bar row for `PlaceStartingForces` (doc 05
 * §5), rendered independently of `commandsAreaEntries`/`legal` (unlike every `CommandsAreaRow`
 * above): `PlaceStartingForces` stays excluded from `COMMANDS_AREA_TIERS` on purpose
 * (`commandsArea.ts`'s updated exclusion reason) because a bar entry sourced from `legal` would
 * mean "submit a server-enumerated candidate verbatim as a button" — exactly what must NOT happen
 * here (doc 05 §4). This row instead reads `startingForcesStore`'s own in-progress composition via
 * `useStartingForcesConfirm()` and drives `liveGestures.submitStartingForces()` directly.
 *
 * Disabled with a "N of M units placed" count until `matchStartingForces` (inside the hook)
 * narrows to exactly one legal candidate — i.e. until every roster unit AND the transport are
 * assigned to something the server actually offers. Clicking submits THAT candidate, verbatim,
 * through a path that does NOT go through `submitAndReport`'s editable-command redirect (see
 * `submitStartingForces`'s own doc comment for why, mirroring `submitStrategyChoice`'s precedent).
 */
function StartingForcesConfirmRow({ info }: { info: { placedCount: number; totalCount: number; candidate: unknown } }) {
  const disabled = info.candidate === null
  return (
    <button
      type="button"
      className="live-commands__row"
      disabled={disabled}
      onClick={() => submitStartingForces()}
    >
      Confirm starting forces ({info.placedCount} of {info.totalCount} units placed)
    </button>
  )
}

/**
 * DiscardHandCardsRow — the gesture-owned Commands-bar row for `DiscardCombatCards` (Regrouping
 * Step 9, `RuleId.REGR_BG_180`), the THIRD row of this kind after `StartingForcesConfirmRow` and
 * `EventCardOptionsRow`, and built on the first one's exact precedent.
 *
 * Rendered independently of `commandsAreaEntries`/`legal` (unlike every `CommandsAreaRow` above):
 * `DiscardCombatCards` stays in `EXCLUDED_COMMAND_TYPES` on purpose — see `commandsArea.ts`'s
 * updated reason — because a bar entry sourced from `legal` would submit the server's CANONICAL
 * card set verbatim, i.e. pitch the player's lowest-numbered cards without asking him. The card
 * SET is composed by clicking cards in the hand (`hud/bottom/CardHand.tsx`); this row only reports
 * the count and commits.
 *
 * Disabled with an *"X/Y selected"* count until the selection is exactly the owed size — the same
 * "disabled until the composition resolves to one submittable command" shape `StartingForcesConfirmRow`
 * uses, and for the same reason. `label`/`canSubmit` both come from `useHandDiscardRow()` over the
 * pure `live/handDiscard.ts`, the SAME state the hand marks its cards from, so this button's X can
 * never disagree with how many cards look picked (hookup guide §5.2).
 *
 * Submits through `submitHandDiscard`, never `submitAndReport`: `DiscardCombatCards` carries an
 * `editable` aspect, so `submitAndReport` would hand it to the console's `CardSetEditor` and ask
 * the player to re-pick the cards he just picked — see `submitHandDiscard`'s own doc comment, and
 * `submitStrategyChoice`'s before it, for why this bypass exists and why it stays per-command.
 */
function DiscardHandCardsRow({ label, canSubmit }: { label: string; canSubmit: boolean }) {
  return (
    <button
      type="button"
      className="live-commands__row"
      disabled={!canSubmit}
      onClick={() => submitHandDiscard()}
    >
      {label}
    </button>
  )
}

/** Dispatch a `legal` entry to its row component — every type except `UseSpecializedStrategy` is
 *  the plain `CommandRow` shape (doc 07 §7's "there is no third shape"); `UseSpecializedStrategy`
 *  is the one exception the Strategy-family bend introduces (M11). */
function SpecialResearchRows({ confirmLabel, canConfirm, canDecline }: { confirmLabel: string; canConfirm: boolean; canDecline: boolean }) {
  return (
    <>
      <button type="button" className="live-commands__row" disabled={!canConfirm} onClick={() => confirmSpecialResearchCard()}>
        {confirmLabel}
      </button>
      <button type="button" className="live-commands__row" disabled={!canDecline} onClick={() => declineSpecialResearchCard()}>
        decline: draw an event card
      </button>
    </>
  )
}

/**
 * RegroupingTokensRow — Storage Facilities' per-Regrouping grant (`ChooseRegroupingResourceTokens`,
 * `RES-BW-105`). `legal` offers only all-mineral and all-gas at the cap, so the bar shows one
 * split picker over that cap instead of two candidate buttons, and Take submits the composed split
 * directly (`submitRegroupingResourceTokens`). Starts all mineral, the first offered candidate.
 */
function RegroupingTokensRow({ cap }: { cap: number }) {
  const [mineral, setMineral] = useState(cap)
  useEffect(() => setMineral(cap), [cap])
  const m = Math.min(mineral, cap)
  return (
    <div className="live-commands__token-split">
      <div className="live-commands__strategy-menu-hint">
        Storage Facilities: take {cap} resource token{cap === 1 ? '' : 's'}
      </div>
      <ResourceTokenSplit total={cap} mineral={m} onChange={setMineral} />
      <button
        type="button"
        className="live-commands__row"
        onClick={() => submitRegroupingResourceTokens(m)}
      >
        Take {m} mineral · {cap - m} gas
      </button>
    </div>
  )
}

function CommandsAreaRow({ cmd }: { cmd: Command }) {
  if (cmd['@type'] === 'UseSpecializedStrategy') return <StrategyCardSetRow cmd={cmd as UseSpecializedStrategy} />
  return <CommandRow cmd={cmd} />
}

/**
 * The decision panel: commands with no board surface of their own yet (`commandsArea.ts` §1b),
 * one heading per decision and one button per server candidate. Each button submits its candidate
 * verbatim through `submitAndReport`, which never opens the console.
 */
function DecisionPanel({ groups }: { groups: DecisionPanelGroup[] }) {
  const labelCtx = liveLabelCtx()
  return (
    <div className="live-commands__tier live-commands__tier--prompted live-commands__tier--decisions">
      {groups.map((g) => (
        <div key={g.title} className="live-commands__decision" role="group" aria-label={g.title}>
          <div className="live-commands__decision-title">{g.title}</div>
          {g.candidates.map((cmd, i) => (
            <button
              key={`${g.title}-${i}`}
              type="button"
              className="live-commands__row"
              onClick={() => void submitAndReport(cmd)}
            >
              {labelCommand(cmd, labelCtx) || cmd['@type']}
            </button>
          ))}
        </div>
      ))}
    </div>
  )
}

export function CommandsArea() {
  const { prompted, common } = useCommandsAreaEntries()
  const { visible: tiersVisible, tier2Available } = commandsAreaVisibility({ prompted, common })
  const [expanded, setExpanded] = useState(false)
  // [Iteration 7, Stream C, doc 05 §5] The gesture-owned row's own visibility/enablement — see
  // `StartingForcesConfirmRow`'s own doc comment for why this is NOT sourced from
  // `commandsAreaEntries`/`legal` the way `prompted`/`common` are.
  const startingForces = useStartingForcesConfirm()
  // [Iteration 11, M3] The SECOND gesture-owned row, on the first one's exact precedent: sourced
  // from the pure `live/eventCardPlay.ts` via its own hook, never from `commandsAreaEntries`/
  // `legal` (see `EventCardOptionsRow`'s own header for the four reasons). `PlayEventCard` and
  // `ResolveDrawnEventCard` stay in `EXCLUDED_COMMAND_TYPES` with reason strings naming this row.
  const eventCardOptions = useEventCardPlayOptions()
  /**
   * [Defect fix, live play] *"if an event card opens a staging area … the staging area opens,
   * allowing me to drag and drop a transport, however the button area stays open as well. It should
   * close."*
   *
   * Once the granted-unit/transport staging panel is up, the INPUT SURFACE is that panel: the
   * player drags a tile out of it onto the map. Whatever this row was showing for the same card is
   * either a redundant hint ("drag the granted unit onto the map…", which the panel itself already
   * says) or — for Emergency Rerouting's split effect — a set of branch buttons that have already
   * been answered. Either way it is a second surface competing with the one being used.
   *
   * `useEventCardStagingOpen()` is the SAME hook `EventCardStaging.tsx` mounts itself on and the
   * SAME one `EventCardTray.tsx` hides its row for — one fact, read identically in all three
   * places, so this bar cannot disagree with whether that panel is on screen.
   *
   * **[Issue #53]** This used to read `useGrantedUnitOffers().length > 0` — the UNIT half of that
   * panel's gate. A transport gift stages a tile too, and is not in that list, so the panel opened
   * with this bar still showing underneath it: *"Event card execution (gain 1 transport) still
   * showed the button area when the staging area for drag and drop of the transport was already
   * open."* For Emergency Rerouting, the reported card, what stayed were the branch buttons the
   * player had already answered. `useEventCardStagingOpen` carries both halves, which is the point
   * of it existing — see its own header.
   *
   * Note this also removes the Cancel row for a branch plan whose staging is open; that is
   * deliberate and is why `EventCardStaging`'s `×` performs the same `clearSelection` (see that
   * component's own `onClose`). One way out, on the surface the player is actually looking at.
   */
  const grantedStagingOpen = useEventCardStagingOpen()
  const eventCardOptionsVisible = eventCardOptions.visible && !grantedStagingOpen
  // [Hand-discard hookup] The THIRD gesture-owned row, on the first two's precedent: sourced from
  // the pure `live/handDiscard.ts` via its own hook, never from `commandsAreaEntries`/`legal`.
  const handDiscard = useHandDiscardRow()
  const specialResearch = useSpecialResearchRow()
  const tokenCap = useRegroupingTokenCap()
  const decisionGroups = useDecisionPanelGroups()
  const gestureHints = useBoardGestureHints()
  const visible =
    tiersVisible ||
    startingForces.visible ||
    eventCardOptionsVisible ||
    handDiscard.visible ||
    specialResearch.visible ||
    tokenCap !== null ||
    decisionGroups.length > 0 ||
    gestureHints.length > 0

  // Collapse automatically once the toggle disappears, so a later, unrelated re-appearance of
  // Tier 2 never starts pre-expanded (doc 07 §5's "collapse automatically when the bar goes
  // empty" — narrowed here to "when Tier 2 specifically goes empty", the actual thing this flag
  // gates).
  useEffect(() => {
    if (!tier2Available) setExpanded(false)
  }, [tier2Available])

  if (!visible) return null

  return (
    // [Defect fix, live play] `data-event-card-surface` marks this bar as a surface that can exist
    // BECAUSE an event card is selected (`eventCardOptions.visible` is one of the three disjuncts
    // in `visible` above), so the tray's click-away listener must not clear that selection when the
    // player presses one of these buttons. Without it the selection cleared on `pointerdown`, this
    // whole bar unmounted, and the `click` never landed — "Play <card>" did nothing at all. Marked
    // on the ROOT rather than on the event-card tier alone, because it is the whole bar's mount
    // that the selection can be the sole reason for. See `eventCardSurfaces.ts`'s header.
    <div className="live-commands" {...{ [EVENT_CARD_SURFACE_ATTR]: '' }}>
      {prompted.length > 0 && (
        <div className="live-commands__tier live-commands__tier--prompted">
          {prompted.map((cmd, i) => (
            <CommandsAreaRow key={`prompted-${i}`} cmd={cmd} />
          ))}
        </div>
      )}
      {gestureHints.length > 0 && (
        <div className="live-commands__tier live-commands__tier--prompted">
          {gestureHints.map((hint) => (
            <div key={hint} className="live-commands__gesture-hint" role="status">
              {hint}
            </div>
          ))}
        </div>
      )}
      {decisionGroups.length > 0 && <DecisionPanel groups={decisionGroups} />}
      {startingForces.visible && (
        <div className="live-commands__tier live-commands__tier--prompted">
          <StartingForcesConfirmRow info={startingForces} />
        </div>
      )}
      {handDiscard.visible && (
        <div className="live-commands__tier live-commands__tier--prompted">
          <DiscardHandCardsRow label={handDiscard.label} canSubmit={handDiscard.canSubmit} />
        </div>
      )}
      {specialResearch.visible && (
        <div className="live-commands__tier live-commands__tier--prompted">
          <SpecialResearchRows {...specialResearch} />
        </div>
      )}
      {tokenCap !== null && (
        <div className="live-commands__tier live-commands__tier--prompted">
          <RegroupingTokensRow cap={tokenCap} />
        </div>
      )}
      {eventCardOptionsVisible && eventCardOptions.plan && (
        <div className="live-commands__tier live-commands__tier--prompted live-commands__tier--event-cards">
          <EventCardOptionsRow plan={eventCardOptions.plan} />
        </div>
      )}
      {expanded && common.length > 0 && (
        <div className="live-commands__tier live-commands__tier--common">
          {common.map((cmd, i) => (
            <CommandsAreaRow key={`common-${i}`} cmd={cmd} />
          ))}
        </div>
      )}
      {tier2Available && (
        <button
          type="button"
          className="live-commands__toggle"
          aria-expanded={expanded}
          onClick={() => setExpanded((e) => !e)}
        >
          Commands {expanded ? '▼' : '▲'}
        </button>
      )}
    </div>
  )
}
