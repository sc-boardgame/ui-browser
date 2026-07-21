/**
 * Stream B3 — applies the LOCAL player's faction color to the document root as
 * `--faction-accent`, so any CSS in the app can pick it up via `var(--faction-accent)`
 * without prop-drilling a color through every chrome component. Pure derivation lives in
 * `state/factionTheme.ts` (`factionAccentColor`) so it stays testable without the DOM;
 * this hook is just the runtime wiring: read the store, compute the color, push it to
 * `:root` in an effect. `src/index.css` seeds a `--faction-accent: var(--panel-accent)`
 * default so there's a sane value before this effect first runs (and in any non-app
 * context, e.g. Storybook-less unit tests that import a `.css` file directly).
 */
import { useEffect } from 'react'
import { useGameStore } from '../state/gameStore'
import { factionAccentColor } from '../state/factionTheme'

export function useFactionTheme(): void {
  const players = useGameStore((s) => s.players)
  const localPlayerId = useGameStore((s) => s.localPlayerId)
  const color = factionAccentColor(players, localPlayerId)

  useEffect(() => {
    document.documentElement.style.setProperty('--faction-accent', color)
  }, [color])
}

/** Render-nothing component form, for call sites that prefer JSX over a bare hook call. */
export function FactionTheme() {
  useFactionTheme()
  return null
}
