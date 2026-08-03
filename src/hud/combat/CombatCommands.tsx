/**
 * CombatCommands — the combat button area (doc 09 §2.3, doc 10 §2.9, item 9). Mounted once by
 * `CombatChrome` (**W2.0**, a composition point — see that file's header).
 *
 * Milestone **J.1**. Owns this file and `CombatCommands.css` beside it.
 *
 * ## H4 — why this is a sibling, not a reuse, of `src/live/hud/CommandsArea.tsx`
 *
 * Doc 10 §2.9 names `CommandsArea` as *the* button-area component in the repo (a case-insensitive
 * grep for `ActionBar|ButtonArea|ConfirmBar|PhaseBar|CommandBar` across `src/` returns zero other
 * matches) and gives four reasons it cannot be reused here. Re-verified directly by this milestone,
 * not taken on faith:
 *
 *  1. **It renders nothing outside live mode.** `src/live/hud/LiveHud.tsx:33` —
 *     `if (!live) return null` — gates the whole overlay, `CommandsArea` included, on
 *     `useIsLiveMode()`. The combat prototype is client-local with no seat (README D6): mounting
 *     `CommandsArea` here would render an empty div, forever.
 *  2. **The import boundary forbids the edge.** `CommandsArea.tsx` imports `labelCommand`,
 *     `recoverableCardChoices`, `withCards` directly from `sc-console/core`; the phase-wide rule in
 *     `src/live/importBoundary.test.ts` (*"scene/** and hud/** never import sc-console/core
 *     directly"*) forbids `hud/**` from taking on that import, even transitively through a shared
 *     component.
 *  3. **Every battle command is explicitly excluded from it.** `src/live/commandsArea.ts`'s
 *     `EXCLUDED_COMMAND_TYPES` lists all 25 `BattleFrame` command types with the reason
 *     `'BattleFrame — combat UI planned separately'` (`PairSkirmish`, `ConfirmArrangement`,
 *     `AssignSupport`, …, verified by reading that file directly), and that allowlist has its own
 *     drift-alarm test. Making it serve combat means editing an allowlist that isn't this
 *     milestone's file to own.
 *  4. **Its positioning is wrong for this layout.** `CommandsArea.css` is `position: fixed; bottom:
 *     var(--hud-safe-bottom); z-index: 60` — anchored to the page's own bottom-safe inset, not to
 *     `.hud-combat__chrome`'s band stack, and it sits above `--z-pop-raised` (the combat modal's own
 *     layer), the wrong side of the stack for a panel that must float *inside* the combat viewport.
 *
 * **Decision: a sibling, visually modelled on `.live-commands`'s skin, per doc 10 §2.9.** Not an
 * extraction — a shared presentational component could live in neither `hud/common/**` nor
 * `live/**` without inventing a third location for one small panel. `CombatCommands.css` duplicates
 * `.live-commands`'s panel/row/hover conventions (background, border, radius, hover tint) so the two
 * read as the same UI element, never a `sc-console`-facing stylesheet.
 *
 * ## Content (doc 10 J.1)
 *
 * - A **status line**: the acting player's battle side + resolved name, and what he is being asked
 *   to do — *"Attacker (Tassadar): pair front-line units"*. The hot seat's legibility requirement
 *   (doc 09 §2.3) — derived from `actingBattleSide`/`actingSide` (F.1), **never** from
 *   `state.awaiting`, which is stale during `ESTABLISH_SKIRMISHES` and `RESOLVE_SKIRMISHES`
 *   (doc 09 §1.2). This file does not read `state.awaiting` at all, on purpose.
 * - One **Confirm** button for turns 1–5, labelled per phase, calling `confirmPhase()` (F.2)
 *   unconditionally on click — **not** during turn 6 (`RESOLVE_SKIRMISHES`), which instead shows a
 *   resolved-row count; there is no Confirm command there (doc 09 §3.4).
 * - Confirm is **disabled with a visible reason** when the phase's completeness predicate (F.1:
 *   `arrangementComplete`/`supportAssignmentComplete`/`cardPlacementComplete`) is false. This is the
 *   D4 line, precisely: the predicate only decides whether the UI *offers* the gesture (`disabled`
 *   on the `<button>`); `confirmPhase()` itself is called with no completeness check at all, and the
 *   store still permits confirming an incomplete phase when called directly (F.2's own doc comment).
 *   A disabled native `<button>` never dispatches `click` — the gate lives here, in the affordance,
 *   never in the store.
 * - **Interaction-gating pass**: a spectator (`isSpectator(state)`, `state/combatModel.ts` — neither
 *   attacker nor defender) gets NO Confirm button at all during turns 1-5, not a disabled one — this
 *   file is the one interaction surface that does not already route through `canAct`
 *   (`CombatSkirmishClickTargets.tsx` does; `canDragUnit` does, for the staging/unit-slot surfaces),
 *   so it is the one place that needed its own `isSpectator` call. The status line and the turn-6
 *   resolved-row count are UNCHANGED for a spectator — both are read-only information, not an
 *   affordance, same reasoning that keeps the opponent's staging panel undimmed.
 *
 * **Positioning — H7.** Absolutely positioned inside `.hud-combat__chrome`, anchored above band 5,
 * taking **no flow space**. It is not a sixth flex band — adding one would shrink band 3 and
 * invalidate the camera fit `combatSceneLayout.ts` was numerically re-solved against. Rendered as a
 * sibling of the five band containers (`CombatChrome.tsx`, frozen, not edited by this milestone), so
 * mounting/unmounting it can never affect any band's DOM or flex rules.
 *
 * ## Reactivity note
 *
 * Subscribes to the store with the identity selector (`(s) => s`) rather than several field
 * selectors. That is deliberately allocation-free (it returns `s` verbatim, the H3 discipline this
 * store's own header states), and it is what makes the bar re-render on every real state change —
 * completeness can flip from a `pairSkirmish`/`placeCombatCard` call that changes `skirmishes`'s
 * contents without changing its `.length`, so selecting only `.length` would miss it.
 */
import type { PlayerSummary } from '../../engine/types'
import { useCombatStore } from '../../state/combatStore'
import type { CombatState } from './combatTypes'
import { useGameStore } from '../../state/gameStore'
import {
  actingBattleSide,
  actingSide,
  arrangementComplete,
  cardPlacementComplete,
  isSpectator,
  playerIdForSide,
  supportAssignmentComplete,
} from '../../state/combatModel'
import type { CombatBattleSide, CombatBattleStep } from './combatTypes'
import './CombatCommands.css'

/** *"Attacker"* / *"Defender"* — the engine's own axis, capitalised for display. */
function battleSideLabel(side: CombatBattleSide): string {
  return side === 'ATTACKER' ? 'Attacker' : 'Defender'
}

/**
 * The acting player's display name — the same resolve-then-degrade-never-throw chain
 * `CombatHeader.tsx`'s `opponentDisplayName`/`viewerDisplayName` already use, generalised to
 * whichever battle side is acting (this bar's subject moves turn to turn; `CombatHeader`'s two
 * names don't). Resolved `PlayerSummary.name` -> the raw player id -> the battle side's own label
 * (`"Attacker"`/`"Defender"`), which is never blank and never the literal string
 * `"undefined"`/`"null"`.
 */
function actorDisplayName(
  id: string,
  players: readonly PlayerSummary[],
  battleSide: CombatBattleSide,
): string {
  const name = players.find((p) => p.id === id)?.name?.trim()
  if (name) return name
  if (id) return id
  return battleSideLabel(battleSide)
}

/** doc 09 §1.3's per-step task description, the same wording for both halves of a two-turn step
 *  (turns 2/3 are both "assign supporting units"; turns 4/5 are both "place combat cards") — only
 *  the acting side differs, and the status line's own name/side prefix already says who. */
function taskDescription(step: CombatBattleStep): string {
  switch (step) {
    case 'ESTABLISH_SKIRMISHES':
      return 'pair front-line units'
    case 'ASSIGN_SUPPORT':
      return 'assign supporting units'
    case 'PLACE_COMBAT_CARDS':
      return 'place combat cards'
    case 'RESOLVE_SKIRMISHES':
      return 'resolve skirmishes'
    default:
      return ''
  }
}

/** doc 10 J.1's three Confirm labels, one per confirmable step. */
function confirmLabel(step: CombatBattleStep): string {
  switch (step) {
    case 'ESTABLISH_SKIRMISHES':
      return 'Confirm pairings'
    case 'ASSIGN_SUPPORT':
      return 'Confirm support'
    case 'PLACE_COMBAT_CARDS':
      return 'Confirm cards'
    default:
      return 'Confirm'
  }
}

/**
 * Whether the current phase is complete, and — when it isn't — the visible reason, per doc 10 J.1's
 * three worked examples (*"2 of 4 rows still unpaired"*, *"3 units still in the staging area"*, *"1
 * row still needs a card"*). This is an AFFORDANCE computation only: it decides what the button
 * SHOWS, never whether `confirmPhase()` may be called (that D4 line is drawn at `handleConfirm`
 * below, not here).
 */
function confirmGate(
  state: CombatState,
  step: CombatBattleStep,
  battleSide: CombatBattleSide,
): { complete: boolean; reason: string | null } {
  switch (step) {
    case 'ESTABLISH_SKIRMISHES': {
      const complete = arrangementComplete(state)
      if (complete) return { complete, reason: null }
      const total = state.skirmishes.length
      const unpaired = state.skirmishes.filter(
        (sk) => sk.attackerUnit === null || sk.defenderUnit === null,
      ).length
      return { complete, reason: `${unpaired} of ${total} rows still unpaired` }
    }
    case 'ASSIGN_SUPPORT': {
      const complete = supportAssignmentComplete(state, battleSide)
      if (complete) return { complete, reason: null }
      const side = actingSide(state)
      const count = side === null ? 0 : state.staging[side].length
      return { complete, reason: `${count} unit${count === 1 ? '' : 's'} still in the staging area` }
    }
    case 'PLACE_COMBAT_CARDS': {
      const complete = cardPlacementComplete(state, battleSide)
      if (complete) return { complete, reason: null }
      const cardsField = battleSide === 'ATTACKER' ? 'attackerCards' : 'defenderCards'
      const count = state.skirmishes.filter((sk) => sk[cardsField].standard === null).length
      return {
        complete,
        reason: `${count} row${count === 1 ? '' : 's'} still need${count === 1 ? 's' : ''} a card`,
      }
    }
    default:
      return { complete: true, reason: null }
  }
}

function handleConfirm(): void {
  // Unconditional — the D4 line. This call site never re-checks completeness; the `disabled`
  // attribute on the button (below) is the only thing standing between a click and this call, and a
  // disabled native <button> never dispatches `click`. Calling `confirmPhase()` directly (bypassing
  // the button entirely, as F.2's own `combatStore.test.ts` does) always succeeds, incomplete phase
  // or not — that split is the whole point of D4 as amended.
  useCombatStore.getState().confirmPhase()
}

export function CombatCommands() {
  // Identity selector — allocation-free (H3), and it is what makes this component re-render on
  // every real state change, including ones that don't touch `.length` on any array (see this
  // file's header, "Reactivity note").
  const state = useCombatStore((s) => s)
  const players = useGameStore((s) => s.players)

  const battleSide = actingBattleSide(state)
  // Self-gates to nothing, the same discipline `CombatPanRail`/`CombatSkirmishClickTargets` follow:
  // a step outside the four this viewport builds has no acting side and nothing to show.
  if (battleSide === null) return null

  const screenSide = actingSide(state)
  const playerId = screenSide === null ? '' : playerIdForSide(state, screenSide)
  const playerName = actorDisplayName(playerId, players, battleSide)
  const statusLine = `${battleSideLabel(battleSide)} (${playerName}): ${taskDescription(state.step)}`

  const isResolveStep = state.step === 'RESOLVE_SKIRMISHES'
  const { complete, reason } = isResolveStep
    ? { complete: true, reason: null }
    : confirmGate(state, state.step, battleSide)

  const resolvedCount = state.resolvedRows.length
  const rowCount = state.skirmishes.length

  // A spectator (`isSpectator`, `state/combatModel.ts`) gets no Confirm affordance at all — not a
  // disabled button — matching `StagingTile`'s "no handler, not a disabled one" contract the rest of
  // this surface already follows (`CombatStagingArea.tsx`/`CombatUnitSlots.tsx`). The status line
  // stays: it is information a spectator is entitled to see, same as the board itself.
  const spectating = isSpectator(state)

  return (
    <div className="hud-combat__commands">
      <div className="hud-combat-commands__status">{statusLine}</div>
      {isResolveStep ? (
        <div className="hud-combat-commands__resolve-count">
          {resolvedCount >= rowCount
            ? 'All skirmishes resolved'
            : `${resolvedCount} of ${rowCount} skirmishes resolved`}
        </div>
      ) : spectating ? null : (
        <>
          <button
            type="button"
            className="hud-combat-commands__confirm"
            disabled={!complete}
            onClick={handleConfirm}
          >
            {confirmLabel(state.step)}
          </button>
          {!complete && reason !== null && (
            <div className="hud-combat-commands__reason">{reason}</div>
          )}
        </>
      )}
    </div>
  )
}
