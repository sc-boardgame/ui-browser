/**
 * Pure logic: a small concurrency-capped task queue, used by useCardImage.ts to bound
 * how many full-quality card images decode at once (docs .../06-assets-and-data.md
 * §1.2 — "Cap concurrent fetches/decodes"). Framework-agnostic (no DOM/Image
 * dependency) so it is unit-testable in the default node vitest environment; the
 * DOM-touching part (constructing `new Image()`) lives in useCardImage.ts and just
 * calls `schedule()` with a task that resolves once the image has loaded.
 */
export interface ConcurrencyQueue {
  /** Runs `task` once fewer than `limit` tasks are active; resolves/rejects with it. */
  schedule<T>(task: () => Promise<T>): Promise<T>
  /** Current count of in-flight tasks (for tests/inspection). */
  activeCount(): number
}

export function createConcurrencyQueue(limit: number): ConcurrencyQueue {
  if (limit < 1) throw new Error('createConcurrencyQueue: limit must be >= 1')

  let active = 0
  const waiting: (() => void)[] = []

  function runNext() {
    if (active >= limit) return
    const next = waiting.shift()
    if (!next) return
    active++
    next()
  }

  function schedule<T>(task: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const start = () => {
        task().then(
          (value) => {
            active--
            resolve(value)
            runNext()
          },
          (err) => {
            active--
            reject(err)
            runNext()
          },
        )
      }
      waiting.push(start)
      runNext()
    })
  }

  return { schedule, activeCount: () => active }
}
