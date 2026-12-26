// Guard: the browser console panel (src/console/**) must consume ui-console ONLY through the
// `sc-console/core` package boundary — never by reaching into the sibling's Node-only frontend
// (`ui-console/src/tui`), never a `core/**/*.test.ts` (those pull in node:/picocolors/@inquirer),
// and never a `node:*` / node builtin (this code runs in the browser). Mirrors the spirit of
// ui-console/src/core/isomorphic.test.ts. Non-test console sources are scanned; test files
// (which legitimately use node:fs to scan) are excluded.

import { describe, expect, it } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const CONSOLE_ROOT = dirname(fileURLToPath(import.meta.url))

const NODE_BUILTINS = new Set([
  'assert',
  'buffer',
  'child_process',
  'cluster',
  'crypto',
  'dgram',
  'dns',
  'events',
  'fs',
  'http',
  'http2',
  'https',
  'net',
  'os',
  'path',
  'process',
  'readline',
  'repl',
  'stream',
  'string_decoder',
  'timers',
  'tls',
  'tty',
  'url',
  'util',
  'v8',
  'vm',
  'worker_threads',
  'zlib',
])

function collectSources(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) collectSources(full, out)
    else if ((full.endsWith('.ts') || full.endsWith('.tsx')) && !/\.test\.tsx?$/.test(full)) {
      out.push(full)
    }
  }
  return out
}

function importSpecifiers(text: string): string[] {
  return [
    ...[...text.matchAll(/from\s+['"]([^'"]+)['"]/g)].map((m) => m[1]!),
    ...[...text.matchAll(/import\s*\(\s*['"]([^'"]+)['"]\s*\)/g)].map((m) => m[1]!),
  ]
}

describe('console import boundary', () => {
  const sources = collectSources(CONSOLE_ROOT)

  it('finds console sources to scan', () => {
    expect(sources.length).toBeGreaterThan(0)
  })

  it.each(sources.map((s) => [s.slice(CONSOLE_ROOT.length + 1)] as const))(
    '%s stays inside the sc-console/core boundary',
    (rel) => {
      const text = readFileSync(join(CONSOLE_ROOT, rel), 'utf8')
      for (const spec of importSpecifiers(text)) {
        expect(spec.startsWith('node:'), `${rel} imports ${spec}`).toBe(false)
        expect(NODE_BUILTINS.has(spec), `${rel} imports node builtin ${spec}`).toBe(false)
        // Never reach into ui-console source, and never its Node-only terminal frontend.
        expect(
          /ui-console\/src\//.test(spec),
          `${rel} reaches into ui-console source: ${spec}`,
        ).toBe(false)
        expect(/(^|\/)tui(\/|$)/.test(spec), `${rel} imports the Node-only tui: ${spec}`).toBe(
          false,
        )
        // Never import a core test file (they pull in node:/picocolors/@inquirer).
        expect(/\.test(\.[jt]sx?)?$/.test(spec), `${rel} imports a test module: ${spec}`).toBe(
          false,
        )
      }
    },
  )
})
