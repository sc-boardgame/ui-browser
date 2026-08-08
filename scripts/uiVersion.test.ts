/**
 * Fallback-chain tests for `uiVersion.ts` — the only real branching logic in the UI-version
 * feature (see that file's header for the three-tier chain and why the git lookup is injected
 * rather than called directly). `resolveUiVersion` is pure and takes its `gitDescribe` dependency
 * as a plain function, so every branch below is exercised deterministically with no real process
 * spawn and no dependency on this checkout's own tag/dirty state.
 */
import { describe, expect, it } from 'vitest'
import { gitDescribeVersion, resolveUiVersion } from './uiVersion.ts'

describe('resolveUiVersion', () => {
  it('prefers the UI_VERSION env var when present, even with git and package fallbacks available', () => {
    const version = resolveUiVersion({
      env: { UI_VERSION: 'v0.6.1' },
      gitDescribe: () => 'v0.6.1-11-g0e9a904',
      packageVersion: '0.0.0',
    })
    expect(version).toBe('v0.6.1')
  })

  it('trims the env var and rejects a whitespace-only value as absent', () => {
    const padded = resolveUiVersion({
      env: { UI_VERSION: '  v0.6.1  ' },
      gitDescribe: () => undefined,
      packageVersion: '0.0.0',
    })
    expect(padded).toBe('v0.6.1')

    const blank = resolveUiVersion({
      env: { UI_VERSION: '   ' },
      gitDescribe: () => 'v0.6.1-11-g0e9a904',
      packageVersion: '0.0.0',
    })
    expect(blank).toBe('v0.6.1-11-g0e9a904')
  })

  it('falls back to git describe when the env var is absent', () => {
    const version = resolveUiVersion({
      env: {},
      gitDescribe: () => 'v0.6.1-11-g0e9a904',
      packageVersion: '0.0.0',
    })
    expect(version).toBe('v0.6.1-11-g0e9a904')
  })

  it('falls back to the package version when neither the env var nor git are available, without throwing', () => {
    expect(() =>
      resolveUiVersion({
        env: {},
        gitDescribe: () => undefined,
        packageVersion: '0.0.0',
      }),
    ).not.toThrow()

    const version = resolveUiVersion({
      env: {},
      gitDescribe: () => undefined,
      packageVersion: '0.0.0',
    })
    expect(version).toBe('0.0.0')
  })

  it('falls back to a hard-coded "dev" when NONE of env, git, or package version are available, without throwing', () => {
    expect(() =>
      resolveUiVersion({
        env: {},
        gitDescribe: () => undefined,
        packageVersion: undefined,
      }),
    ).not.toThrow()

    const version = resolveUiVersion({
      env: {},
      gitDescribe: () => undefined,
      packageVersion: undefined,
    })
    expect(version).toBe('dev')
  })
})

describe('gitDescribeVersion', () => {
  it('returns the trimmed exec output when git succeeds', () => {
    const result = gitDescribeVersion(() => 'v0.6.1-11-g0e9a904\n')
    expect(result).toBe('v0.6.1-11-g0e9a904')
  })

  it('returns undefined, and never throws, when the injected exec throws (no git binary / no .git — the Docker build-context case)', () => {
    const throwingExec = (): string => {
      throw new Error('git: command not found')
    }
    expect(() => gitDescribeVersion(throwingExec)).not.toThrow()
    expect(gitDescribeVersion(throwingExec)).toBeUndefined()
  })

  it('returns undefined for blank exec output instead of an empty string', () => {
    expect(gitDescribeVersion(() => '   \n')).toBeUndefined()
  })
})
