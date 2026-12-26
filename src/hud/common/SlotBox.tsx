/** [PLACEHOLDER] module/resource slot outline. */
import './SlotBox.css'

export interface SlotBoxProps {
  filled?: boolean
  size?: number
  className?: string
}

export function SlotBox({ filled = false, size = 22, className }: SlotBoxProps) {
  return (
    <div
      className={`hud-slot-box${filled ? ' hud-slot-box--filled' : ''}${className ? ` ${className}` : ''}`}
      style={{ width: size, height: size }}
      role="img"
      aria-label={filled ? 'Filled module slot' : 'Empty module slot'}
    />
  )
}
