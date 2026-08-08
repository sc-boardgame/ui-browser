/**
 * UI-version resolution — the maintainer's CI/deployment request: "the version number of the ui
 * (git tag) is somewhere displayed in the ui". Consumed by `vite.config.ts` at config-eval time
 * (imported with an explicit `.ts` extension: `tsconfig.node.json`'s `module: "nodenext"` resolves
 * relative specifiers the same way Node's own ESM loader does, which requires it).
 *
 * The fallback chain, in priority order:
 *   1. `UI_VERSION` env var — what CI/the Docker build supplies (see `Dockerfile`'s `UI_VERSION`
 *      build ARG and `.gitea/workflows/build-deploy.yml`'s `--build-arg UI_VERSION=...`).
 *   2. `git describe --tags --always --dirty` — local dev, run from a real checkout.
 *   3. `package.json`'s `version` field — the last-resort, still-honest fallback.
 *
 * Tier 2 is deliberately NOT the first thing tried at module scope (a bare `git describe` call
 * evaluated while loading `vite.config.ts`). A Docker build context routinely ships neither the
 * `git` binary nor the `.git` directory (this repo's own `Dockerfile` COPYs sources, not the
 * repository) — so a bare `git describe` there would either throw (no `git`) or silently produce
 * a useless value if `.git` were ever added without the binary. `resolveUiVersion` takes the git
 * lookup as an injected, pre-caught function specifically so this module never assumes either is
 * present, and callers (real or test) control what "git" means.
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
 * Pure priority chain: env var, then git, then package.json version, then a hard-coded `'dev'` so
 * this can NEVER throw or return an empty string — a broken/missing version string must never
 * break the build (the maintainer's own requirement).
 */
export function resolveUiVersion({ env, gitDescribe, packageVersion }: ResolveUiVersionInput): string {
  const fromEnv = env[ENV_VAR]?.trim()
  if (fromEnv) return fromEnv

  const fromGit = gitDescribe()?.trim()
  if (fromGit) return fromGit

  const fromPackage = packageVersion?.trim()
  if (fromPackage) return fromPackage

  return 'dev'
}

/**
 * Real `git describe` lookup, isolated behind a try/catch and an injectable `exec` (defaulting to
 * a real `child_process.execSync` call) so:
 *   - `resolveUiVersion` above never has to know HOW the value was obtained, only that it might be
 *     `undefined`;
 *   - tests can exercise both the "git available" and "git unavailable" branches without spawning
 *     a real process or depending on this checkout's own tag state.
 * `--always` makes git fall back to a bare short SHA when there is no tag reachable from HEAD;
 * `--dirty` flags a build made from an uncommitted working tree. Any failure (no `git` binary, not
 * a git repository, detached worktree with no commits — exactly the Docker-build-context case
 * called out in this file's header) is swallowed and reported as `undefined`, never thrown.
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
