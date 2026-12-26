/**
 * CombatCloakWithdrawalPrompt — the Step-7 cloak-withdrawal handoff, from inside the combat
 * viewport (this task).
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

  // Mock mode renders nothing (a live-only branch, never a replacement). A spectator may watch
  // but never act.
  const spectating = !live || isSpectator(combat)
  const withdrawOffered = spectating ? [] : combatCloakWithdrawalDestinations()
  const declineCandidate = spectating ? null : combatCloakWithdrawalDeclineCandidate()

  if (withdrawOffered.length === 0 && declineCandidate === null) return null

  return (
    <div className="hud-combat__cloak" role="status">
      <p className="hud-combat-cloak__title">
        A cloaked unit of yours is about to be destroyed. Withdraw it?
      </p>
      {withdrawOffered.length > 0 && (
        <button
          type="button"
          className="hud-combat-cloak__btn hud-combat-cloak__withdraw"
          onClick={() => beginCloakWithdrawalPick()}
        >
          Withdraw it
        </button>
      )}
      {declineCandidate !== null && (
        <button
          type="button"
          className="hud-combat-cloak__btn hud-combat-cloak__decline"
          onClick={() => submitCloakWithdrawalDecline()}
        >
          Let it be destroyed
        </button>
      )}
      {withdrawOffered.length > 0 && (
        <p className="hud-combat-cloak__hint">You choose the area on the map.</p>
      )}
    </div>
  )
}

/**
 * The bar that stands in for the prompt while the board is open — `CombatRetreatPickBar`'s own
 * shape, one flow over. Mounted OUTSIDE `.hud-combat` by `CombatViewport` (the hide targets that
 * subtree specifically); mounted unconditionally and gates itself to `null`.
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
      <p className="hud-combat-cloak__title">Pick a highlighted area for the unit</p>
      <p className="hud-combat-cloak__hint">The battle comes back afterwards.</p>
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
