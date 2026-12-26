import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  CEREBRATE_TOKEN,
  INFESTED_COMMAND_CENTER,
  OVERMIND_TOKEN,
  WARP_GATE_TOKEN,
  installationArtJobs,
  installationMarkerArt,
} from './installationMarkerAssets.ts'

const PUBLIC = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', 'public')

describe('installationMarkerArt — installation type -> public token art [#100]', () => {
  it('maps the three single-printing tokens to their own file', () => {
    expect(installationMarkerArt(CEREBRATE_TOKEN)).toBe(
      '/assets/markers/installations/cerebrate.jpg',
    )
    expect(installationMarkerArt(OVERMIND_TOKEN)).toBe('/assets/markers/installations/overmind.jpg')
    expect(installationMarkerArt(WARP_GATE_TOKEN)).toBe(
      '/assets/markers/installations/warpgate.jpg',
    )
  })

  it("picks the Infested Command Center's printing by the owner's leader", () => {
    expect(installationMarkerArt(INFESTED_COMMAND_CENTER, 'queenofblades')).toBe(
      '/assets/markers/installations/infestedcommandcenter-queenofblades.jpg',
    )
    expect(installationMarkerArt(INFESTED_COMMAND_CENTER, 'theovermind')).toBe(
      '/assets/markers/installations/infestedcommandcenter-theovermind.jpg',
    )
    // Unknown owner — still the Zerg component, never null.
    expect(installationMarkerArt(INFESTED_COMMAND_CENTER)).toBe(
      '/assets/markers/installations/infestedcommandcenter-theovermind.jpg',
    )
  })

  it('answers null for a type it does not know, so the caller draws a placeholder, not a guess', () => {
    expect(installationMarkerArt('some_future_token')).toBeNull()
  })
})

describe('installationArtJobs — the prep-assets copy list', () => {
  it('lists every url the resolver can return, once', () => {
    const urls = installationArtJobs().map((j) => j.url)
    expect(new Set(urls).size).toBe(urls.length)
    for (const type of [CEREBRATE_TOKEN, OVERMIND_TOKEN, WARP_GATE_TOKEN]) {
      expect(urls).toContain(installationMarkerArt(type))
    }
    expect(urls).toContain(installationMarkerArt(INFESTED_COMMAND_CENTER, 'queenofblades'))
    expect(urls).toContain(installationMarkerArt(INFESTED_COMMAND_CENTER, 'theovermind'))
  })

  it('every listed file is committed under public/ as a real JPEG, not an LFS pointer', () => {
    for (const { url } of installationArtJobs()) {
      const file = resolve(PUBLIC, url.replace(/^\//, ''))
      expect(existsSync(file), url).toBe(true)
      const head = readFileSync(file).subarray(0, 3)
      expect([...head], url).toEqual([0xff, 0xd8, 0xff])
    }
  })
})
