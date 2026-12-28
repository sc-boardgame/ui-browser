/**
 * Passes the start-of-battle ability step by itself when passing is all this seat can do, so a
 * player with nothing to use is never asked.
 */
import { useEffect } from 'react'
import { create } from 'zustand'
import type { Command } from 'sc-console/core'
import { submitDirect } from './commandBridge'
import { combatBattlePassCandidate } from './liveGestures'
import { useIsLiveMode } from './liveReact'
import { useLiveStore } from './liveStore'
import { getLiveSession } from './sessionRegistry'
import { hasJustUndone, submitUndo } from './undoMove'

/** The offer whose automatic pass did not go through. The player passes that one by hand. */
const useFailedPassStore = create<{ legal: readonly Command[] | null }>(() => ({ legal: null }))

function onlyPass(): Command | null {
  return useLiveStore.getState().legal?.length === 1 ? combatBattlePassCandidate() : null
}

async function passEmptyStep(): Promise<void> {
  const pass = onlyPass()
  const session = getLiveSession()
  if (!pass || !session) return
  // Undo led back to this step. The player never saw it, so it goes one move further back.
  if (hasJustUndone()) {
    const undone = await submitUndo()
    if (undone?.kind === 'ok' || undone?.kind === 'repeat') return
  }
  const outcome = await submitDirect(session, pass)
  if (outcome.kind === 'rejected' || outcome.kind === 'error')
    useFailedPassStore.setState({ legal: useLiveStore.getState().legal })
}

/** Mounted once, by the combat viewport. */
export function useSkipEmptyAbilityStep(): void {
  const live = useIsLiveMode()
  const legal = useLiveStore((s) => s.legal)
  useEffect(() => {
    if (live && legal) void passEmptyStep()
  }, [live, legal])
}

/** Whether the ability step's pass is the player's to press: they have something to use, or the
 *  automatic pass failed. */
export function useAsksForBattlePass(): boolean {
  const live = useIsLiveMode()
  const legal = useLiveStore((s) => s.legal)
  const failed = useFailedPassStore((s) => s.legal)
  if (!live || combatBattlePassCandidate() === null) return false
  return onlyPass() === null || legal === failed
}
