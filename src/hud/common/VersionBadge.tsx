/**
 * Small, unobtrusive UI version readout — the maintainer's CI/deployment request: "the version
 * number of the ui (git tag) is somewhere displayed in the ui". `__UI_VERSION__` is a build-time
 * constant (`vite.config.ts`'s `define`, resolved by `scripts/uiVersion.ts`'s env-var /
 * git-describe / package.json fallback chain — see that file's header for why a bare
 * `git describe` at config-eval time is unsafe: CI/Docker build contexts routinely have neither
 * `git` nor `.git`).
 *
 * [Iteration 16 follow-up] MOVED INTO THE MENU — maintainer: *"move the version number indicator
 * into the menu (bottom of the menu)"*. It used to be its own top-level sibling in `HudOverlay`,
 * fixed in the top-left corner of `TopBar`'s strip. That corner is no longer free: the viewport
 * frame now spans the whole screen and the left rail's first player card starts at the very top,
 * so an always-on badge there would sit over a card.
 *
 * It is now the last child of the top-bar menu's popover (`hud/top/TopBar.tsx`), which is a better
 * home for it on its own merits: a build identifier is something you go looking for when reporting
 * a problem, not something that needs to be on screen during play. The component itself is
 * unchanged apart from its positioning — same `__UI_VERSION__` constant, same `aria-hidden`, same
 * `pointer-events: none` (purely informational, never intercepts a click).
 */
import './VersionBadge.css'

export function VersionBadge() {
  return (
    <div className="hud-version-badge" aria-hidden="true">
      {__UI_VERSION__}
    </div>
  )
}
