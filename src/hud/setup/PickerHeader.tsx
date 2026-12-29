import { useSeatName } from '../../live/seats'

export interface PickerHeaderProps {
  eyebrow?: string
  title: string
  detail: string
}

export function PickerHeader({ eyebrow, title, detail }: PickerHeaderProps) {
  const seat = useSeatName()
  return (
    <header className="faction-picker__header">
      {eyebrow && <p className="faction-picker__eyebrow">{eyebrow}</p>}
      <h1 className="faction-picker__title">
        {seat && <span className="faction-picker__seat">{seat}:</span>}
        {title}
      </h1>
      <p className="faction-picker__detail">{detail}</p>
    </header>
  )
}
