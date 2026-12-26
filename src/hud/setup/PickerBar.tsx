import type { ReactNode } from 'react'

export interface PickerBarProps {
  title: string
  detail?: string | undefined
  /** True while the game waits for this player: the only time the bar takes the accent colour. */
  active: boolean
  children?: ReactNode
}

/** The one bar at the bottom of a setup picker: what is asked, and the button that answers it. */
export function PickerBar({ title, detail, active, children }: PickerBarProps) {
  return (
    <footer className={`picker-bar${active ? ' picker-bar--active' : ''}`}>
      <div className="picker-bar__text" role="status">
        <p className="picker-bar__title">{title}</p>
        {detail && <p className="picker-bar__detail">{detail}</p>}
      </div>
      {children}
    </footer>
  )
}
