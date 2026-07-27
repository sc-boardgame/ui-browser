/**
 * rawPayload — the `raw` toggle's screen-appropriate payload (console-tabs task follow-up: real
 * play report "'raw' checkmark in legalcmd tab shows the raw 'view' json - not the raw
 * legalcommand json"). Every screen dumps `view` EXCEPT 'legalcmd', whose data source is the
 * `legal` command array threaded from `liveStore` (see `screenBuilders.ts`'s doc comment on
 * `buildLegalCommands`), not `view` — so its raw output must be the legal commands' wire JSON,
 * not the view. Mirrors the terminal's `showLegalCmd` (`ui-console/src/tui/screens.ts`):
 * `if (isRaw) return raw(ctx, commands.map((c) => toWireJson(c)))`. Where the browser panel and
 * the terminal disagree, the terminal is the intended semantics (project standing rule).
 *
 * Factored into its own pure module — same reasoning `screenBuilders.ts` gives one function up —
 * so the screen→payload mapping is unit-testable without a DOM, and so `ScreenView.tsx`'s JSX
 * doesn't grow a special-case `if`.
 */
import { toWireJson } from 'sc-console/core'
import type { Command, PlayerView } from 'sc-console/core'
import type { ScreenKey } from './consoleStore'

/**
 * Builds the raw-toggle body for `screen`. `legal` is only consulted for 'legalcmd' — every
 * other screen ignores it and dumps `view`, unchanged from the pre-fix behavior.
 *
 * No truncation: `raw` is a debug affordance, and this project's standing rule is never to
 * silently truncate it. A mid-game hand can legitimately produce a large `legal` set (a static
 * reading of `LegalCommandGenerator` predicted thousands of `PlayEventCard` entries; an
 * early-game measurement saw 40) — dumping it in full is the honest, defensible choice for a
 * debug view; hiding entries would defeat the toggle's purpose.
 */
export function buildRawPayload(
  screen: ScreenKey,
  view: PlayerView,
  legal: Command[] | null,
): string {
  if (screen !== 'legalcmd') return JSON.stringify(view, null, 2)
  // Distinguish "not yet fetched" (null) from "fetched, zero legal commands" ([]) — neither
  // should render as a blank string or the bare word "null".
  if (legal === null) return '(legal commands not yet fetched)'
  return JSON.stringify(legal.map((cmd) => toWireJson(cmd)), null, 2)
}
