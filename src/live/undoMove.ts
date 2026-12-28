/** Taking back moves of the turn that is still going on, in games with the option for it. */
import { useConsoleStore } from '../console/consoleStore'
import { useBuildStagingStore } from '../state/buildStagingStore'
import { useSetupPlacementStore } from '../state/setupPlacementStore'
import { useStartingForcesStore } from '../state/startingForcesStore'
import { submitDirect } from './commandBridge'
import type { SubmitOutcome } from './commandBridge'
import { useChooserStore } from './hud/chooserStore'
import { useEventCardComposeStore } from './hud/eventCardComposeStore'
import { useEventCardPlayStore } from './hud/eventCardPlayStore'
import { useHandDiscardStore } from './hud/handDiscardStore'
import { useSpecialResearchPickStore } from './hud/specialResearchPickStore'
import { useLiveStore } from './liveStore'
import { clearRetreatDraft } from './retreatDraft'
import { getLiveSession } from './sessionRegistry'

/** How many moves the player can take back now, or null in a game without undo. */
export function useUndoableMoves(): number | null {
  return useLiveStore((s) =>
    s.wireView?.state.ruleset?.variants?.includes('UNDO')
      ? (s.wireView.undoableMoves ?? null)
      : null,
  )
}

/** What was picked or staged belongs to a position that is gone. */
function dropDrafts(): void {
  useChooserStore.getState().close()
  useBuildStagingStore.getState().clear()
  useStartingForcesStore.getState().clear()
  useSetupPlacementStore.setState({ provisional: null, zAxisMajorEnd: null })
  useHandDiscardStore.getState().clear()
  useSpecialResearchPickStore.getState().clear()
  useEventCardComposeStore.getState().clear()
  useEventCardPlayStore.getState().clearSelection()
  clearRetreatDraft()
}

export async function submitUndo(): Promise<SubmitOutcome | null> {
  const session = getLiveSession()
  const player = useLiveStore.getState().wireView?.player
  if (!session || player === undefined) return null
  const outcome = await submitDirect(session, { '@type': 'Undo', player })
  if (outcome.kind === 'ok') dropDrafts()
  return outcome
}

/** Whether the newest thing that happened is that this seat took a move back. */
export function hasJustUndone(): boolean {
  const { activeSeat, eventTail } = useConsoleStore.getState()
  const last = eventTail.findLast((e) => e.seat === activeSeat)?.event
  return (
    last?.['@kind'] === 'MoveUndone' && last.player === useLiveStore.getState().wireView?.player
  )
}
