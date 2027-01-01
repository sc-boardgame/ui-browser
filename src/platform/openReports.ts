/**
 * The manager notifies players whose turn it is, but not on a phone that has the site open. Its own
 * pages tell it so, and this does it for the game, which shares their origin and service worker.
 */
import { TOUCH_PRIMARY_MEDIA_QUERY } from './mobilePwa'
import { managerUrl } from './runtimeConfig'
import { withoutTrailingSlashes } from './url'

/** Far less than the minutes the manager waits after the last report. */
export const REPORT_MS = 30_000

async function report(): Promise<void> {
  const registration = await navigator.serviceWorker?.getRegistration()
  const subscription = await registration?.pushManager?.getSubscription()
  if (!subscription) return
  await fetch(`${withoutTrailingSlashes(managerUrl())}/api/notifications/device/open`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ endpoint: subscription.endpoint }),
    keepalive: true,
  })
}

export function installOpenReports(): void {
  if (!window.matchMedia(TOUCH_PRIMARY_MEDIA_QUERY).matches) return
  // Nothing depends on a single one.
  const say = () => void report().catch(() => undefined)
  say()
  window.setInterval(() => {
    if (document.visibilityState === 'visible') say()
  }, REPORT_MS)
  // Also when it is put away: the last moment counts.
  document.addEventListener('visibilitychange', say)
}
