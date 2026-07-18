import { describe, expect, it } from 'vitest'
import { createConcurrencyQueue } from './loadQueue'

function deferred<T>() {
  let resolve!: (v: T) => void
  const promise = new Promise<T>((r) => {
    resolve = r
  })
  return { promise, resolve }
}

describe('createConcurrencyQueue', () => {
  it('never runs more than `limit` tasks concurrently', async () => {
    const queue = createConcurrencyQueue(2)
    let maxActiveObserved = 0
    const gates = Array.from({ length: 6 }, () => deferred<void>())

    const runs = gates.map((gate, i) =>
      queue.schedule(async () => {
        maxActiveObserved = Math.max(maxActiveObserved, queue.activeCount())
        await gate.promise
        return i
      }),
    )

    // Let microtasks settle so the first `limit` tasks actually start.
    await Promise.resolve()
    await Promise.resolve()
    expect(queue.activeCount()).toBe(2)

    // Release them one at a time; activeCount should never exceed the limit.
    for (const gate of gates) {
      gate.resolve()
      await Promise.resolve()
      await Promise.resolve()
      expect(queue.activeCount()).toBeLessThanOrEqual(2)
    }

    const results = await Promise.all(runs)
    expect(results.sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5])
    expect(maxActiveObserved).toBeLessThanOrEqual(2)
    expect(queue.activeCount()).toBe(0)
  })

  it('propagates task rejection to the caller without blocking the queue', async () => {
    const queue = createConcurrencyQueue(1)
    const failing = queue.schedule(async () => {
      throw new Error('boom')
    })
    await expect(failing).rejects.toThrow('boom')

    const next = await queue.schedule(async () => 42)
    expect(next).toBe(42)
    expect(queue.activeCount()).toBe(0)
  })

  it('runs a single task immediately with limit=1', async () => {
    const queue = createConcurrencyQueue(1)
    const result = await queue.schedule(async () => 'ok')
    expect(result).toBe('ok')
  })

  it('rejects a non-positive limit', () => {
    expect(() => createConcurrencyQueue(0)).toThrow()
  })
})
