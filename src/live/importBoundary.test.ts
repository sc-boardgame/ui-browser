// Guard: `src/live/**` (hookup Phase 3, Streams A/B) must consume ui-console ONLY through the
// `sc-console/core` package boundary — mirrors `src/console/importBoundary.test.ts`'s scanning
// approach, with two extra rules specific to `live`'s place in the dependency graph:
//
//  1. `live/**` may reach into `src/console/**` ONLY via `consoleStore` or `connectionConfig` —
//     never `sessionWiring`/`sessionActions`/`ConsoleProvider`/etc. The import boundary between
//     the two subsystems is `live -> console`, never the reverse (doc 02 §2.4's "keeps console/**
//     free of any live/** import" — enforced from the OTHER side by
//     `src/console/importBoundary.test.ts`, which has no live/** allowance at all).
//  2. `live/**` must never import `src/scene/**` or `src/hud/**` (that's Stream C/D's job, one
//     layer up — a live/** file reaching into either would be a layering violation/circularity
//     risk). This file ALSO carries the phase-wide rule that `src/scene/**`/`src/hud/**` must
//     never import `sc-console/core` directly (only through the projected gameStore shape).
//
// Non-test sources are scanned; test files (which legitimately reach across boundaries for
// cross-checks, e.g. liveMode.test.ts importing sessionWiring.liveMapWantsView) are excluded.

import { describe, expect, it } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { basename, dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const LIVE_ROOT = dirname(fileURLToPath(import.meta.url))
const SRC_ROOT = resolve(LIVE_ROOT, '..') // .../ui-browser/src

const NODE_BUILTINS = new Set([
  'assert', 'buffer', 'child_process', 'cluster', 'crypto', 'dgram', 'dns', 'events',
  'fs', 'http', 'http2', 'https', 'net', 'os', 'path', 'process', 'readline', 'repl',
  'stream', 'string_decoder', 'timers', 'tls', 'tty', 'url', 'util', 'v8', 'vm',
  'worker_threads', 'zlib',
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

/** Which top-level `src/` area a relative import specifier resolves into, or 'external' for a
 *  bare (npm) specifier / 'sc-console/core' itself. */
type Area = 'live' | 'engine' | 'state' | 'console-ok' | 'console-bad' | 'scene' | 'hud' | 'other' | 'external' | 'core'

function classify(fileDir: string, spec: string): Area {
  if (spec === 'sc-console/core') return 'core'
  if (!spec.startsWith('.')) return 'external' // bare npm specifier (react, zustand, ...)
  const resolved = resolve(fileDir, spec)
  const rel = relative(SRC_ROOT, resolved)
  const top = rel.split(sep)[0]
  if (top === 'live') return 'live'
  if (top === 'engine') return 'engine'
  if (top === 'state') return 'state'
  if (top === 'scene') return 'scene'
  if (top === 'hud') return 'hud'
  if (top === 'console') {
    const base = basename(resolved)
    return base === 'consoleStore' || base === 'connectionConfig' ? 'console-ok' : 'console-bad'
  }
  return 'other'
}

describe('live import boundary', () => {
  const sources = collectSources(LIVE_ROOT)

  it('finds live sources to scan', () => {
    expect(sources.length).toBeGreaterThan(0)
  })

  it.each(sources.map((s) => [s.slice(LIVE_ROOT.length + 1)] as const))(
    '%s stays inside the sc-console/core + engine/state + console-store boundary',
    (rel) => {
      const full = join(LIVE_ROOT, rel)
      const text = readFileSync(full, 'utf8')
      for (const spec of importSpecifiers(text)) {
        expect(spec.startsWith('node:'), `${rel} imports ${spec}`).toBe(false)
        expect(NODE_BUILTINS.has(spec), `${rel} imports node builtin ${spec}`).toBe(false)
        expect(/ui-console\/src\//.test(spec), `${rel} reaches into ui-console source: ${spec}`).toBe(false)
        expect(/(^|\/)tui(\/|$)/.test(spec), `${rel} imports the Node-only tui: ${spec}`).toBe(false)
        expect(/\.test(\.[jt]sx?)?$/.test(spec), `${rel} imports a test module: ${spec}`).toBe(false)

        const area = classify(dirname(full), spec)
        expect(area, `${rel} imports scene/**: ${spec}`).not.toBe('scene')
        expect(area, `${rel} imports hud/**: ${spec}`).not.toBe('hud')
        expect(
          area,
          `${rel} imports a console/** module other than consoleStore/connectionConfig: ${spec}`,
        ).not.toBe('console-bad')
        expect(
          area,
          `${rel} imports outside the sc-console/core + engine/state/live + console-store boundary: ${spec}`,
        ).not.toBe('other')
      }
    },
  )
})

// ── [Iteration 12, M1] The targeting layer's three extra rows (doc
//    `.../iteration12/02-architecture.md` §6) ────────────────────────────────────────────────────
//
// The `live` block above is a boundary check: which AREAS a module may reach into. These three
// rows are a PURITY check on four specific modules — what a module may import at all — and they
// exist because the targeting layer's whole design rests on those purities. `02-architecture.md`
// §6 introduces them as "conventions this plan adds" with the explicit instruction to *"add them
// to that test rather than trusting review"* (hazard H3: run it, don't read it).
//
// ── CORRECTION to `02-architecture.md` §6's third row ─────────────────────────────────────────
// That row says `eventCardComposeStore.ts` may import `engine/types` and must NOT import
// `sc-console/core`. **That is not implementable and the code wins**: the store's whole purpose is
// to hold the `ResolutionModel` that `toResolution` is later called with (hazard H10), and its
// `picked` array holds `EventCardTarget`s whose fields are wire ids — all `sc-console/core` types.
// There is also no boundary reason for the ban: `src/live/hud/**` is inside `live/**`, where core
// imports are legal and where `EventCardOptionsRow.tsx` already makes them. The rule that actually
// matters — `src/hud/**` never imports `sc-console/core` — is the phase-wide one asserted below and
// is untouched. What IS worth pinning for this module, and what is pinned here, is that it imports
// **no React**: it is a store, not a hook.
describe('[iteration 12, M1] the targeting layer stays as pure as its design claims', () => {
  /** Modules that must import NOTHING but `sc-console/core` — no React, no store, no I/O, and no
   *  sibling `live/**` module either. Both are pure functions over wire values, which is what makes
   *  them testable without a store and reusable from both the button row and the map. */
  const CORE_ONLY = ['eventCardTargets.ts', 'eventCardBranchLabels.ts']

  /** Modules that must never import React. `eventCardTargeting.ts` is the SYNCHRONOUS read layer —
   *  a hook there would be unusable from a `<mesh>` pointer handler, which is its entire job — and
   *  `eventCardComposeStore.ts` is a zustand slice whose consumers are the hooks, not the reverse. */
  const REACT_FREE = ['eventCardTargeting.ts', 'hud/eventCardComposeStore.ts', ...CORE_ONLY]

  it.each(CORE_ONLY)('%s imports nothing but sc-console/core', (rel) => {
    const specs = importSpecifiers(readFileSync(join(LIVE_ROOT, rel), 'utf8'))
    expect(specs.length, `${rel} has no imports at all — did the file move?`).toBeGreaterThan(0)
    for (const spec of specs) {
      expect(spec, `${rel} imports ${spec}, but must import only sc-console/core`).toBe('sc-console/core')
    }
  })

  it.each(REACT_FREE)('%s never imports React', (rel) => {
    for (const spec of importSpecifiers(readFileSync(join(LIVE_ROOT, rel), 'utf8'))) {
      expect(/^react(\/|$)/.test(spec), `${rel} imports React: ${spec}`).toBe(false)
    }
  })

  it('eventCardTargeting.ts reads the stores directly and never reaches for a hook module', () => {
    // The read layer's contract is "synchronous, never cached" (hazard H7). `liveReact.ts` is
    // hooks-only, so an import of it here would mean somebody had turned a hot-path predicate into
    // something only a render can call.
    const specs = importSpecifiers(readFileSync(join(LIVE_ROOT, 'eventCardTargeting.ts'), 'utf8'))
    expect(specs.some((s) => /liveReact$/.test(s)), 'eventCardTargeting imports liveReact').toBe(false)
  })
})

// Phase 3 / M3 note: `src/scene/**` and `src/hud/**` now import `src/live/**` (the gesture layer
// `liveGestures`/`liveReact` + the `live/hud/*` overlays) — the `scene/hud → live` arrow is
// INTENTIONALLY allowed (it is how the map reaches the bridge without touching `sc-console/core`).
// The only forbidden edge for scene/hud remains a DIRECT `sc-console/core` import, asserted below;
// the reverse edge (`live → scene/hud`) is forbidden by the `live` boundary block above.
describe('phase-wide rule: scene/** and hud/** never import sc-console/core directly', () => {
  for (const area of ['scene', 'hud'] as const) {
    const root = join(SRC_ROOT, area)
    const sources = collectSources(root)

    it(`finds ${area} sources to scan`, () => {
      expect(sources.length).toBeGreaterThan(0)
    })

    it.each(sources.map((s) => [s.slice(root.length + 1)] as const))(`%s (${area}) never imports sc-console/core`, (rel) => {
      const text = readFileSync(join(root, rel), 'utf8')
      for (const spec of importSpecifiers(text)) {
        expect(spec === 'sc-console/core', `${area}/${rel} imports sc-console/core directly`).toBe(false)
      }
    })
  }
})
