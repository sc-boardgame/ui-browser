/** Why a greyed-out tile can't be built yet: a padlock and the missing level, in full on hover. */
export function LockHint({ hint }: { hint: string }) {
  const level = /(?<!\d)\d+$/.exec(hint)?.[0]
  return (
    <span className="build-model-tile__hint" aria-hidden="true">
      {level && (
        <svg viewBox="0 0 12 12">
          <path d="M3 5.5h6v5H3zM4 5.5V4a2 2 0 0 1 4 0v1.5" />
        </svg>
      )}
      {level ? `Level ${level}` : hint}
    </span>
  )
}
