/**
 * menuNav — the PURE navigation state machine for the console command drill-down (hookup Phase 2,
 * Stream D — see docs/agents/tasks/hookup1-plan/hookup1-phase2/04-command-menu-and-editors.md
 * §4.1). This is the React re-expression of the terminal's `doMenu.ts` stack, extracted as a pure
 * reducer so it can be unit-tested without a DOM (the ui-browser convention: pure module + test
 * over a component test).
 *
 * The reducer knows nothing about the session, the catalog, or how a tree is built — the component
 * builds `buildMenuTree(commands, labelCtx)` (impure: needs the live catalog/routes) and hands the
 * resulting `MenuNode[]` root in via `open`/`rebuild`. Navigation state (`levels`/`path`) is held
 * here and MUST stay component-local — it is never added to `consoleStore` (Stream B's frozen shape).
 *
 * `MenuNode.children()` is a LAZY thunk; this reducer only ever calls it on an explicit `push`
 * (entering a group) or while re-walking a preserved path on `rebuild` — never a pre-walk of the
 * whole tree (huge legal spaces must not materialize unvisited branches).
 */
import { COMMAND_SPECS } from 'sc-console/core'
import type { Command, EditableAspect, MenuNode } from 'sc-console/core'

export interface MenuState {
  /** Level 0 is the root; each subsequent level is the `children()` of the pushed group. */
  levels: MenuNode[][]
  /** Breadcrumb of the pushed groups' labels — the key to path-preservation across a rebuild. */
  path: string[]
  /** `session.lastSeq` at the moment this tree was built; drives staleness detection. */
  builtAtSeq: number | undefined
  /** True when the last `rebuild` could not re-walk the full previous path (options vanished). */
  pathTruncated: boolean
}

export type MenuAction =
  | { type: 'open'; root: MenuNode[]; seq: number | undefined }
  | { type: 'push'; index: number }
  | { type: 'pop' }
  | { type: 'rebuild'; root: MenuNode[]; seq: number | undefined }

export function initialMenuState(): MenuState {
  return { levels: [], path: [], builtAtSeq: undefined, pathTruncated: false }
}

/** The nodes to render right now (empty before the menu is opened). */
export function currentLevel(state: MenuState): MenuNode[] {
  return state.levels.length > 0 ? (state.levels[state.levels.length - 1] ?? []) : []
}

/** At the root level the "back" control reads `[close menu]` and the root extras are shown. */
export function isRoot(state: MenuState): boolean {
  return state.levels.length <= 1
}

/**
 * A collapsed-count leaf (PlaceStartingForces / Retreat / DiscardCombatCards) stands in for N
 * combinatorial list-field variants — selecting it opens the matching editor as the selection
 * step, BEFORE any confirm screen (§4.1).
 */
export function leafOpensEditor(node: MenuNode): boolean {
  return node.kind === 'leaf' && node.collapsedCount !== undefined
}

/** Re-walk `path` (group labels) through a fresh root, keeping every prefix that still matches. */
function walk(root: MenuNode[], path: string[]): { levels: MenuNode[][]; path: string[] } {
  const levels: MenuNode[][] = [root]
  const kept: string[] = []
  let current = root
  for (const label of path) {
    const node = current.find((n) => n.kind === 'group' && n.label === label)
    if (!node || node.kind !== 'group') break
    current = node.children()
    levels.push(current)
    kept.push(label)
  }
  return { levels, path: kept }
}

export function menuReducer(state: MenuState, action: MenuAction): MenuState {
  switch (action.type) {
    case 'open':
      return { levels: [action.root], path: [], builtAtSeq: action.seq, pathTruncated: false }

    case 'push': {
      const node = currentLevel(state)[action.index]
      if (!node || node.kind !== 'group') return state // leaves don't push — the component confirms
      return {
        ...state,
        levels: [...state.levels, node.children()],
        path: [...state.path, node.label],
        pathTruncated: false,
      }
    }

    case 'pop': {
      if (state.levels.length <= 1) return state
      return {
        ...state,
        levels: state.levels.slice(0, -1),
        path: state.path.slice(0, -1),
        pathTruncated: false,
      }
    }

    case 'rebuild': {
      const walked = walk(action.root, state.path)
      return {
        levels: walked.levels,
        path: walked.path,
        builtAtSeq: action.seq,
        pathTruncated: walked.path.length < state.path.length,
      }
    }

    default:
      return state
  }
}

/**
 * Whether a live active-seat change must force an OPEN menu to rebuild for the new seat. The menu's
 * legal-command set is per-seat-redacted, but `DoMenu` otherwise only re-fetches when
 * `consoleStore.lastSeq` advances — and a seat switch does NOT change `lastSeq` (both seats sit at
 * the same global seq), so without this the Actions tab keeps showing the PREVIOUS seat's commands.
 * Returns true only when a menu is actually open (any screen past the idle open-button) and the seat
 * genuinely changed to a real seat; on the idle button nothing is shown yet, so the next open fetches
 * fresh. Applies to both a manual `switchSeat` and a hotseat auto-switch (both change `activeSeat`).
 */
export function seatChangeForcesMenuRebuild(
  previousSeat: string | null,
  nextSeat: string | null,
  menuIsOpen: boolean,
): boolean {
  return menuIsOpen && nextSeat !== null && nextSeat !== previousSeat
}

/** The editor aspects a command's spec declares (empty ⇒ no Edit button). */
export function editableAspects(cmd: Command): readonly EditableAspect[] {
  return COMMAND_SPECS[cmd['@type']]?.editable ?? []
}
