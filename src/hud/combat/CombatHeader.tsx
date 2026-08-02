/**
 * CombatHeader — band 1: back button, both player names, the centred title (doc 02 §4).
 *
 * ⚠ **Wave-0 SKELETON — renders `null`.** Milestone **B.2** owns this file.
 *
 * ```
 * ┌──────────────────────────────────────────────────────────────────────────┐
 * │ [←]  Player 1            Combat — Tarsonis Area 2            Player 2     │
 * │                        [PLACEHOLDER background]                           │
 * └──────────────────────────────────────────────────────────────────────────┘
 * ```
 *
 * A three-column CSS grid (`auto 1fr auto`) with the title **absolutely centred**, so an unusually
 * long player name can't shift it off-centre. Long names truncate with an ellipsis plus a `title`
 * attribute (doc 02 §7).
 *
 * | Element | Source | Absent-data behaviour |
 * |---|---|---|
 * | Back button | — | always present |
 * | Left name | opponent's `PlayerState.name` | → player id → `"Opponent"` |
 * | Title | `combatTitle(planetName, areaIndex)` | unresolvable planet → `"Combat"` alone, **never** `"Combat — undefined"` |
 * | Right name | viewer's `PlayerState.name` | → `"You"` |
 * | `[PLACEHOLDER]` badge | constant | present for as long as `<CombatBackdrop>` has no `textureUrl` (README D5) — the repo's standing honesty convention |
 *
 * **No props.** The back button calls `useCombatStore.getState().close()` directly: doc 02 §4.1's
 * exit path *is* `combatStore.close()` and nothing else, so threading an `onBack` through
 * `<CombatChrome>` would buy nothing. `<Modal>`'s own `×` calls the same action — one action, not
 * two.
 *
 * The header is tinted with the **viewer's faction accent** (`--faction-accent`, kept in sync
 * globally by `hud/useFactionTheme.ts`'s `<FactionTheme/>`), *not* the orange of the Figma mock —
 * that orange is placeholder chrome and the repo has one accent system already.
 */
export function CombatHeader() {
  return null
}
