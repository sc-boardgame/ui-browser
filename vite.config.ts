// `defineConfig` from 'vitest/config' re-exports Vite's own defineConfig merged with
// the `test` option's types, so this one file configures both Vite and Vitest — no
// separate vitest.config.ts needed. Scene/HUD agents extending the test suite should
// keep using this file (or add project-local `*.test.ts` — no per-package config).
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  test: {
    // Pure-logic tests (constants, fixtures, stores) need no DOM — default 'node'
    // environment. If a future test needs the DOM (e.g. a component test), opt in
    // per-file with a `// @vitest-environment jsdom` docblock (requires `npm i -D
    // jsdom` first) rather than flipping the default for every test.
    environment: 'node',
    // scripts/**/*.test.ts added in iteration 2 for asset-pipeline tests (e.g.
    // assetDimensions.test.ts) that check files under public/assets/, not src/.
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx', 'scripts/**/*.test.ts'],
    globals: false, // import describe/it/expect explicitly from 'vitest' (matches the strict/verbatim TS setup)
  },
})
