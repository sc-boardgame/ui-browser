/**
 * [PLACEHOLDER] small grid of empty/filled module slots (docs
 * .../05-component-specs.md §2.3). Static, non-interactive.
 */
import { useGameStore } from '../../state/gameStore'
import { SlotBox } from '../common/SlotBox'
import './ModuleSlots.css'

export function ModuleSlots() {
  const slots = useGameStore((s) => s.localPlayer.moduleSlots)

  return (
    <div className="hud-module-slots" aria-label="Module slots">
      {slots.map((slot) => (
        <SlotBox key={slot.id} filled={slot.filled} />
      ))}
    </div>
  )
}
