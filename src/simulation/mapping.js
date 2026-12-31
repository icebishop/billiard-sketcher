// Coordinate_Mapper: Sketcher normalized coordinates <-> Kernel coordinates.
//
// Sketcher frame (u, v): meters, table center as origin, u right, v up.
//   u = (nx - 0.5) * 2.84, v = (0.5 - ny) * 1.42
// Kernel frame is a +90 degree rotation of it: kx = -v, ky = u.
import { CLOTH_MM } from './constants.js'

const W_M = CLOTH_MM.w / 1000
const H_M = CLOTH_MM.h / 1000

/** Normalized {x, y} (0..1, y down) -> kernel {x, y} in meters. */
export function toKernel({ x, y }) {
  return { x: (y - 0.5) * H_M, y: (x - 0.5) * W_M }
}

/** Kernel {x, y} in meters -> normalized {x, y}. */
export function toNorm({ x, y }) {
  return { x: y / W_M + 0.5, y: x / H_M + 0.5 }
}

/** Screen angle (degrees, counter-clockwise from screen right) -> kernel phi (radians). */
export function screenAngleToPhi(deg) {
  return (deg * Math.PI) / 180 + Math.PI / 2
}

/** Kernel phi (radians) -> screen angle in degrees. */
export function phiToScreenAngle(phi) {
  return ((phi - Math.PI / 2) * 180) / Math.PI
}

/** Normalized {x, y} -> millimeters on the cloth (used for distances). */
export function normToMm({ x, y }) {
  return { x: x * CLOTH_MM.w, y: y * CLOTH_MM.h }
}
