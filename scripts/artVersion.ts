/**
 * Puts a version into every art URL of a build: `/assets/cards/x.jpg` becomes
 * `/assets/v-<hash>/cards/x.jpg`. Art keeps its file name when it is redrawn, so without this a
 * browser goes on showing the copy it cached before the update.
 *
 * Source code and dev server use the plain URLs. `deploy/nginx/default.conf` (and the preview
 * server below) drops the version again before looking for the file.
 */
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import type { Plugin } from 'vite'

/** The start of a string, template or CSS `url(` that names an art file. Import paths such as
 *  `'../../assets/…'` don't match. */
const ART_URL = /(['"`(])\/assets\//g
const VERSION_SEGMENT = /^((?:\/[^/?]+)*?\/assets\/)v-[0-9a-f]+\//

export function versionArtUrls(code: string, version: string): string {
  return code.replace(ART_URL, `$1/assets/v-${version}/`)
}

export function withoutArtVersion(url: string): string {
  return url.replace(VERSION_SEGMENT, '$1')
}

/** A hash over the names and contents of all files below `dir`. */
export function hashArt(dir: string): string {
  const hash = createHash('sha256')
  const files = readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))
    .sort()
  for (const file of files) {
    hash.update(file.slice(dir.length).replaceAll('\\', '/')).update('\0')
    hash.update(createHash('sha256').update(readFileSync(file)).digest())
  }
  return hash.digest('hex').slice(0, 12)
}

export function artVersionPlugin(): Plugin {
  let version = ''
  return {
    name: 'art-version',
    enforce: 'pre',
    apply: (_config, { command, isPreview }) => command === 'build' || isPreview === true,
    configResolved(config) {
      if (config.command === 'build') version = hashArt(resolve(config.publicDir, 'assets'))
    },
    transform(code, id) {
      if (!/\/src\/.*\.tsx?$/.test(id) || !code.includes('/assets/')) return null
      return { code: versionArtUrls(code, version), map: null }
    },
    configurePreviewServer(server) {
      server.middlewares.use((req, _res, next) => {
        if (req.url) req.url = withoutArtVersion(req.url)
        next()
      })
    },
  }
}
