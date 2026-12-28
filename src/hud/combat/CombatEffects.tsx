import { useEffect, useId, useRef, useState } from 'react'
import { useCombatStore } from '../../state/combatStore'
import { GUARD_TOKEN_ART } from '../../scene/map/tokens/boardTokenAssets'
import { isPhoneSizedViewport } from '../common/phoneViewport'
import { useWindowSize } from '../common/useWindowSize'
import { InPlayCard } from '../inplay/InPlayCard'
import { effectChips, inChipOrder } from './combatEffectChips'
import { AttackIcon, HealthIcon } from './CombatStatIcons'
import type { CombatEffect, CombatSide } from './combatTypes'
import './CombatEffects.css'

const NONE: CombatEffect[] = []

/** What helps or hinders one player in this battle, beside their name. Opens the list of where it
 *  all comes from. */
export function CombatEffects({ side, player }: { side: CombatSide; player: string }) {
  const effects = useCombatStore((s) => s.effects?.[side] ?? NONE)
  const { width, height } = useWindowSize()
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement | null>(null)
  const listId = useId()
  const shown = open && effects.length > 0

  useEffect(() => {
    if (!shown) return
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Element | null
      if (root.current?.contains(target) || target?.closest('.hud-card-enlarged')) return
      setOpen(false)
    }
    // Before the battle window's own Escape, which would close the whole battle.
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      setOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown, true)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown, true)
    }
  }, [shown])

  if (effects.length === 0) return null
  const chips = effectChips(effects)
  const room = isPhoneSizedViewport(width, height) ? 3 : 4
  // A lone "+1" would take the place of the chip it hides.
  const fits = chips.length <= room + 1 ? chips.length : room

  return (
    <div className={`combat-effects combat-effects--${side}`} ref={root}>
      <button
        type="button"
        className="combat-effects__chips"
        aria-expanded={shown}
        aria-controls={shown ? listId : undefined}
        aria-label={`Effects on ${player}: ${chips.map((c) => c.spoken).join(', ')}`}
        onClick={() => setOpen(!open)}
      >
        {chips.slice(0, fits).map(({ key, icon, text, kind, depends }) => (
          <span
            key={key}
            className={`combat-effects__chip combat-effects__chip--${icon ?? kind}${depends ? ' combat-effects__chip--depends' : ''}`}
          >
            {icon === 'attack' && <AttackIcon />}
            {icon === 'health' && <HealthIcon />}
            {text}
          </span>
        ))}
        {fits < chips.length && (
          <span className="combat-effects__more">{chips.length - fits} more</span>
        )}
      </button>
      {shown && (
        <ul className="combat-effects__list" id={listId} aria-label={`Effects on ${player}`}>
          {inChipOrder(effects).map((effect) => (
            <li key={effect.id} className="combat-effects__entry">
              <span className="combat-effects__picture">
                {effect.card !== undefined && <InPlayCard id={effect.card} width={34} />}
                {effect.guardToken && <img src={GUARD_TOKEN_ART.url} alt="" draggable={false} />}
              </span>
              <span className="combat-effects__text">
                <span
                  className={`combat-effects__label${effect.kind === 'debuff' ? ' combat-effects__label--debuff' : ''}`}
                >
                  {effect.label}
                </span>
                {(effect.when ?? effect.note) && (
                  <span className="combat-effects__when">{effect.when ?? effect.note}</span>
                )}
                <span className="combat-effects__source">{effect.source}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
