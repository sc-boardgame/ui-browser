/** Every picture and font the drawing code can ask for is there. */
import { existsSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import type { FrameId } from './faces'
import { FONT_FILES } from './lettering'
import { PORTRAITS, SURFACES } from './pictures'

const ART = join(dirname(fileURLToPath(import.meta.url)), '../../public/assets/cardart')
const FRAMES: FrameId[] = ['RAYNOR', 'MENGSK', 'KERRIGAN', 'OVERMIND', 'TASSADAR', 'ALDARIS']

describe('the art for drawn cards', () => {
  it.each([
    ...FRAMES.flatMap((id) => ['combat', 'tech', 'lead', 'strips'].map((s) => `${id}-${s}.webp`)),
    ...['event1', 'event2', 'event3', 'res-min', 'res-gas', 'icons', 'portraits'].map(
      (name) => `${name}.webp`,
    ),
    ...SURFACES.map((id) => `surfaces/${id}.webp`),
    ...FONT_FILES.map(([, file]) => `fonts/${file}.woff2`),
  ])('%s', (file) => expect(existsSync(join(ART, file))).toBe(true))

  it('each font brings its license', () => {
    const licenses = readdirSync(join(ART, 'fonts')).filter((name) => name.endsWith('LICENSE.txt'))
    expect(licenses).toHaveLength(3)
  })

  it('has a portrait for each faction’s "any unit"', () => {
    for (const id of FRAMES) expect(PORTRAITS).toContain(id)
  })
})
