/**
 * CombatRetreatNotice — what the combat viewport says while a Step-9 retreat is owed. It says
 * **only that**: there is no destination to choose here, and no button that answers anything.
 */
import { useCombatStore } from '../../state/combatStore'
import { isSpectator } from '../../state/combatModel'
// `hud/** -> live/**` is the allowed import edge (`live/importBoundary.test.ts`). `useIsLiveMode`
// is a reactive subscription; `useLiveLegalSeq` is the re-render trigger for the `getState()`-based
// read below — `CombatChoiceOverlay.tsx`'s own pairing, for the same reason.
import { useIsLiveMode, useLiveLegalSeq } from '../../live/liveReact'
import { combatRetreatOwed } from './combatRetreatOwed'
import './CombatRetreatNotice.css'

/** The obligation in words. */
function retreatSentence(requiredCount: number | null): string {
  if (requiredCount === null) return 'You must retreat units out of the contested area.'
  return `You must retreat ${requiredCount} unit${requiredCount === 1 ? '' : 's'} out of the contested area.`
}

export function CombatRetreatNotice() {
  const combat = useCombatStore()
  const live = useIsLiveMode()
  // Subscribed, not memoised away: `setLegal` runs on its own refetch, independent of the reseed
  // `combat` reacts to, and it is what changes the answer below.
  useLiveLegalSeq()

  if (!combatRetreatOwed(live, isSpectator(combat))) return null

  const pending = combat.pending
  const requiredCount = pending && pending['@kind'] === 'Retreat' ? pending.requiredCount : null

  return (
    <div className="hud-combat__retreat-notice" role="status">
      <p className="hud-combat-retreat-notice__title">{retreatSentence(requiredCount)}</p>
      <p className="hud-combat-retreat-notice__hint">
        Drag each unit on the map into a neighbouring area. The battle comes back afterwards.
      </p>
    </div>
  )
}
