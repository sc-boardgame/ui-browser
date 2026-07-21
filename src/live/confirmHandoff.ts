/**
 * confirmHandoff — the map's entry into the console's confirm/editor flow (hookup Phase 3, M4,
 * doc 04 §4.1). A map gesture that resolves to a payment/editable-aspect command (currently only
 * `BuildUnit`) has nowhere honest to go except the console's existing `ConfirmSend` + editor stack
 * (`PaymentEditor` et al.) — duplicating that flow client-side would be exactly the kind of
 * second implementation the repo avoids. `openConfirmFor` is the whole handoff: it drops the
 * command into `consoleStore.pendingConfirm` (a one-shot mailbox, NOT menu-navigation state — see
 * `consoleStore.ts`'s extension-point comment) and ensures the panel is open; `DoMenu` (in
 * `src/console/**`) is the consumer that notices the mailbox and renders `ConfirmSend` for it.
 *
 * Only touches `consoleStore` — the one `live -> console` import the boundary allows (see
 * `src/live/importBoundary.test.ts`). Deliberately does NOT persist `open` to `connectionConfig`
 * the way `consoleStore.toggleOpen` does (mirrors `CommandChooser`'s existing
 * `useConsoleStore.setState({ open: true })` precedent from M3) — this is a transient "the map
 * needs your attention" reveal, not a persisted user preference.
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
