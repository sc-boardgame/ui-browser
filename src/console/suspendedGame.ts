/**
 * The manager switches the server of an asynchronous game off when nobody has been at it for a
 * while. This wakes it again, and lets go of it when nobody looks at this page any more.
 */
import { loadConnection, SPECTATOR } from './connectionConfig'
import { useConsoleStore } from './consoleStore'
import { askManager } from './managerGame'

/** How often a game that is waking up is tried. */
export const WAKING_RETRY_MS = 1500
/** A connection that is back sooner was only interrupted. */
export const LOST_AFTER_MS = 2000
const ASK_AGAIN_MS = 10_000
export const LET_GO_AFTER_MS = 5 * 60_000

interface Answer {
  /** It is starting and can be played in a moment. */
  waking: boolean
  /** Whether the manager switches it off when nobody is at it. */
  suspends: boolean
}

/** Asks for the game's server to be started if it is off; `null` if the manager can't say. */
export async function wakeGame(): Promise<Answer | null> {
  const seat = loadConnection().seats[0]
  // Who only watches doesn't keep a game up.
  if (seat?.player === SPECTATOR) return null
  const answer = await askManager('wake', seat?.token, { method: 'POST' })
  if (typeof answer !== 'object' || answer === null) return null
  const { waking, suspends } = answer as Partial<Answer>
  return { waking: waking === true, suspends: suspends === true }
}

/** Wakes the game when its connection is lost for that reason, and reconnects. Returns a disposer. */
export function installWaking(reconnect: () => Promise<void>): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined
  let busy = false
  let disposed = false

  const lost = () => {
    const { connectionState, connectGate } = useConsoleStore.getState()
    return (
      connectGate === null && (connectionState === 'reconnecting' || connectionState === 'stopped')
    )
  }
  const schedule = (ms: number) => {
    if (busy || disposed) return
    clearTimeout(timer)
    timer = lost() ? setTimeout(() => void look(), ms) : undefined
  }
  const look = async (): Promise<void> => {
    if (!lost() || document.visibilityState !== 'visible') return
    busy = true
    const answer = await wakeGame()
    if (answer?.waking) useConsoleStore.setState({ waking: true })
    const { waking, connectionState } = useConsoleStore.getState()
    // A stream that was stopped does not connect again by itself.
    if (waking || (answer && connectionState === 'stopped')) await reconnect().catch(() => {})
    if (lost() && !answer?.waking) useConsoleStore.setState({ waking: false })
    busy = false
    schedule(answer?.waking ? WAKING_RETRY_MS : ASK_AGAIN_MS)
  }
  const onVisible = () => {
    if (document.visibilityState === 'visible') schedule(0)
  }

  const unsubscribe = useConsoleStore.subscribe((state, before) => {
    if (state.connectionState === before.connectionState) return
    if (state.connectionState === 'live') useConsoleStore.setState({ waking: false })
    schedule(state.waking ? WAKING_RETRY_MS : LOST_AFTER_MS)
  })
  document.addEventListener('visibilitychange', onVisible)
  return () => {
    disposed = true
    unsubscribe()
    document.removeEventListener('visibilitychange', onVisible)
    clearTimeout(timer)
  }
}

/** Calls `letGo` once the page has been hidden for a while, if the game is one that is suspended. */
export function installLettingGo(letGo: () => void): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined
  const onVisibility = () => {
    clearTimeout(timer)
    if (document.visibilityState !== 'hidden') return
    timer = setTimeout(() => {
      // Nothing is woken by asking: this page is still connected.
      void wakeGame().then((answer) => {
        if (!answer?.suspends || document.visibilityState !== 'hidden') return
        letGo()
        // What is most likely true by the time somebody looks.
        useConsoleStore.setState({ waking: true })
      })
    }, LET_GO_AFTER_MS)
  }
  document.addEventListener('visibilitychange', onVisibility)
  return () => {
    document.removeEventListener('visibilitychange', onVisibility)
    clearTimeout(timer)
  }
}
