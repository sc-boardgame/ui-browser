/**
 * CombatCloakWithdrawalPrompt — the Step-7 cloak-withdrawal handoff, from inside the combat viewport
 * (this task).
 *
 * ## The gap this closes
 *
 * During `RESOLVE_SKIRMISHES`, the engine can raise `CombatPendingSkirmishResolution
 * .awaitingCloakWithdrawal` — a per-side map naming a cloaked, undetected unit that is about to be
 * destroyed unless its controller withdraws it. Three of the four `SkirmishResolution` facets had a
 * chooser in the combat view (`CombatChoiceOverlay.tsx` for two, `CombatRetreatPrompt.tsx`'s R.1-3
 * sections gave the Step-9 retreat a map-pick surface); this facet had none. A real game raising it
 * would show `CombatCommands.tsx`'s generic *"This decision cannot be made in the combat view"*
 * banner — a genuine dead end, not a hypothetical one (the maintainer already reported the same class
 * of defect for a different pending facet).
 *
 * ## What the decision actually is — read off `rulesEngine`, not guessed from the field name
 *
 * `Command.WithdrawCloakedUnit` (`ui-console/src/core/model/commands.ts:351-355`) carries
 * `order, skirmishIndex, destAreaIndex` — **no unit field**. The unit is the server's own
 * `pending.awaitingCloakWithdrawal[side]` value (`BattleDecider.destroyOrCloak:1503-1519` raises the
 * decision, `LegalCommandGenerator.legalWithdrawCloakedUnits:1384-1409` enumerates every area of the
 * BATTLE'S OWN planet and keeps the ones `decide` accepts). `Command.DeclineCloakWithdrawal`
 * (`:356-359`) carries only `order, skirmishIndex` — a plain action with no payload.
 *
 * So this is a PLACE-pick (or a decline), not a unit-pick — `CombatChoiceOverlay.tsx`'s own header
 * already states the corollary (doc 02 §F.6 **H16**: *"do not over-unify — the cloak decision is a
 * destination + decline, not a unit pick"*) and this component does not fold into that overlay. It
 * is the SAME shape `Retreat` has, and reuses that shape's mechanism: a HUD prompt that arms a
 * destination pick on the map (`scene/map/CloakWithdrawalDestinationMarkers.tsx`), following the
 * maintainer's own precedent on `Retreat` — *"'Choose where to retreat' should open the map instead
 * of selectable buttons"* — rather than a chooser list of area names.
 *
 * ⚠ Unlike `Retreat`, there is no WHICH-UNITS step (the unit is already named) and no route
 * dimension (`legalWithdrawCloakedUnits` only ever tries the battle's own planet), so a destination
 * click is ALWAYS the whole answer — `live/liveGestures.ts`'s cloak-withdrawal section has no
 * "unambiguous fast path vs picker hop" split to make; there is only one path.
 *
 * ## The keys mean the ACTOR — proved against the engine, not assumed by analogy to the sibling facet
 *
 * `awaitingEndOfDestroyChoice` (the facet immediately above this one in `combatTypes.ts`) holds the
 * ability OWNER's side while the actor is that side's OPPONENT — a real, documented trap.
 * `awaitingCloakWithdrawal` does **not** share it. Traced end to end in `commandBridge.ts`'s own
 * section header (measured against `BattleDecider.java:1503-1519`, `:349-353`, `:2465-2482`): the
 * event that populates the map carries `victimSide` — the side whose OWN unit is endangered — as its
 * `side` field, the applier writes it in unflipped, and `currentCloakWithdrawal` requires the acting
 * player's own side to equal that same key. So the side named by `awaitingCloakWithdrawal[side]` is
 * the side that gets to decide its own unit's fate — the actor, directly.
 *
 * This changes nothing about how the code below is gated — exactly like the retreat and unit-chooser
 * siblings, nothing here reads `pending` at all, because `legal` is already computed per seat and
 * `currentCloakWithdrawal`'s own guard already makes any OTHER seat's `legal` empty for both
 * commands. It is recorded so nobody "fixes" this into matching the sibling facet's inversion by
 * habit. `CombatCloakWithdrawalPrompt.test.tsx` pins the actor directly with a fixture where
 * `pending.awaitingCloakWithdrawal` names the OPPONENT of the seat `legal` offers the command to —
 * the prompt must still render, because `pending` is not what is being read.
 *
 * ## The gate is `isSpectator` and `legal`, never `canAct` and never `pending`
 *
 * Same reasoning `CombatChoiceOverlay.tsx`/`CombatRetreatPrompt.tsx` both give: `actingBattleSide`
 * returns `null` throughout `RESOLVE_SKIRMISHES` while a `SkirmishResolution` is pending
 * (`state/combatModel.ts`), because the engine itself refuses the attacker's row-click then — but the
 * cloak-withdrawal decision is owed by whichever side the server names in `legal`, which is routinely
 * the DEFENDER. Routing this component's gate through `canAct` would hide the affordance from the
 * exact player who owes it. So the only client-side gate is `isSpectator(combat)`; everything else
 * is `legal`'s own answer.
 *
 * ## Mock mode is a branch, not a replacement
 *
 * `useIsLiveMode()` is `false` in mock mode and this component renders `null` — mock's viewport is
 * client-local and has no server offers to withdraw with, the same reasoning every sibling chooser in
 * this directory already gives.
 *
 * ## Reused, not invented
 *
 * `CombatViewport.tsx`'s existing "hide, never close" mechanism (`hud-combat-modal--picking`,
 * `CombatViewport.css` §4) is already generic over "some destination pick is running" — it does not
 * know or care which one. This file adds its own independent armed flag
 * (`live/liveGestures.ts`'s `cloakWithdrawalPickArmed`, mirroring `retreatPickArmed`'s shape exactly)
 * rather than reusing the retreat one, because the two decisions are genuinely independent — a
 * `SkirmishResolution` (Step 7) and a `Retreat` (Step 9) never coexist (`combatTypes.ts`'s own header
 * states why), so nothing is lost by keeping them apart, and reusing the retreat flag would couple
 * two decisions the engine keeps separate for no benefit. `CombatViewport.tsx` ORs the two together
 * for the one shared hide/pick-bar mechanism.
 */
import { useEffect, useSyncExternalStore } from 'react'
import { useCombatStore } from '../../state/combatStore'
import { isSpectator } from '../../state/combatModel'
// `hud/** -> live/**` is the allowed import edge (`live/importBoundary.test.ts`) — the same pairing
// `CombatRetreatPrompt.tsx`/`CombatChoiceOverlay.tsx` already use.
import { useIsLiveMode, useLiveLegalSeq } from '../../live/liveReact'
import {
  beginCloakWithdrawalPick,
  cloakWithdrawalPickActive,
  combatCloakWithdrawalDeclineCandidate,
  combatCloakWithdrawalDestinations,
  endCloakWithdrawalPick,
  subscribeCloakWithdrawalPick,
  submitCloakWithdrawalDecline,
} from '../../live/liveGestures'
import './CombatCloakWithdrawalPrompt.css'

export function CombatCloakWithdrawalPrompt() {
  const combat = useCombatStore()
  const live = useIsLiveMode()
  // Subscribed, not memoised away: `setLegal` runs on its own refetch, independent of the reseed
  // `combat` reacts to — the same reasoning `CombatRetreatPrompt`/`CombatChoiceOverlay` give.
  useLiveLegalSeq()

  // Mock mode renders nothing (a live-only branch, never a replacement). A spectator may watch but
  // never act. Everything else comes from `legal`; see this file's header.
  const spectating = !live || isSpectator(combat)
  const withdrawOffered = spectating ? [] : combatCloakWithdrawalDestinations()
  const declineCandidate = spectating ? null : combatCloakWithdrawalDeclineCandidate()

  if (withdrawOffered.length === 0 && declineCandidate === null) return null

  return (
    <div className="hud-combat__cloak" role="status">
      <p className="hud-combat-cloak__title">
        One of your cloaked units would be destroyed — withdraw it, or let it stand.
      </p>
      {withdrawOffered.length > 0 && (
        <button
          type="button"
          className="hud-combat-cloak__btn hud-combat-cloak__withdraw"
          onClick={() => beginCloakWithdrawalPick()}
        >
          Withdraw the cloaked unit
        </button>
      )}
      {declineCandidate !== null && (
        <button
          type="button"
          className="hud-combat-cloak__btn hud-combat-cloak__decline"
          onClick={() => submitCloakWithdrawalDecline()}
        >
          Decline withdrawal
        </button>
      )}
      {withdrawOffered.length > 0 && (
        <p className="hud-combat-cloak__hint">
          The board opens so you can click where to withdraw it.
        </p>
      )}
    </div>
  )
}

/**
 * The bar that stands in for the prompt while the board is open — `CombatRetreatPickBar`'s own
 * shape, one flow over. Mounted OUTSIDE `.hud-combat` by `CombatViewport` (the hide targets that
 * subtree specifically); mounted unconditionally and gates itself to `null` (this repo's standing
 * shape, doc 08 §8).
 *
 * Escape cancels the pick, not the viewport — `CombatViewport` passes `dismissOnEscape={false}`
 * while EITHER pick (retreat or cloak) is running, precisely so this handler owns the key.
 */
export function CombatCloakWithdrawalPickBar() {
  const picking = useSyncExternalStore(
    subscribeCloakWithdrawalPick,
    cloakWithdrawalPickActive,
    cloakWithdrawalPickActive,
  )
  useLiveLegalSeq()

  useEffect(() => {
    if (!picking) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') endCloakWithdrawalPick()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [picking])

  if (!picking) return null

  return (
    <div className="hud-combat__cloak-pick" role="status">
      <p className="hud-combat-cloak__title">Click a highlighted area to withdraw the unit there.</p>
      <p className="hud-combat-cloak__hint">
        The combat window is waiting behind the board — it comes back either way.
      </p>
      <button
        type="button"
        className="hud-combat-cloak__btn hud-combat-cloak-pick__cancel"
        onClick={() => endCloakWithdrawalPick()}
      >
        Cancel
      </button>
    </div>
  )
}
