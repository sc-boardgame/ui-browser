/**
 * Shared prop shape for the five command editors. Kept in a `.ts` module so the editor `.tsx`
 * files stay component-only (react-refresh / only-export-components).
 */
import type { CatalogIndex, Command, PlayerView } from 'sc-console/core'

export interface EditorProps {
  command: Command
  view: PlayerView | undefined
  catalog: CatalogIndex | undefined
  /**
   * The full legal-commands list already fetched to build the menu tree — see header comment.
   * `undefined` when there is none to hand.
   */
  candidates?: Command[]
  onConfirm: (edited: Command) => void
  onCancel: () => void
}
