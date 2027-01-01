/** Restores a saved connection, retrying for as long as the server cannot be reached. */
import type { GameSession } from 'sc-console/core'
import { loadConnection, type ConsoleConnection } from './connectionConfig'
import { useConsoleStore } from './consoleStore'
import { restoreConnection } from './sessionActions'
import { syncGameIdentity } from './sessionWiring'
import { WAKING_RETRY_MS, wakeGame } from './suspendedGame'

export const RESTORE_BACKOFF_MS = [1000, 2000, 4000, 8000, 15000]

export interface RestoreLoop {
  /** Skip the current wait and try again at once. */
  retryNow: () => void
  /** Give up, e.g. because the player chose the sample board or another server. */
  stop: () => void
  done: Promise<void>
}

export function startRestoreLoop(session: GameSession, initial: ConsoleConnection): RestoreLoop {
  let stopped = false
  let wake: (() => void) | undefined

  const wait = (ms: number) =>
    new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, ms)
      wake = () => {
        clearTimeout(timer)
        resolve()
      }
    })

  const run = async (): Promise<void> => {
    let conn = initial
    for (let attempt = 0; !stopped; attempt++) {
      // First, so a feed left over from another game cannot swallow this game's events.
      await syncGameIdentity(session)
      if (stopped) return
      const outcome = await restoreConnection(session, conn)
      if (stopped) return
      if (outcome !== 'unreachable') {
        useConsoleStore.setState({ connectGate: outcome === 'refused' ? 'refused' : null })
        return
      }
      const waking = (await wakeGame())?.waking === true
      if (stopped) return
      useConsoleStore.setState((s) =>
        s.connectGate === null ? {} : { connectGate: waking ? 'waking' : 'unreachable' },
      )
      const backoff = RESTORE_BACKOFF_MS[Math.min(attempt, RESTORE_BACKOFF_MS.length - 1)]!
      await wait(waking ? WAKING_RETRY_MS : backoff)
      conn = { ...loadConnection(), open: undefined, mapLive: undefined }
    }
  }

  return {
    retryNow: () => wake?.(),
    stop: () => {
      stopped = true
      wake?.()
    },
    done: run(),
  }
}
