/**
 * CommandsArea — the bottom-centre "Commands" strip (Iteration 6, Stream E, doc 07). Renders the
 * LEGAL commands that need no board target at all as plain buttons: Tier 1 ("prompted" — the
 * engine is waiting on you — auto-expanded) above Tier 2 (rare, behind the "Commands ▲" toggle;
 * today just `UseDoubleTime`, since destroy moved to entity clicks, doc 08). **Renders nothing at
 * all** the moment neither tier has anything to show (doc 07 §5) — the empty case doc 05 §4 step
 * 12 calls the most likely way this ships wrong, so it is exercised directly in
 * `commandsArea.test.ts` rather than only implied by this component.
 *
 * Live-only, like every sibling in this folder (`CommandChooser`, `LiveToasts`): mounted by
 * `LiveHud.tsx`, which already gates on `useIsLiveMode()`, so mock mode mounts nothing new here —
 * no listeners, no DOM.
 *
 * All classification/filtering logic lives in the pure `../commandsArea.ts` — this component only
 * renders its output and owns the one piece of genuinely-local UI state, whether Tier 2 is
 * expanded (component-local `useState`, not a store — doc 07 §5, the same reasoning that keeps
 * `menuNav`'s state out of `consoleStore`).
 *
 * Every button submits verbatim through `submitAndReport` (doc 07 §7) — never a chooser, never a
 * console hand-off. `liveLabelCtx()`/`labelCommand` are the same label source `CommandChooser` and
 * `contextBanner` use, never a hand-written string.
 *
 * NOT BUILT HERE — the seam for M11 (doc 07 §4(b)), a later milestone: an inline refinement menu
 * on `UseSpecializedStrategy` (a card-set picker), and a plain button for `UseIndustrialStrategy`
 * that opens the build/resource overlay. Both command types stay out of `COMMANDS_AREA_TIERS`
 * entirely for now (`../commandsArea.ts`'s `EXCLUDED_COMMAND_TYPES`), so neither can appear here
 * yet — see that file's header comment for the exact two-step change that plugs M11 in. Every
 * other button in this component stays exactly as-is when that lands.
 */
import { useEffect, useState } from 'react'
import { labelCommand } from 'sc-console/core'
import type { Command } from 'sc-console/core'
import { useCommandsAreaEntries } from '../liveReact'
import { liveLabelCtx, submitAndReport } from '../liveGestures'
import { commandsAreaVisibility } from '../commandsArea'
import './CommandsArea.css'

function CommandRow({ cmd }: { cmd: Command }) {
  // Built fresh per render (only rendered while the bar is visible) — mirrors CommandChooser.tsx's
  // own `liveLabelCtx()` call site.
  const labelCtx = liveLabelCtx()
  return (
    <button
      type="button"
      className="live-commands__row"
      onClick={() => void submitAndReport(cmd)}
    >
      {labelCommand(cmd, labelCtx)}
    </button>
  )
}

export function CommandsArea() {
  const { prompted, common } = useCommandsAreaEntries()
  const { visible, tier2Available } = commandsAreaVisibility({ prompted, common })
  const [expanded, setExpanded] = useState(false)

  // Collapse automatically once the toggle disappears, so a later, unrelated re-appearance of
  // Tier 2 never starts pre-expanded (doc 07 §5's "collapse automatically when the bar goes
  // empty" — narrowed here to "when Tier 2 specifically goes empty", the actual thing this flag
  // gates).
  useEffect(() => {
    if (!tier2Available) setExpanded(false)
  }, [tier2Available])

  if (!visible) return null

  return (
    <div className="live-commands">
      {prompted.length > 0 && (
        <div className="live-commands__tier live-commands__tier--prompted">
          {prompted.map((cmd, i) => (
            <CommandRow key={`prompted-${i}`} cmd={cmd} />
          ))}
        </div>
      )}
      {expanded && common.length > 0 && (
        <div className="live-commands__tier live-commands__tier--common">
          {common.map((cmd, i) => (
            <CommandRow key={`common-${i}`} cmd={cmd} />
          ))}
        </div>
      )}
      {tier2Available && (
        <button
          type="button"
          className="live-commands__toggle"
          aria-expanded={expanded}
          onClick={() => setExpanded((e) => !e)}
        >
          Commands {expanded ? '▼' : '▲'}
        </button>
      )}
    </div>
  )
}
