import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, it } from 'vitest'

it('lets the rules app, on another host, draw with the card art and nothing else', () => {
  const conf = readFileSync(resolve(__dirname, '../deploy/nginx/default.conf'), 'utf8')
  const allowed = conf
    .split(/^ {4}location /m)
    .filter((block) => block.includes('Access-Control-Allow-Origin'))
  expect(allowed).toHaveLength(1)
  expect(allowed[0]).toMatch(/^\^~ \/assets\/cardart\/ \{/)
})
