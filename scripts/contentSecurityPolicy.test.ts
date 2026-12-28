// @vitest-environment jsdom
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, it } from 'vitest'

it("allows index.html's inline script and no other", () => {
  const read = (path: string) => readFileSync(resolve(__dirname, '..', path), 'utf8')
  const page = new DOMParser().parseFromString(read('index.html'), 'text/html')
  const inline = [...page.querySelectorAll('script:not([src])')].map(
    (script) => `'sha256-${createHash('sha256').update(script.textContent!).digest('base64')}'`,
  )
  const [, allowed] = /script-src 'self' ([^;]*);/.exec(read('deploy/nginx/default.conf'))!
  expect(allowed!.split(' ')).toEqual(inline)
})
