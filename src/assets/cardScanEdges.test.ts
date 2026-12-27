import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import { describe, expect, it } from 'vitest'
import { paintScanBackground } from './cardScanEdges'

const CARDS = resolve(dirname(fileURLToPath(import.meta.url)), '../../public/assets')

/** One white-cornered scan per family, plus the most crooked ones. */
const SCANS = [
  'cards/combat/jimraynor/1.jpg',
  'cards/combat/tassadar/1-base.jpg',
  'cards/event/101.jpg',
  'cards/event/back.jpg',
  'cards/leadership/queenofblades/back-1.jpg',
  'cards/technology/queenofblades/lurker-aspect-1.jpg',
  'cards/technology/theovermind/metabolic-boost-1.jpg',
  'resources/cards/torus-1-depleted.jpg',
]

async function pixels(relPath: string) {
  const { data, info } = await sharp(resolve(CARDS, relPath))
    .raw()
    .toBuffer({ resolveWithObject: true })
  return { data, width: info.width, height: info.height, channels: info.channels }
}

type Scan = Awaited<ReturnType<typeof pixels>>

const darkest = ({ data, width, channels }: Scan, x: number, y: number) =>
  Math.min(...data.subarray((y * width + x) * channels, (y * width + x) * channels + 3))

/** White pixels on the outermost ring of the image. */
function whiteEdgePixels(scan: Scan): number {
  const { width, height } = scan
  let count = 0
  for (let x = 0; x < width; x++) {
    for (const y of [0, height - 1]) if (darkest(scan, x, y) > 140) count++
  }
  for (let y = 0; y < height; y++) {
    for (const x of [0, width - 1]) if (darkest(scan, x, y) > 140) count++
  }
  return count
}

describe('paintScanBackground', () => {
  it.each(SCANS)('removes the white around %s and leaves its face alone', async (file) => {
    const scan = await pixels(file)
    const before = Buffer.from(scan.data)
    expect(whiteEdgePixels(scan)).toBeGreaterThan(100)

    paintScanBackground(scan.data, scan.width, scan.height, scan.channels)

    expect(whiteEdgePixels(scan)).toBe(0)
    // The printed picture starts about 7% in from the edge.
    const inset = Math.round(scan.width * 0.06)
    const row = (scan.width - 2 * inset) * scan.channels
    for (let y = inset; y < scan.height - inset; y++) {
      const from = (y * scan.width + inset) * scan.channels
      if (before.compare(scan.data, from, from + row, from, from + row) !== 0) {
        throw new Error(`row ${y} of the card face changed`)
      }
    }
  })

  it('does not touch a scan that has no white background', async () => {
    const scan = await pixels('cards/combat/arcturusmengsk/1.jpg')
    const before = Buffer.from(scan.data)
    expect(paintScanBackground(scan.data, scan.width, scan.height, scan.channels)).toBe(0)
    expect(before.equals(scan.data)).toBe(true)
  })

  it('does not treat transparent pixels as background', () => {
    const data = new Uint8Array(20 * 30 * 4).fill(255)
    for (let i = 3; i < data.length; i += 4) data[i] = 0
    expect(paintScanBackground(data, 20, 30, 4)).toBe(0)
  })
})
