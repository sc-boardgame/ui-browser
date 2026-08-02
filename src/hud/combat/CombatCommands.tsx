/**
 * CombatCommands — the combat button area (doc 09 §2.3, doc 10 §2.9, item 9). Mounted once by
 * `CombatChrome` (**W2.0**, a composition point — see that file's header).
 *
 * ⚠ **W2.0 SKELETON — renders `null`.** Milestone **J.1** owns this file and `CombatCommands.css`
 * beside it.
 *
 * A sibling of `src/live/hud/CommandsArea.tsx`, not a reuse of it — doc 10 §2.9 lays out four
 * blocking reasons `CommandsArea` cannot serve combat (it renders nothing outside live mode, the
 * import boundary forbids the edge, every battle command is explicitly excluded from it, and its
 * positioning is wrong). This file is visually modelled on `.live-commands`'s skin only.
 *
 * Content, driven entirely from `combatStore` + `state/combatModel.ts`'s `canAct`/completeness
 * predicates: a status line naming the acting player and what he is being asked to do; one Confirm
 * button, disabled with a visible reason when the phase's completeness predicate is false; in
 * `RESOLVE_SKIRMISHES`, a resolved-count readout instead of Confirm.
 *
 * **Positioning — H7.** Absolutely positioned inside `.hud-combat__chrome`, anchored above band 5,
 * taking **no flow space**. It is not a sixth flex band — adding one would shrink band 3 and
 * invalidate the camera fit `combatSceneLayout.ts` was numerically re-solved against.
 */
import './CombatCommands.css'

export function CombatCommands() {
  return null
}
