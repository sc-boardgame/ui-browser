/**
 * Live end-to-end driver for the console event-feed defects reported from real play:
 *   B1 — "the console log does not longer get any events"
 *   B2 — "it is also not cleared when a new game is started"
 *
 * This is NOT a unit test, and it deliberately imports nothing from `src/`. It drives the real SPA
 * in a real (headless Chromium) browser against a real game server, and reads every assertion back
 * out of the RENDERED DOM — because the defect it covers passed all 2043 unit tests in the repo
 * while being completely broken in play.
 *
 * ## Why it restarts the server instead of calling `POST /admin/bootstrap`
 *
 * `server/docs/api-reference.md` documents a known limitation: after a bootstrap hot-replace,
 * `POST /api/commands` and the read endpoints follow the new game, but **`GET /api/view` and
 * `GET /api/events` keep observing the startup game until the process restarts** — and this run is
 * entirely about what arrives on `GET /api/events`. A process restart is also the honest
 * reproduction of what the reporting user does to start a new game locally. Each restart
 * provisions a fresh `gameId` with fresh seat tokens and an event journal that begins again at
 * **seq 1**, all on the same origin the browser is already pointed at — which is precisely the
 * condition both defects need.
 *
 * ## What it checks
 *   1. GAME 1: seed `localStorage` with the seat tokens exactly as the `/join` handoff would, load
 *      the SPA, play real commands over HTTP, and assert the panel's Log tab fills.
 *   2. Restart → GAME 2, same origin. Write the new tokens, RELOAD. Assert the feed is EMPTY on
 *      load (B2), then play game 2 and assert its events — seqs restarting at 1, far below game 1's
 *      high-water mark — reach the feed (B1).
 *   3. Switch seat inside game 2 and assert the feed is NOT wiped (the counter-case: the feed is
 *      documented to accumulate across every seat of one game).
 *
 * Usage — start the dev server first, pointed at the port this driver will use:
 *   VITE_SC_SERVER=http://localhost:7112 npx vite --port 5199 --strictPort
 * then, from the `ui-browser` checkout root:
 *   SC_PORT=7112 SC_APP=http://localhost:5199 SC_SERVER_DIR=../server \
 *     node docs/agents/tasks/iteration5/event-feed-live-driver.mjs <screenshot-dir>
 *
 * `playwright` is NOT a dependency of this repo (it is only needed for this kind of one-off live
 * run), so make it resolvable first — e.g. `npm i -D playwright && npx playwright install chromium`,
 * or symlink an existing install into `node_modules/`. `npx vite` deliberately bypasses `predev`,
 * which would rebuild the `ui-console` sibling.
 */
import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
import { mkdir } from 'node:fs/promises'

const PORT = process.env.SC_PORT ?? '7112'
const APP = process.env.SC_APP ?? 'http://localhost:5199'
const SERVER_DIR = process.env.SC_SERVER_DIR ?? '../server'
const SERVER = `http://localhost:${PORT}`
const SHOTS = process.argv[2] ?? '/tmp/event-feed-shots'

const log = (...a) => console.log(...a)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/** Start the game server and resolve once it has printed its game id and seat tokens. */
function startServer() {
  return new Promise((resolve, reject) => {
    const proc = spawn('./gradlew', ['run', '--args=' + PORT], {
      cwd: SERVER_DIR,
      detached: true, // own process group, so the whole gradle→JVM tree can be killed by -pid
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let buf = ''
    const timer = setTimeout(() => reject(new Error('server did not start in 180s')), 180_000)
    proc.stdout.on('data', (d) => {
      buf += d.toString()
      const gameId = /game id: (\S+)/.exec(buf)?.[1]
      const seats = [...buf.matchAll(/seat token for "([^"]+)": (\S+)/g)].map((m) => ({
        player: m[1],
        token: m[2],
      }))
      if (gameId && seats.length >= 2) {
        clearTimeout(timer)
        resolve({ proc, gameId, seats })
      }
    })
    proc.on('error', reject)
  })
}

async function stopServer(started) {
  try {
    process.kill(-started.proc.pid, 'SIGKILL') // the whole process group; never a stray pkill
  } catch {
    /* already gone */
  }
  // Wait for the port to actually go away before starting the next one.
  for (let i = 0; i < 60; i++) {
    try {
      await fetch(`${SERVER}/api/health`)
    } catch {
      return
    }
    await sleep(500)
  }
}

/** Play up to `n` real commands, always as whichever seat currently has something legal. */
async function playCommands(seats, n) {
  let played = 0
  for (let i = 0; i < n * 4 && played < n; i++) {
    let acted = false
    for (const { player, token } of seats) {
      const legal = await fetch(`${SERVER}/api/legal-commands`, {
        headers: { Authorization: `Bearer ${token}` },
      }).then((r) => r.json())
      const cmd = legal.commands?.[0]
      if (!cmd) continue
      const out = await fetch(`${SERVER}/api/commands`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(cmd),
      }).then((r) => r.json())
      if (out.events) {
        played++
        acted = true
        log(`    played ${cmd['@type']} as ${player} → seq ${out.events.map((e) => e.seq).join(',')}`)
        break
      }
    }
    if (!acted) break
    await sleep(250)
  }
  return played
}

/** The connection blob the `/join` handoff writes — the browser's whole starting state. */
function connectionBlob(seats) {
  return JSON.stringify({
    baseUrl: '', // same-origin: the vite dev proxy forwards /api to the server under test
    seats: seats.map(({ player, token }) => ({ player, token })),
    activeSeat: seats[0].player,
    hotseat: true,
    open: true,
    mapLive: false, // keep the 3D map out of the way; this run is about the console panel
  })
}

/** Read the Log tab exactly as a human sees it. */
const readFeed = (page) => page.$$eval('.console-events__line', (els) => els.map((e) => e.textContent.trim()))
const readTailStorage = (page) =>
  page.evaluate(() => {
    const raw = localStorage.getItem('sc-console:eventTail')
    if (!raw) return null
    const t = JSON.parse(raw)
    return { gameId: t.gameId, lastSeq: t.lastSeq, length: t.eventTail?.length }
  })

async function main() {
  await mkdir(SHOTS, { recursive: true })
  const browser = await chromium.launch()
  const page = await browser.newPage({ viewport: { width: 1500, height: 950 } })
  const failures = []
  const check = (ok, label, detail) => {
    log(`  ${ok ? 'PASS' : 'FAIL'} — ${label}${detail ? ` (${detail})` : ''}`)
    if (!ok) failures.push(label)
  }

  log('\n[1] start the server — GAME 1')
  let server = await startServer()
  log(`    gameId ${server.gameId}`)
  const game1Id = server.gameId

  await page.goto(APP)
  await page.evaluate(
    ([blob]) => {
      localStorage.clear()
      localStorage.setItem('sc-console:connection', blob)
    },
    [connectionBlob(server.seats)],
  )
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.waitForSelector('.console-panel', { timeout: 20000 })
  log(`    panel open; status line: ${await page.$eval('.console-panel__statusline', (e) => e.textContent)}`)

  log('\n[2] play GAME 1 and watch the Log tab')
  await playCommands(server.seats, 6)
  await sleep(2000)
  const feed1 = await readFeed(page)
  log(`    feed lines: ${feed1.length}`)
  feed1.slice(0, 8).forEach((l) => log(`      | ${l}`))
  check(feed1.length > 0, 'B1: the event feed receives events during play', `${feed1.length} lines`)
  log(`    persisted tail: ${JSON.stringify(await readTailStorage(page))}`)
  await page.screenshot({ path: `${SHOTS}/live-01-game1-feed-populated.png` })

  log('\n[3] restart the server — GAME 2, same origin — and reload with its tokens')
  await stopServer(server)
  server = await startServer()
  log(`    gameId ${server.gameId} (was ${game1Id})`)
  check(server.gameId !== game1Id, 'the restart really is a different game', server.gameId)
  await page.evaluate(
    ([blob]) => localStorage.setItem('sc-console:connection', blob),
    [connectionBlob(server.seats)],
  )
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.waitForSelector('.console-panel', { timeout: 20000 })
  await sleep(2500)

  const feedOnLoad = await readFeed(page)
  log(`    feed lines right after the new game loaded: ${feedOnLoad.length}`)
  feedOnLoad.slice(0, 4).forEach((l) => log(`      | ${l}`))
  check(feedOnLoad.length === 0, 'B2: a new game starts with a CLEARED feed', `${feedOnLoad.length} lines`)
  await page.screenshot({ path: `${SHOTS}/live-02-game2-feed-cleared.png` })

  log('\n[4] play GAME 2 — its seqs restart at 1, under game 1’s high-water mark')
  await playCommands(server.seats, 6)
  await sleep(2000)
  const feed2 = await readFeed(page)
  log(`    feed lines: ${feed2.length}`)
  feed2.slice(0, 8).forEach((l) => log(`      | ${l}`))
  // The deterministic form of "the feed RECEIVED something": it has to have GROWN past whatever it
  // was showing before game 2 was played. A bare `length > 0` would be satisfied by the previous
  // game's stale lines still sitting there — which is exactly the broken state.
  check(
    feed2.length > feedOnLoad.length,
    'B1: the SECOND game’s events reach the feed too',
    `${feedOnLoad.length} → ${feed2.length} lines`,
  )
  // Deliberately NOT a content comparison of feed1 vs feed2. Both games open in SETUP and produce
  // the SAME seq range (1..17) with near-identical narration — which is exactly why this defect was
  // invisible to the eye in play. Growth from a feed that was proven empty on load (the B2 check
  // above) is the only sound evidence that these lines came from game 2.
  void feed1
  const tail2 = await readTailStorage(page)
  log(`    persisted tail: ${JSON.stringify(tail2)}`)
  check(tail2?.gameId === server.gameId, 'the persisted tail is re-attributed to the new gameId', tail2?.gameId)
  await page.screenshot({ path: `${SHOTS}/live-03-game2-feed-populated.png` })

  log('\n[5] switch seat inside game 2 — the feed must NOT be wiped')
  const before = await readFeed(page)
  // Pick whichever held seat is NOT currently selected — hotseat may already have moved the active
  // seat, so hard-coding 'player2' is not reliable. Select by VALUE (the player id the option
  // carries), never by label: the label is decorated chrome.
  let switched = null
  for (const sel of await page.$$('select')) {
    const { current, target } = await sel.evaluate((el) => {
      const values = [...el.options].map((o) => o.value).filter((v) => v.startsWith('player'))
      return { current: el.value, target: values.find((v) => v !== el.value) ?? null }
    })
    if (!target) continue
    await sel.selectOption({ value: target }) // Playwright fires the events React actually listens to
    switched = `${current} → ${target}`
    break
  }
  log(`    switched active seat to: ${switched ?? '(no other seat available)'}`)
  await sleep(2500)
  const after = await readFeed(page)
  check(
    before.length > 0 && after.length >= before.length,
    'a seat switch inside one game does NOT wipe the feed',
    `${before.length} → ${after.length} lines`,
  )
  await page.screenshot({ path: `${SHOTS}/live-04-after-seat-switch.png` })

  await browser.close()
  await stopServer(server)
  log(`\n${failures.length === 0 ? 'ALL CHECKS PASSED' : `FAILURES: ${failures.join('; ')}`}`)
  process.exit(failures.length === 0 ? 0 : 1)
}

main().catch((e) => {
  console.error(e)
  process.exit(2)
})
