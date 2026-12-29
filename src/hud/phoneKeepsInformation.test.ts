import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/** Every selector a stylesheet hides, one per line. */
function hidden(file: string): string {
  const css = readFileSync(new URL(file, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
  return [...css.matchAll(/([^{}]+)\{[^{}]*display:\s*none/g)].map((m) => m[1]).join('\n')
}

describe('a phone shows the same facts as a desktop', () => {
  it('keeps force mining and tied-up workers on the player cards', () => {
    expect(
      hidden('./left/PlayerCard.css')
        .split(/,\s*\n|\n/)
        .filter((s) => s.includes('chip-sub') && !s.includes('chip--all-free')),
    ).toEqual([])
  })

  it('keeps the first player token on the player cards', () => {
    expect(hidden('./left/PlayerCard.css')).not.toContain('player-card__first')
  })

  it('keeps all the phases', () => {
    expect(hidden('./top/TopBar.css')).not.toContain('hud-topbar__phase:')
  })

  it('keeps the event log during a battle, down to its newest line', () => {
    const rules = hidden('../live/hud/LiveHud.css')
    expect(rules).not.toMatch(/\.hud-combat[^{]*\) \.live-event-notices/)
    expect(rules).toContain('body:has(.hud-combat) .live-event-notice:nth-child(n + 2)')
  })
})
