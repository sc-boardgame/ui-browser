/**
 * `runtimeConfig.ts` — the operator-set values the image reads at page load instead of baking
 * in.
 * 1. **It reads the operator's value.**
 * 2. **It refuses input it cannot vouch for.**
 *
 * None can be derived from the others at runtime (that is the point — each is what some other
 * layer falls back to), so the only thing keeping them together is this assertion.
 */
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { DEFAULT_MANAGER_URL, RUNTIME_CONFIG_GLOBAL, managerUrl } from './runtimeConfig'

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')

function setConfig(value: unknown): void {
  ;(globalThis as Record<string, unknown>)[RUNTIME_CONFIG_GLOBAL] = value
}

afterEach(() => {
  delete (globalThis as Record<string, unknown>)[RUNTIME_CONFIG_GLOBAL]
})

describe('managerUrl — the configured value', () => {
  it('returns the compiled-in default when nothing is configured at all', () => {
    expect(managerUrl()).toBe(DEFAULT_MANAGER_URL)
  })

  it('returns the operator value when one is set', () => {
    setConfig({ managerUrl: 'https://manager.example.test/path' })
    expect(managerUrl()).toBe('https://manager.example.test/path')
  })

  it('accepts plain http too — a cluster-internal manager need not be TLS', () => {
    setConfig({ managerUrl: 'http://manager.internal:8080' })
    expect(managerUrl()).toBe('http://manager.internal:8080')
  })

  it('trims surrounding whitespace — a YAML value is easy to indent by accident', () => {
    setConfig({ managerUrl: '  https://manager.example.test  ' })
    expect(managerUrl()).toBe('https://manager.example.test')
  })
})

describe('managerUrl — refuses what it cannot vouch for, and never throws', () => {
  it.each([
    ['a javascript: URL — the case that would be script execution', 'javascript:alert(1)'],
    ['a data: URL', 'data:text/html,<script>alert(1)</script>'],
    ['a vbscript: URL', 'vbscript:msgbox(1)'],
    ['a protocol-relative URL (not absolute — no scheme to check)', '//manager.example.test'],
    ['a bare host with no scheme', 'manager.example.test'],
    ['a root-relative path', '/manager'],
    ['the empty string', ''],
    ['whitespace only', '   '],
    ['not a URL at all', 'not a url'],
  ])('falls back to the default for %s', (_label, value) => {
    setConfig({ managerUrl: value })
    expect(managerUrl()).toBe(DEFAULT_MANAGER_URL)
  })

  it.each([
    ['the global is not an object', 'https://evil.example'],
    ['the global is null', null],
    ['the global is an array', []],
    ['managerUrl is missing', {}],
    ['managerUrl is a number', { managerUrl: 42 }],
    ['managerUrl is an object', { managerUrl: { toString: () => 'https://evil.example' } }],
    ['managerUrl is null', { managerUrl: null }],
  ])('falls back to the default when %s', (_label, value) => {
    setConfig(value)
    expect(managerUrl()).toBe(DEFAULT_MANAGER_URL)
  })

  it('the default it falls back to is itself a safe absolute https URL', () => {
    // Otherwise every guard above would be handing a bad value back through the front door.
    expect(new URL(DEFAULT_MANAGER_URL).protocol).toBe('https:')
  })
})

describe('the default URL agrees across all three layers that state it', () => {
  it('public/config.js ships the same URL this module falls back to', () => {
    // `public/config.js` is what the BROWSER reads; `DEFAULT_MANAGER_URL` is what this module uses
    // if that file is missing or malformed. They are peers, not source-and-copy — so they can only
    // be kept together by an assertion.
    const configJs = readFileSync(resolve(REPO_ROOT, 'public/config.js'), 'utf8')
    expect(configJs).toContain(DEFAULT_MANAGER_URL)
    // …and it assigns the global this module actually reads.
    expect(configJs).toContain(`window.${RUNTIME_CONFIG_GLOBAL}`)
  })

  it('index.html loads config.js as a CLASSIC script, before the module bundle', () => {
    // Load order is the whole contract: a classic script runs synchronously in document order, so
    // the global is set before the bundle is evaluated. `defer`/`type="module"` would move it after
    // — silently, with every value falling back to its default.
    const html = readFileSync(resolve(REPO_ROOT, 'index.html'), 'utf8')
    const configTag = html.match(/<script[^>]*src="\/config\.js"[^>]*>/)?.[0]
    expect(configTag, 'index.html does not load /config.js at all').toBeDefined()
    expect(configTag).not.toMatch(/\bdefer\b/)
    expect(configTag).not.toMatch(/type="module"/)
    expect(html.indexOf('/config.js')).toBeLessThan(html.indexOf('/src/main.tsx'))
  })

  it("the helm chart's default value is the same URL", () => {
    const values = readFileSync(resolve(REPO_ROOT, 'deploy/helm/ui-browser/values.yaml'), 'utf8')
    expect(values).toContain(DEFAULT_MANAGER_URL)
  })

  it('nginx serves /config.js uncached — a cached one outlives the deployment that set it', () => {
    // Same reason `index.html` has its own `no-store` location: this file names the deployment's
    // configuration, so a client holding a stale copy is pointed at the wrong manager indefinitely.
    const conf = readFileSync(resolve(REPO_ROOT, 'deploy/nginx/default.conf'), 'utf8')
    const block = conf.match(/location = \/config\.js \{[^}]*\}/)?.[0]
    expect(block, 'no `location = /config.js` block in the nginx conf').toBeDefined()
    expect(block).toMatch(/no-store/)
  })
})
