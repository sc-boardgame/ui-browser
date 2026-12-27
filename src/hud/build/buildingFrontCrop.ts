/**
 * Where each building's front face (building, stage badge and unlocked units) lies in its source
 * picture. The cost face printed on the same marker is never used for a tile.
 *
 * Measured by hand, not detected: the faces nearly touch, and the art is as dark as the
 * background, so guessing cut off stage badges and punched holes into the pictures.
 */
import type { LeaderSlug } from '../../state/factions.ts'

/** A trapezoid with level top and bottom edges, in source pixels. */
export interface FaceQuad {
  top: number
  bottom: number
  topLeft: number
  topRight: number
  bottomLeft: number
  bottomRight: number
}

/** The size (square) every marker scan was measured at. */
export const MARKER_SCAN_SIZE = 1024

const quad = (
  top: number,
  bottom: number,
  topLeft: number,
  topRight: number,
  bottomLeft: number,
  bottomRight: number,
): FaceQuad => ({ top, bottom, topLeft, topRight, bottomLeft, bottomRight })

/** Every leader's markers share this layout, except the ones below, which were cut by hand. */
const SHARED_LAYOUT = quad(97, 547.5, 289, 738, 65, 963)

const HAND_CUT: Partial<Record<LeaderSlug, Readonly<Record<string, FaceQuad>>>> = {
  arcturusmengsk: {
    'barracks2.jpg': quad(94, 551, 237, 789, 53, 970),
    'barracks3.jpg': quad(93, 549, 242, 788, 62, 968),
    'factory1.jpg': quad(91, 549, 288, 748, 45, 979),
    'factory2.jpg': quad(96, 549, 284, 741, 52, 973),
    // The two faces are swapped on this one, so its front is the lower face.
    'factory3.jpg': quad(556, 1010, 284, 750, 60, 975),
    'starport1.jpg': quad(96, 547, 230, 767, 52, 951),
    'starport2.jpg': quad(92, 550, 236, 787, 57, 971),
    'starport3.jpg': quad(94, 549, 244, 785, 62, 965),
  },
  tassadar: {
    'gate2.jpg': quad(93, 550, 240, 783, 58, 963),
    'gate3.jpg': quad(89, 549, 235, 784, 53, 971),
    'robo1.jpg': quad(90, 549, 280, 738, 32, 970),
    'robo2.jpg': quad(93, 549, 286, 740, 61, 968),
    'stargate1.jpg': quad(88, 548, 291, 750, 55, 989),
    'stargate2.jpg': quad(85, 549, 287, 739, 58, 973),
    'stargate3.jpg': quad(88, 547, 287, 733, 50, 972),
  },
}

/** The front face of one marker scan, in pixels of a `MARKER_SCAN_SIZE` scan. */
export function buildingFrontQuad(leader: LeaderSlug, fileName: string): FaceQuad {
  return HAND_CUT[leader]?.[fileName] ?? SHARED_LAYOUT
}

/**
 * Stage 1 of a race's first building has no marker: it is printed on the faction sheet. These are
 * pixels of each leader's `playarea-<leader>.jpg`.
 */
export const FIRST_BUILDING_QUAD: Readonly<Record<LeaderSlug, FaceQuad>> = {
  arcturusmengsk: quad(1280, 2232, 689, 1871, 324, 2249),
  jimraynor: quad(1304, 2252, 697, 1881, 328, 2270),
  tassadar: quad(1318, 2246, 1575, 2758, 1208, 3114),
  aldaris: quad(450, 594, 246, 429, 188, 484),
  queenofblades: quad(1308, 2256, 2138, 2888, 1740, 3275),
  theovermind: quad(439, 586, 332, 448, 270, 509),
}
