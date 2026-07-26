/**
 * Shared prop shape for the five command editors (hookup Phase 2 Stream D, + iteration 5 Stream 5's
 * `ResolutionEditor`). Kept in a `.ts` module so the editor `.tsx` files stay component-only
 * (react-refresh / only-export-components). Each editor is a thin React driver over a pure `core`
 * editor module: it edits `command` in place against the seat's `view` + `catalog`, then reports the
 * edited command up via `onConfirm`, or backs out via `onCancel`.
 *
 * `candidates` (iteration 5, doc 05 §4.1's "one plumbing decision"): the raw `legal-commands` list
 * `DoMenu` already fetched to build the menu tree, threaded down for `ResolutionEditor`'s exclusive
 * use. Doc 05 recommends threading this by extending `sc-console`'s `MenuNode` with a
 * `collapsedCommands` field at collapse time — but `ui-console` is a **read-only** reference
 * checkout for this stream (its Iteration-5 work is already landed and owned elsewhere), so that
 * extension isn't ours to make here. Instead, `DoMenu` hands down the SAME `legal` array it already
 * fetched via `session.legalCommands()` to build the tree (see `DoMenu.tsx`'s `fetchAndBuild`) —
 * `ResolutionEditor` calls the already-exported `candidateResolutionsFor(candidates, cmd.cards, card)`
 * to filter it down to one card's offered resolutions, exactly like `sc-console`'s own TUI
 * (`src/tui/editors.ts`'s `runResolutionEditor`) does — except the TUI re-fetches
 * `legalCommands()` itself, and doc 05 explicitly rejects that for this panel ("races the store's
 * `legalSeq` and duplicates work the menu already did"). Optional and unused by the other four
 * editors.
 */
import type { CatalogIndex, Command, PlayerView } from 'sc-console/core'

export interface EditorProps {
  command: Command
  view: PlayerView | undefined
  catalog: CatalogIndex | undefined
  /** The full legal-commands list already fetched to build the menu tree — see header comment.
   *  `undefined` when there is none to hand (e.g. a mailbox-sourced confirm, doc 05 §5: no map
   *  affordance plays an Event card this iteration, so `ResolutionEditor` never actually opens via
   *  that path — the field stays optional defensively, not because it's expected to be missing). */
  candidates?: Command[]
  onConfirm: (edited: Command) => void
  onCancel: () => void
}
