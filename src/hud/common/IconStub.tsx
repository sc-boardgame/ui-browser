/**
 * [PLACEHOLDER] generic labeled placeholder box for any not-yet-arted icon (docs
 * .../05-component-specs.md §4). Shows the label's first letter with a tooltip/aria
 * label carrying the full name.
 */
import './IconStub.css'

export interface IconStubProps {
  name: string
  size?: number
  className?: string
}

export function IconStub({ name, size = 28, className }: IconStubProps) {
  return (
    <div
      className={`hud-icon-stub${className ? ` ${className}` : ''}`}
      style={{ width: size, height: size, fontSize: Math.max(9, Math.round(size * 0.4)) }}
      title={name}
      aria-label={name}
      role="img"
    >
      {name.slice(0, 1).toUpperCase()}
    </div>
  )
}
