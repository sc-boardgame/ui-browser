/**
 * [PLACEHOLDER] small colored chip with a label — conquest points, resource card numbers, pile
 * counts.
 */
import './TokenChip.css'

export interface TokenChipProps {
  color: string
  label: string | number
  size?: 'sm' | 'md' | 'lg'
  className?: string
}

export function TokenChip({ color, label, size = 'md', className }: TokenChipProps) {
  return (
    <span
      className={`hud-token-chip hud-token-chip--${size}${className ? ` ${className}` : ''}`}
      style={{ borderColor: color, color, background: `${color}22` }}
    >
      {label}
    </span>
  )
}
