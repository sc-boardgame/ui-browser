/**
 * Pure logic: derive a 2-letter placeholder-badge initial pair from a leader/name
 * string (see docs .../05-component-specs.md §1.2 — "AM"/"AL"/"QB" examples).
 *
 * Rule: drop short connective stop-words ("of", "the") when picking the two source
 * words, then take the first letter of the first word + first letter of the last
 * word. A single significant word contributes its own first two letters instead.
 */

const STOP_WORDS = new Set(['of', 'the'])

export function leaderInitials(name: string): string {
  const words = name
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 0)
  if (words.length === 0) return ''

  const significant = words.filter((w) => !STOP_WORDS.has(w.toLowerCase()))
  const pool = significant.length > 0 ? significant : words

  if (pool.length === 1) {
    return pool[0].slice(0, 2).toUpperCase()
  }
  const first = pool[0][0]
  const last = pool[pool.length - 1][0]
  return (first + last).toUpperCase()
}
