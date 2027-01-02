/**
 * contextBanner — the pure "why these commands are on offer" banner `DoMenu.tsx` derives from the
 * view's top frame (04 §4.1). Factored into its own module (the same convention as
 * `screenBuilders.ts`/`menuNav.ts`) so it's unit-testable without React and so `DoMenu.tsx` keeps
 * exporting only its component (oxlint's `react/only-export-components` rule for fast refresh).
 */
import { labelAbilityPause, labelOrder, labelVictory, topFrame } from 'sc-console/core'
import type { BattleFrame, CatalogIndex, Frame, PlayerView } from 'sc-console/core'
import { openOrderSpecialSource } from '../live/projection/specialOrder'

function planetName(catalog: CatalogIndex | undefined, id: string): string {
  return catalog ? catalog.planetName(id) : id
}

/**
 * `BattleFrame`'s own banner, split out because M9 gave it real sub-state to surface: `pending`
 * (the one `PendingBattleDecision` a battle can be paused on — Step 7's four concurrent facets,
 * or Step 9's retreat) and `triggeredSplash` (Step 8's accumulated splash-casualty queue).
 */
export function battleBanner(frame: BattleFrame, catalog: CatalogIndex | undefined): string {
  const base = `Battle on ${planetName(catalog, frame.planet)} area ${frame.areaIndex} — step ${frame.step}${frame.awaiting ? ` (${frame.awaiting} to act)` : ''}`
  let body: string
  if (!frame.pending) {
    if (frame.step === 'RESOLVE_SPLASH_DAMAGE' && frame.triggeredSplash.length > 0)
      body = `${base} — ${frame.triggeredSplash.length} splash casualty/casualties owed`
    else if (frame.step === 'START_OF_BATTLE_ABILITIES')
      body = `${base} — use a start-of-battle ability or pass`
    else body = base
  } else if (frame.pending['@kind'] === 'Retreat') {
    body = `${base} — ${frame.pending.side} owes a retreat of ${frame.pending.requiredCount} unit(s)`
  } else if (frame.pending['@kind'] === 'ExcessUnitLoss') {
    body = `${base} — ${frame.pending.side} must choose ${frame.pending.requiredCount} unit(s) to lose`
  } else if (frame.pending['@kind'] === 'StartOfBattleForcedDestroy') {
    body = `${base} — ${frame.pending.abilityOwner}'s opponent must choose a unit to destroy`
  } else if (frame.pending['@kind'] === 'InstallationSwapOffer') {
    body = `${base} — Infest Command Center decision from ${frame.pending.holder}`
  } else {
    const p = frame.pending
    const facets: string[] = []
    if (p.awaitingTargetChoice.length > 0)
      facets.push(`target choice from ${p.awaitingTargetChoice.join(', ')}`)
    if (p.awaitingCancelReplacement.length > 0)
      facets.push(`Cancel replacement from ${p.awaitingCancelReplacement.join(', ')}`)
    if (p.awaitingCloakWithdrawal.length > 0)
      facets.push(
        `cloak withdrawal decision from ${p.awaitingCloakWithdrawal.map((e) => e.key).join(', ')}`,
      )
    // Engine `315ff9c` (the Step 7 pipeline refactor) collapsed the one-field-per-keyword pauses
    // into a single `AbilityPause` slot; `labelAbilityPause` names the keyword that parked us.
    if (p.awaitingAbilityChoice != null)
      facets.push(
        `${labelAbilityPause(p.awaitingAbilityChoice.kind)} from ${p.awaitingAbilityChoice.side}`,
      )
    if (p.awaitingRechargeChoice != null)
      facets.push(`Recharge decision from ${p.awaitingRechargeChoice}`)
    body =
      facets.length > 0
        ? `${base} — skirmish ${p.skirmishIndex} awaits: ${facets.join('; ')}`
        : `${base} — skirmish ${p.skirmishIndex} resolution pending`
  }

  const extras: string[] = []
  if (frame.mustPlayCardsFirstFaceUp)
    extras.push(`${frame.mustPlayCardsFirstFaceUp} must play combat cards face-up first`)
  if (frame.pendingAdaptiveDraw) {
    const d = frame.pendingAdaptiveDraw
    extras.push(`${d.side} awaits an Adaptive Strategy card choice (skirmish ${d.skirmishIndex})`)
  }
  return extras.length > 0 ? `${body} · ${extras.join(' · ')}` : body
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
    case 'PlanningFrame': {
      const extras: string[] = []
      if (frame.pendingPreemptiveActionChoices.length > 0)
        extras.push(
          `Preemptive Action choice owed from ${frame.pendingPreemptiveActionChoices.join(', ')}`,
        )
      if (frame.pendingUnexpectedActionChoices.length > 0)
        extras.push(
          `Unexpected Action choice owed from ${frame.pendingUnexpectedActionChoices.join(', ')}`,
        )
      // BW10.13 (Khala Devotee): the last end-of-Planning pause, after every placement — mirrors
      // ui-console 8b26927's `tui/doMenu.ts` banner. `?.` because an older server's frame doesn't
      // carry the field.
      if (frame.pendingOrderStackRotationChoices?.length > 0)
        extras.push(
          `order-stack rotation owed from ${frame.pendingOrderStackRotationChoices.join(', ')} (Khala Devotee)`,
        )
      return extras.length > 0
        ? `Planning — place an order — ${extras.join('; ')}`
        : 'Planning — place an order'
    }
    case 'ExecutionFrame':
      return frame.revealed
        ? `Order revealed: ${labelOrder(frame.revealed)} — execute it or take an event card`
        : 'Your execution turn — reveal an order first'
    case 'BuildFrame': {
      const free = frame.freeBuildUsed ? ' · free build used' : ''
      const base = `Build order on ${planetName(catalog, frame.planet)} — step ${frame.step} (built ${frame.unitsBuilt})${free} · pass advances`
      if (!openOrderSpecialSource(view, catalog)) return base
      const discount = frame.specialDiscountUsed
        ? 'special order — one-resource discount already used'
        : 'special order — one resource (mineral or gas) may be paid one less, once, this order'
      return `${base} · ${discount}`
    }
    case 'ResearchFrame':
      return `Research order on ${planetName(catalog, frame.planet)} — step ${frame.step}`
    case 'DefendFrame':
      // BW6, and (BW11) Fortified Position's Defend order from Regrouping Step 8 — the one sub-frame
      // that opens outside Execution, so `player` is what says whose it is.
      return `Defend order${frame.player ? ` (${frame.player})` : ''} on ${planetName(catalog, frame.planet)} area ${frame.areaIndex} — move/transport units in, or pass to place the guard token`
    case 'MobilizeFrame':
      return `Mobilize on ${planetName(catalog, frame.planet)} — move/transport units, or pass to close`
    case 'BattleFrame':
      return battleBanner(frame, catalog)
    case 'RegroupingFrame': {
      const base = `Regrouping — step ${frame.step}`
      const extras: string[] = []
      if (frame.pendingStrategyChoices.length > 0)
        extras.push(`Strategy card choice owed from ${frame.pendingStrategyChoices.join(', ')}`)
      if (frame.owesDiscard.length > 0)
        extras.push(`hand-limit discard owed from ${frame.owesDiscard.join(', ')}`)
      // BW11 Stage III decisions hold Step 5 until they drain, and Subtle Planning defers players
      // to a second Leadership roster — mirrors ui-console 8b26927's `tui/doMenu.ts` banner. `?.`
      // because an older server's frame doesn't carry these fields.
      if (frame.pendingLeadershipCardResolutions?.length > 0)
        extras.push(
          `Leadership card resolution owed from ${frame.pendingLeadershipCardResolutions.join(', ')}`,
        )
      if (frame.pendingFreeUnitPlacement)
        extras.push(
          `${frame.pendingFreeUnitPlacement.remaining} free unit(s) owed from ${frame.pendingFreeUnitPlacement.player}`,
        )
      if (frame.pendingPsiDisruptor)
        extras.push(
          frame.pendingPsiDisruptor['@kind'] === 'ChoosingPlanet'
            ? `Psi-Disruptor planet choice owed from ${frame.pendingPsiDisruptor.player}`
            : `Psi-Disruptor retreat owed from ${frame.pendingPsiDisruptor.retreatQueue[0] ?? '?'}`,
        )
      const choice = frame.pendingLeadershipChoice
      if (choice && choice.deferred?.length > 0 && choice.awaiting.length > 0)
        extras.push(
          `Leadership choice owed from ${choice.awaiting.join(', ')} (then ${choice.deferred.join(', ')}, via Subtle Planning)`,
        )
      return extras.length > 0 ? `${base} — ${extras.join('; ')}` : base
    }
    case 'GameOverFrame':
      return `Game over — ${labelVictory(frame.resolution)}: ${frame.winners.join(', ')}`
    default:
      return 'your move'
  }
}
