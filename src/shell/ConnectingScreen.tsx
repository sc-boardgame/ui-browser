import { useConsole } from '../console/useConsole'
import type { ConnectGate } from '../console/consoleStore'
import { managerUrl } from '../platform/runtimeConfig'
import { ShellNotice } from './ShellNotice'

/** Shown while a saved seat has no live game yet, so the sample board never passes for the real one. */
export function ConnectingScreen({ gate }: { gate: ConnectGate }) {
  const { actions } = useConsole()
  const sample = {
    label: 'Open the sample board',
    onClick: actions.leaveConnectGate,
    secondary: true,
  }
  const exitGame = {
    label: 'Exit Game',
    onClick: () => window.location.assign(managerUrl()),
  }

  if (gate === 'refused') {
    return (
      <ShellNotice title="This seat is no longer valid" actions={[exitGame, sample]}>
        The server did not accept your saved seat. Open the game again from the game list to get a
        new link.
      </ShellNotice>
    )
  }
  if (gate === 'waking') {
    return (
      <ShellNotice
        title="Waking up the game…"
        role="status"
        actions={[{ ...exitGame, secondary: true }]}
      >
        Nobody has been here for a while, so the game was asleep. It opens by itself in a few
        seconds.
      </ShellNotice>
    )
  }
  if (gate === 'unreachable') {
    return (
      <ShellNotice
        title="Can't reach the game server"
        actions={[
          { label: 'Try again now', onClick: actions.retryConnect },
          { ...exitGame, secondary: true },
          sample,
        ]}
      >
        Your seat is saved. The game opens by itself as soon as the server answers.
      </ShellNotice>
    )
  }
  return (
    <ShellNotice title="Connecting to your game…" role="status">
      This usually takes a moment.
    </ShellNotice>
  )
}
