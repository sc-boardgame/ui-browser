/**
 * Shared prop shape for the four command editors (hookup Phase 2, Stream D). Kept in a `.ts`
 * module so the editor `.tsx` files stay component-only (react-refresh / only-export-components).
 * Each editor is a thin React driver over a pure `core` editor module: it edits `command` in place
 * against the seat's `view` + `catalog`, then reports the edited command up via `onConfirm`, or
 * backs out via `onCancel`.
 */
import type { CatalogIndex, Command, PlayerView } from 'sc-console/core'

export interface EditorProps {
  command: Command
  view: PlayerView | undefined
  catalog: CatalogIndex | undefined
  onConfirm: (edited: Command) => void
  onCancel: () => void
}
