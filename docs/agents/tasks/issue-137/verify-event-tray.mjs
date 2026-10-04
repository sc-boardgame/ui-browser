/**
 * verify-event-tray.mjs — issue #137: "on mobile event card selection has no scroll — if there are
 * more than 2 event cards, they cannot be read or selected anymore. Also the spacing between the
 * event cards is unnecessarily large."
 *
 * A sibling of `../start-of-battle-abilities/verify-overflow.mjs`, for the same reason that file
 * gives: jsdom has no layout engine, so no vitest test in this repo can see where a card actually
 * lands. This drives the SHIPPED `index.css` + `EventCardTray.css` in real Chromium with the DOM
 * `EventCardTray.tsx` emits (`<Card>` reduced to its sized box), at phone and desktop viewports.
 * `EventCardTray.trayScroll.test.ts` pins the CSS declarations this script proves out, so CI
 * catches a regression of the mechanism even though it cannot run this file.
 *
 * ## What it found (before the fix)
 *
 * `.event-card-tray__stack` was `position: fixed; left: 50%; transform: translate(-50%, -50%)`
 * with no width. A fixed box positioned at `left: 50%` shrink-wraps to the space to the RIGHT of
 * that edge — half the viewport — so on a 393px phone the 90vw row was capped at ~196px and could
 * only ever hold ONE 150px card. Three cards became a single 3-card column, 733px tall, in a ~480px
 * strip: the third card was below the fold, and on the phone in the report it was not reachable.
 * The same half-width cap wrapped desktop rows early (4 cards on 1280x720 broke onto two rows).
 *
 * ```
 * FAIL iPhone Safari 393x659    n=3 pending=n perRow=1/2 gap=20px scroll=733/483  perRow 1<2, runs under the bottom bar
 * FAIL iPhone Safari 393x659    n=3 pending=y perRow=1/2 gap=20px scroll=797/483  perRow 1<2, runs under the bottom bar, noteHit=map
 * FAIL desktop 1280x720         n=4 pending=n perRow=3/4 gap=20px scroll=482/482  perRow 3<4, runs under the bottom bar
 * 44 failing cases of 50
 * ```
 *
 * The stack was also centred on the whole viewport (`top: 50%`) while its height was capped to the
 * strip between the bars. The bottom bar is much taller than the top one, so a full-height stack
 * ran ~36px under the bottom bar on a phone — the `runs under the bottom bar` column.
 *
 * And the stack was `pointer-events: none`, so a touch that started anywhere in it other than
 * on a card (the pending-card note, the stack's own gap) went straight through to the map — the
 * `noteHit=map` column. After the fix (`width: max-content`, `pointer-events: auto`, the stack
 * centred in the strip below the toggle, a `clamp(8px, 1.5vw, 20px)` gap): 0 failing cases of 50.
 *
 * ## Running it
 *
 * Needs Playwright and a Chromium; neither is a repo dependency, so this is a by-hand check, run
 * from the repo root:
 *
 * ```
 * npm i --no-save playwright
 * CHROMIUM_PATH=/opt/pw-browsers/chromium-1194/chrome-linux/chrome node docs/agents/tasks/issue-137/verify-event-tray.mjs
 * ```
 *
 * `TRAY_CSS=<path>` points it at another copy of `EventCardTray.css` (e.g. the pre-fix one from
 * `git show`) to reproduce the "before" table. Exits non-zero on any FAIL.
 */
import { chromium } from 'playwright'
import { readFileSync } from 'node:fs'

const indexCss = readFileSync('src/index.css', 'utf8')
const trayCss = readFileSync(process.env.TRAY_CSS ?? 'src/hud/event/EventCardTray.css', 'utf8')

// `CARD_W_EVENT_TRAY` (cardSizes.ts) and `CARD_ASPECT` (cardGeometry.ts) — copied so this file runs
// with no build step, the same convention verify-overflow.mjs documents. Re-run after touching either.
const CARD_W = 150
const CARD_H = Math.round(CARD_W * (2089 / 1354))

function page(n, pending) {
  const cards = Array.from({ length: n }, (_, i) =>
    `<div class="event-card-tray__card"><div class="hud-card" style="width:${CARD_W}px;height:${CARD_H}px">card ${i}</div></div>`).join('')
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover"><style>${indexCss}\n${trayCss}
    html,body{margin:0;height:100%}
    #probe{position:fixed;top:var(--hud-safe-top);bottom:var(--hud-safe-bottom);left:0;width:1px}
  </style></head><body>
    <div id="app-root" style="position:fixed;inset:0;background:#203040">
      <div class="hud-overlay"><div class="event-card-tray">
        <button type="button" class="event-card-tray__toggle">Event cards ▴ hide</button>
        <div class="event-card-tray__stack">
          ${pending ? '<p class="event-card-tray__pending-note">A drawn event card must be resolved first — your other cards are unavailable until it is.</p>' : ''}
          <div class="event-card-tray__row" role="group">${cards}</div>
        </div>
      </div></div>
    </div>
    <div id="probe"></div>
  </body></html>`
}

async function swipe(cdp, x, y0, y1) {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: y0 }] })
  for (let i = 1; i <= 12; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y0 + ((y1 - y0) * i) / 12 }] })
    await new Promise((r) => setTimeout(r, 16))
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await new Promise((r) => setTimeout(r, 300))
}

const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {})
const results = []
for (const [name, vw, vh] of [
  ['iPhone Safari 393x659', 393, 659], // the report's device, browser chrome showing
  ['phone portrait 393x852', 393, 852],
  ['small phone 360x640', 360, 640],
  ['phone landscape 852x393', 852, 393],
  ['desktop 1280x720', 1280, 720],
]) {
  for (const n of [1, 2, 3, 4, 6]) {
    for (const pending of [false, true]) {
      const phone = vw < 900
      const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, isMobile: phone, hasTouch: true })
      const p = await ctx.newPage()
      await p.setContent(page(n, pending))
      const r = await p.evaluate(() => {
        const stack = document.querySelector('.event-card-tray__stack')
        const row = document.querySelector('.event-card-tray__row')
        const toggle = document.querySelector('.event-card-tray__toggle').getBoundingClientRect()
        const strip = document.getElementById('probe').getBoundingClientRect()
        const cards = [...document.querySelectorAll('.event-card-tray__card')]
        const sb = stack.getBoundingClientRect()
        const gap = parseFloat(getComputedStyle(row).columnGap) || 0
        const tops = cards.map((c) => c.getBoundingClientRect().top)
        const perRow = tops.filter((t) => Math.abs(t - tops[0]) < 1).length
        stack.scrollTop = 0
        const firstTop = cards[0].getBoundingClientRect().top - sb.top
        stack.scrollTop = 1e6
        const lastBottom = cards[cards.length - 1].getBoundingClientRect().bottom - sb.top
        const maxScroll = stack.scrollTop
        stack.scrollTop = 0
        const note = document.querySelector('.event-card-tray__pending-note')?.getBoundingClientRect()
        const noteHit = note ? document.elementFromPoint(note.left + note.width / 2, note.top + note.height / 2) : null
        const c0 = cards[0].getBoundingClientRect()
        return {
          gap, perRow, firstTop, lastBottom, maxScroll, stackH: sb.height,
          scrollH: stack.scrollHeight, clientH: stack.clientHeight,
          overlapsToggle: sb.top < toggle.bottom - 0.5,
          belowStrip: sb.bottom > strip.bottom + 0.5,
          noteInStack: note ? !!noteHit?.closest('.event-card-tray__stack') : null,
          swipeAt: [c0.left + c0.width / 2, Math.min(c0.top + c0.height / 2, sb.bottom - 20), sb.top + 10],
        }
      })
      const cdp = await ctx.newCDPSession(p)
      await swipe(cdp, r.swipeAt[0], r.swipeAt[1], r.swipeAt[2])
      const swiped = await p.evaluate(() => document.querySelector('.event-card-tray__stack').scrollTop)
      const fits = Math.min(n, Math.floor((0.9 * vw + r.gap) / (150 + r.gap)))
      const fails = []
      if (r.perRow < fits) fails.push(`perRow ${r.perRow}<${fits}`)
      if (r.firstTop < -0.5 || r.lastBottom > r.stackH + 0.5) fails.push('card unreachable')
      if (r.overlapsToggle) fails.push('overlaps toggle')
      if (r.belowStrip) fails.push('runs under the bottom bar')
      if (r.noteInStack === false) fails.push('noteHit=map')
      if (r.maxScroll > 0 && swiped === 0) fails.push('swipe did not scroll')
      results.push({ name, n, pending, ...r, fits, swiped, fails })
      await ctx.close()
    }
  }
}
await browser.close()
for (const r of results) {
  console.log(
    `${r.fails.length ? 'FAIL' : ' ok '} ${r.name.padEnd(24)} n=${r.n} pending=${r.pending ? 'y' : 'n'}` +
      ` perRow=${r.perRow}/${r.fits} gap=${r.gap}px scroll=${r.scrollH}/${r.clientH} swiped=${Math.round(r.swiped)}` +
      (r.fails.length ? `  ${r.fails.join(', ')}` : ''),
  )
}
const failures = results.filter((r) => r.fails.length)
console.log(`\n${failures.length} failing cases of ${results.length}`)
process.exit(failures.length ? 1 : 0)
