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
  const openManager = {
    label: 'Open Manager',
    onClick: () => window.location.assign(managerUrl()),
  }

  if (gate === 'refused') {
    return (
      <ShellNotice title="This seat is no longer valid" actions={[openManager, sample]}>
        The server did not accept your saved seat. Open the game again from the game list to get a
        new link.
      </ShellNotice>
    )
  }
  if (gate === 'unreachable') {
    return (
      <ShellNotice
        title="Can't reach the game server"
        actions={[
          { label: 'Try again now', onClick: actions.retryConnect },
          { ...openManager, secondary: true },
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
