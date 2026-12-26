export interface PickerHeaderProps {
  eyebrow?: string
  title: string
  detail: string
}

export function PickerHeader({ eyebrow, title, detail }: PickerHeaderProps) {
  return (
    <header className="faction-picker__header">
      {eyebrow && <p className="faction-picker__eyebrow">{eyebrow}</p>}
      <h1 className="faction-picker__title">{title}</h1>
      <p className="faction-picker__detail">{detail}</p>
    </header>
  )
}
