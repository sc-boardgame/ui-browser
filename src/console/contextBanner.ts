/**
 * contextBanner — the pure "why these commands are on offer" banner `DoMenu.tsx` derives from the
 * view's top frame (04 §4.1). Factored into its own module (the same convention as
 * `screenBuilders.ts`/`menuNav.ts`) so it's unit-testable without React and so `DoMenu.tsx` keeps
 * exporting only its component (oxlint's `react/only-export-components` rule for fast refresh).
 */
import { labelOrder, topFrame } from 'sc-console/core'
import type { BattleFrame, CatalogIndex, Frame, PlayerView } from 'sc-console/core'

function planetName(catalog: CatalogIndex | undefined, id: string): string {
  return catalog ? catalog.planetName(id) : id
}

/**
 * `BattleFrame`'s own banner, split out because M9 gave it real sub-state to surface: `pending`
 * (the one `PendingBattleDecision` a battle can be paused on — Step 7's four concurrent facets, or
 * Step 9's retreat) and `triggeredSplash` (Step 8's accumulated splash-casualty queue). Mirrors
 * `ui-console`'s own `tui/doMenu.ts` banner for the same frame — presentation only, no rule logic.
 */
export function battleBanner(frame: BattleFrame, catalog: CatalogIndex | undefined): string {
  const base = `Battle on ${planetName(catalog, frame.planet)} area ${frame.areaIndex} — step ${frame.step}${frame.awaiting ? ` (${frame.awaiting} to act)` : ''}`
  if (!frame.pending) {
    if (frame.step === 'RESOLVE_SPLASH_DAMAGE' && frame.triggeredSplash.length > 0)
      return `${base} — ${frame.triggeredSplash.length} splash casualty/casualties owed`
    if (frame.step === 'START_OF_BATTLE_ABILITIES') return `${base} — use a start-of-battle ability or pass`
    return base
  }
  if (frame.pending['@kind'] === 'Retreat')
    return `${base} — ${frame.pending.side} owes a retreat of ${frame.pending.requiredCount} unit(s)`
  const p = frame.pending
  const facets: string[] = []
  if (p.awaitingTargetChoice.length > 0)
    facets.push(`target choice from ${p.awaitingTargetChoice.join(', ')}`)
  if (p.awaitingCancelReplacement.length > 0)
    facets.push(`Cancel replacement from ${p.awaitingCancelReplacement.join(', ')}`)
  if (p.awaitingCloakWithdrawal.length > 0)
    facets.push(`cloak withdrawal decision from ${p.awaitingCloakWithdrawal.map((e) => e.key).join(', ')}`)
  if (p.awaitingEndOfDestroyChoice != null)
    facets.push(`forced casualty from ${p.awaitingEndOfDestroyChoice}`)
  return facets.length > 0
    ? `${base} — skirmish ${p.skirmishIndex} awaits: ${facets.join('; ')}`
    : `${base} — skirmish ${p.skirmishIndex} resolution pending`
}

/** Presentation-only "why these commands are on offer" banner from the view's top frame (§4.1). */
export function contextBanner(view: PlayerView, catalog: CatalogIndex | undefined): string {
  const frame: Frame | undefined = topFrame(view)
  if (!frame) return 'your move'
  switch (frame['@kind']) {
    case 'SetupFrame':
      if (frame.pendingBaseDecision)
        return `Setup — base decision owed for ${planetName(catalog, frame.pendingBaseDecision.planet)}`
      if (frame.pendingZAxisRoutePlacement.length > 0)
        return `Setup — z-axis route placement (${frame.pendingZAxisRoutePlacement.join(', ')} to act)`
      return `Setup — step ${frame.step}`
    case 'PlanningFrame':
      return 'Planning — place an order'
    case 'ExecutionFrame':
      return frame.revealed
        ? `Order revealed: ${labelOrder(frame.revealed)} — execute it or take an event card`
        : 'Your execution turn — reveal an order first'
    case 'BuildFrame':
      return `Build order on ${planetName(catalog, frame.planet)} — step ${frame.step} (built ${frame.unitsBuilt}) · pass advances`
    case 'MobilizeFrame':
      return `Mobilize on ${planetName(catalog, frame.planet)} — move/transport units, or pass to close`
    case 'BattleFrame':
      return battleBanner(frame, catalog)
    case 'RegroupingFrame':
      return 'Regrouping — play event cards / discard to hand limit'
    case 'GameOverFrame':
      return `Game over — ${frame.kind} victory: ${frame.winners.join(', ')}`
    default:
      return 'your move'
  }
}
