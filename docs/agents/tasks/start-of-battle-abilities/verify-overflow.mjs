/**
 * verify-overflow.mjs — the start-of-battle ability card surface's reachability check.
 *
 * The sibling of `docs/agents/tasks/iteration1{3,4}/verify-geometry.mjs`, for a question those
 * cannot answer: those are pure arithmetic, and this one needs a LAYOUT ENGINE. jsdom has none —
 * `scrollHeight` is always 0 there — so no vitest test in this repo can catch a scroll container
 * whose content is unreachable. This script drives the SHIPPED stylesheet in real Chromium.
 *
 * ## What it found
 *
 * The surface's first cut centred the stack with `justify-content: center` plus a `margin: auto 0`
 * on the row. Centring OVERFLOWING content in a scroll container spills it out of both ends, and
 * only the bottom end is reachable — `scrollTop` cannot go negative. 18 of 32 cases lost content:
 *
 * ```
 * FAIL phone portrait 393x852   n=5 detail=n  scroll=595/557  firstTop@0=-38.7
 * FAIL phone portrait 393x852   n=3 detail=y  scroll=622/557  firstTop@0=-65.0
 * FAIL small phone 320x568      n=5 detail=y  scroll=645/331  firstTop@0=-314.3
 * FAIL desktop 1280x720         n=8 detail=n  scroll=529/422  firstTop@0=-107.2
 * ```
 *
 * `firstTop@0` is where the first tile sits when the stack is scrolled as far up as it will go. A
 * negative number means that tile is above the scroll origin and can never be brought into view.
 * The fix is `justify-content: safe center` with a `flex-start` fallback line before it (see
 * `CombatStartOfBattleAbilities.css`'s own block); after it, 0 of 32.
 *
 * ## Running it
 *
 * Needs Playwright and a Chromium; neither is a repo dependency, so this is a by-hand check, run
 * from the repo root, exactly like the two `verify-geometry.mjs` scripts:
 *
 * ```
 * npm i --no-save playwright
 * node docs/agents/tasks/start-of-battle-abilities/verify-overflow.mjs
 * ```
 *
 * Set `CHROMIUM_PATH` if Playwright's own download is not where it expects (this environment ships
 * one under `/opt/pw-browsers`, at `chromium-<build>` then `chrome-linux/chrome`).
 *
 * ⚠ It renders the real `CombatStartOfBattleAbilities.css` and the DOM the component actually
 * emits, but it does NOT mount React — the tile widths come from a copy of
 * `combatAbilityCardLayout.ts`'s clamp, the same "copies exist here only so this file runs with no
 * build step" convention `verify-geometry.mjs` documents. Re-run it after touching either file.
 */
import { chromium } from 'playwright'
import { readFileSync } from 'node:fs'

const css = readFileSync('src/hud/combat/CombatStartOfBattleAbilities.css', 'utf8')

// The exact clamp from combatAbilityCardLayout.ts.
const width = (vw, vh) => Math.min(Math.max(Math.min(0.34 * vw, 0.28 * vh), 96), 240)
const CARD_ASPECT = 2089 / 1354

function page(vw, vh, n, withDetail) {
  const w = width(vw, vh)
  const h = Math.round(w * CARD_ASPECT)
  const tiles = Array.from({ length: n }, (_, i) => `
    <div class="hud-combat-sob__tile" data-i="${i}">
      <div style="width:${w}px;height:${h}px;background:#345;color:#fff">card ${i}</div>
      ${withDetail ? `<div class="hud-combat-sob__detail">use Consume, destroying zerg_drone #${i}</div>` : ''}
    </div>`).join('')
  return `<!doctype html><html><head><style>
    html,body{margin:0;height:100%}
    /* The combat modal shell: .hud-combat carries combatBandVars()'s tokens; .hud-combat__chrome
       is the absolutely-positioned, click-through overlay the surface mounts into. */
    .hud-combat{position:fixed;inset:0;
      --combat-header-h:clamp(44px, 7vh, 64px);
      --combat-hands-h:15vh;}
    .hud-combat__chrome{position:absolute;inset:0;display:flex;flex-direction:column;pointer-events:none}
    ${css}
  </style></head><body>
    <div class="hud-combat"><div class="hud-combat__chrome">
      <div class="hud-combat-sob">
        <button class="hud-combat-sob__toggle">Start-of-battle abilities ▴ hide</button>
        <div class="hud-combat-sob__stack"><div class="hud-combat-sob__row">${tiles}</div></div>
      </div>
    </div></div>
  </body></html>`
}

const browser = await chromium.launch(
  process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {},
)
const results = []
for (const [name, vw, vh] of [
  ['phone portrait 393x852', 393, 852],
  ['phone landscape 852x393', 852, 393],
  ['small phone 320x568', 320, 568],
  ['desktop 1280x720', 1280, 720],
]) {
  for (const n of [1, 3, 5, 8]) {
    for (const withDetail of [false, true]) {
      const ctx = await browser.newContext({ viewport: { width: vw, height: vh } })
      const p = await ctx.newPage()
      await p.setContent(page(vw, vh, n, withDetail))
      const r = await p.evaluate(() => {
        const stack = document.querySelector('.hud-combat-sob__stack')
        const tiles = [...document.querySelectorAll('.hud-combat-sob__tile')]
        const sb = stack.getBoundingClientRect()
        // Scroll to the very top, then the very bottom, and record where each tile lands.
        stack.scrollTop = -9999
        const atTop = tiles.map((t) => t.getBoundingClientRect().top - sb.top)
        stack.scrollTop = 999999
        const maxScroll = stack.scrollTop
        const atBottom = tiles.map((t) => t.getBoundingClientRect().bottom - sb.top)
        return {
          scrollH: stack.scrollHeight, clientH: stack.clientHeight, maxScroll,
          overflows: stack.scrollHeight > stack.clientHeight + 1,
          // A tile is REACHABLE if, at some scroll position, it is fully inside the stack box.
          // Top-clipped-forever = its top is negative even at scrollTop 0 (the classic
          // justify-content:center + overflow trap).
          firstTopAtScrollTop0: atTop[0],
          lastBottomAtMaxScroll: atBottom[atBottom.length - 1],
          stackH: sb.height,
        }
      })
      const topUnreachable = r.firstTopAtScrollTop0 < -0.5
      const bottomUnreachable = r.lastBottomAtMaxScroll > r.stackH + 0.5
      results.push({ name, n, detail: withDetail, ...r, topUnreachable, bottomUnreachable })
      await ctx.close()
    }
  }
}
await browser.close()
for (const r of results) {
  const bad = r.topUnreachable || r.bottomUnreachable
  console.log(
    `${bad ? 'FAIL' : ' ok '} ${r.name.padEnd(24)} n=${r.n} detail=${r.detail ? 'y' : 'n'}` +
    ` scroll=${r.scrollH}/${r.clientH} maxScroll=${Math.round(r.maxScroll)}` +
    ` firstTop@0=${r.firstTopAtScrollTop0.toFixed(1)} lastBottom@max=${(r.lastBottomAtMaxScroll - r.stackH).toFixed(1)}`,
  )
}
const failures = results.filter((r) => r.topUnreachable || r.bottomUnreachable)
console.log(`\n${failures.length} unreachable cases of ${results.length}`)
