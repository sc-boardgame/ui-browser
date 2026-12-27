/** A number that may legitimately be absent from the view: an em dash then, never `0`. */
export function statText(value: number | undefined): string {
  return value === undefined ? '—' : String(value)
}
