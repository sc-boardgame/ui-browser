/**
 * confirmHandoff — the map's entry into the console's confirm/editor flow. A map gesture that
 * resolves to a payment/editable-aspect command (currently only `BuildUnit`) has nowhere honest
 * to go except the console's existing `ConfirmSend` + editor stack (`PaymentEditor` et al.) —
 * duplicating that flow client-side would be exactly the kind of second implementation the repo
 * avoids.
 */
import type { Command } from 'sc-console/core'
import { useConsoleStore } from '../console/consoleStore'

/** Hand a fully-formed command to the console's confirm/editor flow: set the mailbox and make
 *  sure the panel is visible. `ConsolePanel` reacts to the mailbox becoming non-null by switching
 *  its (component-local) active tab to Actions; `DoMenu` renders `ConfirmSend` for it. */
export function openConfirmFor(cmd: Command): void {
  useConsoleStore.getState().setPendingConfirm(cmd)
  useConsoleStore.setState({ open: true })
}
