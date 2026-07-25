/**
 * Pure policy for modal dismiss behavior (gating modal dismissal on optional props).
 * Encodes the default-true semantics and keeps the logic unit-testable without
 * mounting the component, per the repo's "pure module + test" convention.
 */

/**
 * Whether the modal should dismiss when the user clicks outside the panel.
 * Defaults to `true` when the prop is undefined (preserves backward compatibility).
 */
export function shouldDismissOnClickAway(dismissOnClickAway?: boolean): boolean {
  return dismissOnClickAway !== false
}

/**
 * Whether the modal should dismiss when the user presses Escape.
 * Defaults to `true` when the prop is undefined (preserves backward compatibility).
 */
export function shouldDismissOnEscape(dismissOnEscape?: boolean): boolean {
  return dismissOnEscape !== false
}
