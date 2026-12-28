import type { CombatEffect } from './combatTypes'

export interface EffectChip {
  key: string
  icon: 'attack' | 'health' | null
  text: string
  spoken: string
  kind: CombatEffect['kind']
  /** Counts only in some skirmishes, or not yet. */
  depends: boolean
}

const rank = (kind: CombatEffect['kind'], depends: boolean) =>
  kind === 'debuff' ? 0 : depends ? 2 : 1

/** A penalty is never the one that has no room, and what is certain comes before what depends. */
const byWeight = (a: EffectChip, b: EffectChip) => rank(a.kind, a.depends) - rank(b.kind, b.depends)

/** The list, in the order of the chips. */
export function inChipOrder(effects: readonly CombatEffect[]): CombatEffect[] {
  return [...effects].sort((a, b) => rank(a.kind, !!a.when) - rank(b.kind, !!b.when))
}

/** One chip per kind of effect. What counts everywhere is added up; what still depends on
 *  something stays a chip of its own, so no total promises too much. */
export function effectChips(effects: readonly CombatEffect[]): EffectChip[] {
  const chips: EffectChip[] = []
  for (const stat of ['attack', 'health'] as const) {
    const sum = (depends: boolean) =>
      effects
        .filter((e) => Boolean(e.when) === depends)
        .reduce((total, e) => total + (e[stat] ?? 0), 0)
    for (const depends of [false, true]) {
      const total = sum(depends)
      if (total === 0) continue
      chips.push({
        key: `${stat}-${depends}`,
        icon: stat,
        text: `+${total}`,
        spoken: `${depends ? 'up to ' : ''}+${total} ${stat}`,
        kind: 'buff',
        depends,
      })
    }
  }
  for (const effect of effects) {
    if (effect.attack || effect.health) continue
    const depends = Boolean(effect.when)
    const same = chips.find((c) => c.text === effect.label && c.kind === effect.kind)
    if (same) same.depends &&= depends
    else {
      chips.push({
        key: effect.id,
        icon: null,
        text: effect.label,
        spoken: effect.label,
        kind: effect.kind,
        depends,
      })
    }
  }
  return chips.sort(byWeight)
}
