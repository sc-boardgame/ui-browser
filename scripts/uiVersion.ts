/**
 * UI-version resolution — the maintainer's CI/deployment request: "the version number of the ui
 * (git tag) is somewhere displayed in the ui". Consumed by `vite.config.ts` at config-eval time
 * (imported with an explicit `.ts` extension: `tsconfig.node.json`'s `module: "nodenext"`
 * resolves relative specifiers the same way Node's own ESM loader does, which requires it).
 * 1. `UI_VERSION` env var — what CI/the Docker build supplies (see `Dockerfile`'s `UI_VERSION`
 *   build ARG and `.gitea/workflows/build-deploy.yml`'s `--build-arg UI_VERSION=...`).
 * 2. `git describe --tags --always --dirty` — local dev, run from a real checkout.
 * 3. `package.json`'s `version` field — the last-resort, still-honest fallback.
 *
 * Tier 2 is deliberately NOT the first thing tried at module scope (a bare `git describe` call
 * evaluated while loading `vite.config.ts`).
 */

import { execSync } from 'node:child_process'

const ENV_VAR = 'UI_VERSION'

export interface ResolveUiVersionInput {
  /** Environment lookup — pass `process.env` at the real call site. */
  env: Record<string, string | undefined>
  /** Returns a `git describe` string, or `undefined` when git/`.git` aren't available. Must never
   *  throw — `gitDescribeVersion` below is the real implementation and already guarantees this. */
  gitDescribe: () => string | undefined
  /** Last-resort fallback, e.g. `package.json`'s `version` field. */
  packageVersion: string | undefined
}

/**
 * Pure priority chain: env var, then git, then package.json version, then a hard-coded `'dev'`
 * so this can NEVER throw or return an empty string — a broken/missing version string must never
 * break the build (the maintainer's own requirement).
 */
export function resolveUiVersion({
  env,
  gitDescribe,
  packageVersion,
}: ResolveUiVersionInput): string {
  const fromEnv = env[ENV_VAR]?.trim()
  if (fromEnv) return fromEnv

  const fromGit = gitDescribe()?.trim()
  if (fromGit) return fromGit

  const fromPackage = packageVersion?.trim()
  if (fromPackage) return fromPackage

  return 'dev'
}

/**
 * Real `git describe` lookup, isolated behind a try/catch and an injectable `exec` (defaulting
 * to a real `child_process.execSync` call) so:
 * - `resolveUiVersion` above never has to know HOW the value was obtained, only that it might be
 *   `undefined`;
 * - tests can exercise both the "git available" and "git unavailable" branches without spawning
 *   a real process or depending on this checkout's own tag state.
 */
export function gitDescribeVersion(
  exec: (cmd: string) => string = (cmd) =>
    execSync(cmd, { stdio: ['ignore', 'pipe', 'ignore'] }).toString(),
): string | undefined {
  try {
    const out = exec('git describe --tags --always --dirty').trim()
    return out || undefined
  } catch {
    return undefined
  }
}
