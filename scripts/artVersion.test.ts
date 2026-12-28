import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { hashArt, versionArtUrls, withoutArtVersion } from './artVersion.ts'

const ROOT = resolve(import.meta.dirname, '..')

describe('versionArtUrls', () => {
  it('versions strings, templates and CSS urls', () => {
    expect(versionArtUrls("const a = '/assets/cards/x.jpg'", 'abc')).toBe(
      "const a = '/assets/v-abc/cards/x.jpg'",
    )
    expect(versionArtUrls('`/assets/markers/${slug}.png`', 'abc')).toBe(
      '`/assets/v-abc/markers/${slug}.png`',
    )
    expect(versionArtUrls('`url(/assets/orders/${kind}.jpg)`', 'abc')).toBe(
      '`url(/assets/v-abc/orders/${kind}.jpg)`',
    )
  })

  it('leaves import paths alone', () => {
    const code = "import { x } from '../../assets/assetBudgets'"
    expect(versionArtUrls(code, 'abc')).toBe(code)
  })

  it('reaches every art URL in the source', () => {
    const missed: string[] = []
    for (const entry of readdirSync(join(ROOT, 'src'), { recursive: true, encoding: 'utf8' })) {
      if (!/\.(tsx?|css)$/.test(entry) || /\.test\.tsx?$/.test(entry)) continue
      const code = readFileSync(join(ROOT, 'src', entry), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
      const versioned = entry.endsWith('.css') ? code : versionArtUrls(code, 'abc')
      for (const line of versioned.split('\n')) {
        if (/^\s*\/\//.test(line)) continue
        if (/(?<!\.)\/assets\/(?!v-abc\/)/.test(line.replace(/\/\/ .*$/, ''))) {
          missed.push(`${entry}: ${line.trim()}`)
        }
      }
    }
    expect(missed).toEqual([])
  })
})

describe('withoutArtVersion', () => {
  it('drops the version, with or without a base path', () => {
    expect(withoutArtVersion('/assets/v-0a1b/cards/x.jpg')).toBe('/assets/cards/x.jpg')
    expect(withoutArtVersion('/play/assets/v-0a1b/cards/x.jpg?a')).toBe(
      '/play/assets/cards/x.jpg?a',
    )
    expect(withoutArtVersion('/assets/index-B7xK2p9q.js')).toBe('/assets/index-B7xK2p9q.js')
  })

  it('is what nginx does, before its other asset rules', () => {
    const conf = readFileSync(join(ROOT, 'deploy/nginx/default.conf'), 'utf8')
    const versioned = conf.indexOf('location ~ "^/assets/v-[0-9a-f]+/"')
    expect(versioned).toBeGreaterThan(-1)
    expect(versioned).toBeLessThan(conf.indexOf('location ~* \\.(obj|mtl)$'))
  })
})

describe('hashArt', () => {
  let dir: string
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'art-'))
    mkdirSync(join(dir, 'cards'))
    writeFileSync(join(dir, 'cards/a.jpg'), 'one')
  })
  afterEach(() => rmSync(dir, { recursive: true }))

  it('changes with a file, and only then', () => {
    const before = hashArt(dir)
    expect(before).toMatch(/^[0-9a-f]{12}$/)
    expect(hashArt(dir)).toBe(before)
    writeFileSync(join(dir, 'cards/a.jpg'), 'two')
    expect(hashArt(dir)).not.toBe(before)
  })
})
