import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

it("allows index.html's inline script and no other", () => {
  const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
  const inline = [...read('index.html').matchAll(/<script>([\s\S]*?)<\/script>/g)].map(
    ([, script]) => `'sha256-${createHash('sha256').update(script!).digest('base64')}'`,
  )
  const [, allowed] = /script-src 'self' ([^;]*);/.exec(read('deploy/nginx/default.conf'))!
  expect(allowed!.split(' ')).toEqual(inline)
})
