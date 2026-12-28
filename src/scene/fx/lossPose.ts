/** How a lost piece leaves the map: a figure falls onto its side, lies there and sinks. */

/** The parts of the effect, as shares of its time. */
const FALLEN_AT = 0.34
const SINKS_AT = 0.5

/** The upright piece's own measurements: from its middle to the edge it falls over, and its height. */
export interface PieceSize {
  half: number
  height: number
}

export interface LossPose {
  /** Sideways roll, about the middle of the piece's foot. */
  roll: number
  x: number
  y: number
}

/** `t` runs 0..1. Flat pieces (`falls` false) only sink. `gap` is the air under a standing piece. */
export function lossPose(t: number, size: PieceSize, falls: boolean, gap: number): LossPose {
  const fallen = falls ? Math.min(1, t / FALLEN_AT) ** 2 : 0
  const roll = (fallen * Math.PI) / 2
  const sinking = Math.max(0, (t - SINKS_AT) / (1 - SINKS_AT))
  const thickness = falls ? 2 * size.half : size.height
  return {
    roll,
    // Turns on the edge of its foot, so it never cuts into the ground while it falls.
    x: size.half * (Math.cos(roll) - 1),
    y: size.half * Math.sin(roll) - (thickness + gap) * sinking * sinking,
  }
}
