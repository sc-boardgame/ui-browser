/**
 * cardScanEdges — remove the scanner's white background around a card's rounded, black-bordered
 * edge. Used by `scripts/prep-derivatives.mjs`, so every surface that draws a card gets it.
 */

/** A border pixel this bright (darkest channel) is scanner background, not card. */
const BACKGROUND_MIN = 140
/** The blurred step from background to border is followed down to this brightness. */
const EDGE_MIN = 80
/** How far in from a corner the background can reach, as a fraction of the card's width. */
const CORNER_REACH = 0.14
/** How far in from a straight edge it can reach (a scan is up to 1% crooked). */
const SIDE_REACH = 0.02
/** Where the printed border is sampled for its own shade of black, from the left and right edges. */
const BORDER_SAMPLE = 0.03

/** The median colour of a card's left and right border, away from the corners. */
function borderColour(data: Uint8Array, width: number, height: number, channels: number): number[] {
  const inset = Math.round(width * BORDER_SAMPLE)
  return [0, 1, 2].map((c) => {
    const values: number[] = []
    for (let y = height >> 2; y < (height * 3) >> 2; y++) {
      values.push(data[(y * width + inset) * channels + c])
      values.push(data[(y * width + width - 1 - inset) * channels + c])
    }
    return values.sort((a, b) => a - b)[values.length >> 1]
  })
}

/**
 * Paint the background around a card scan in its border's own colour, in place. Only pixels connected
 * to the image's edge change, and only close to it, so the card's face cannot be touched.
 *
 * Returns how many pixels were painted.
 */
export function paintScanBackground(
  data: Uint8Array,
  width: number,
  height: number,
  channels: number,
): number {
  const corner = Math.round(width * CORNER_REACH)
  const side = Math.round(width * SIDE_REACH)
  const darkest = (i: number) =>
    Math.min(data[i * channels], data[i * channels + 1], data[i * channels + 2])
  const opaque = (i: number) => channels < 4 || data[i * channels + 3] > 0
  const inReach = (x: number, y: number) => {
    const dx = Math.min(x, width - 1 - x)
    const dy = Math.min(y, height - 1 - y)
    return dx < side || dy < side || (dx < corner && dy < corner)
  }

  const seen = new Uint8Array(width * height)
  const queue: number[] = []
  const visit = (x: number, y: number, min: number) => {
    const i = y * width + x
    if (seen[i] || !opaque(i) || darkest(i) < min) return
    seen[i] = 1
    queue.push(i)
  }

  for (let x = 0; x < width; x++) {
    visit(x, 0, BACKGROUND_MIN)
    visit(x, height - 1, BACKGROUND_MIN)
  }
  for (let y = 0; y < height; y++) {
    visit(0, y, BACKGROUND_MIN)
    visit(width - 1, y, BACKGROUND_MIN)
  }

  for (let next = 0; next < queue.length; next++) {
    const i = queue[next]
    const x = i % width
    const y = (i - x) / width
    for (const [nx, ny] of [
      [x - 1, y],
      [x + 1, y],
      [x, y - 1],
      [x, y + 1],
    ]) {
      if (nx < 0 || ny < 0 || nx >= width || ny >= height || !inReach(nx, ny)) continue
      visit(nx, ny, EDGE_MIN)
    }
  }

  if (queue.length === 0) return 0
  const border = borderColour(data, width, height, channels)
  for (const i of queue) {
    for (let c = 0; c < 3; c++) data[i * channels + c] = border[c]
  }
  return queue.length
}
