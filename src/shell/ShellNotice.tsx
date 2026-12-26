import type { ReactNode } from 'react'
import './shell.css'

export interface ShellNoticeProps {
  title: string
  children: ReactNode
  actions?: { label: string; onClick: () => void; secondary?: boolean }[]
  /** `alert` for something broken, `status` for something in progress. */
  role?: 'alert' | 'status'
  /** `map` fills only the map layer and leaves the HUD usable. */
  area?: 'app' | 'map'
}

export function ShellNotice({
  title,
  children,
  actions = [],
  role = 'alert',
  area = 'app',
}: ShellNoticeProps) {
  return (
    <div className={area === 'map' ? 'shell-notice shell-notice--map' : 'shell-notice'}>
      <div className="shell-notice__card" role={role}>
        <h1 className="shell-notice__title">{title}</h1>
        <p className="shell-notice__body">{children}</p>
        <div className="shell-notice__actions">
          {actions.map((a) => (
            <button
              key={a.label}
              type="button"
              className={
                a.secondary
                  ? 'shell-notice__button shell-notice__button--secondary'
                  : 'shell-notice__button'
              }
              onClick={a.onClick}
            >
              {a.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
