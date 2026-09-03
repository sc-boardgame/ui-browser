/**
 * PickerHeader — the Setup picker's one header, shared by both surfaces so they read as one screen
 * changing mode rather than two screens: an eyebrow, the title, a status pill, and the status'
 * one-sentence detail. PURE PRESENTATION over `factionPickerFlow.ts`'s `PickerStatus`.
 */
import type { PickerStatus } from './factionPickerFlow'

export interface PickerHeaderProps {
  eyebrow: string
  title: string
  status: PickerStatus
}

export function PickerHeader({ eyebrow, title, status }: PickerHeaderProps) {
  return (
    <header className="faction-picker__header">
      <div className="faction-picker__heading">
        <p className="faction-picker__eyebrow">{eyebrow}</p>
        <h1 className="faction-picker__title">{title}</h1>
        <p className="faction-picker__detail">{status.detail}</p>
      </div>
      <span
        className={`faction-picker__status${status.active ? ' faction-picker__status--active' : ''}`}
      >
        {status.label}
      </span>
    </header>
  )
}
