/** Types for the data contract in the root CLAUDE.md. Pure TypeScript, no React. */

/** Lie codes from the root data contract; 8 is trees (part 17). */
export type Lie = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8
export type Mode = 'mulligan' | 'drop' | 'replay'

export interface NIG {
  m: number
  kappa: number
  alpha: number
  beta: number
}
export interface IG {
  alpha: number
  beta: number
}
export interface ClubStats {
  n: number
  carry: NIG
  theta: IG
  roll: NIG
}
/** `stats` is carried through unused until part 15. */
export interface ClubParams {
  mu_c: number
  sigma_theta_deg: number
  sigma_d: number
  p: number
  mu_r: number
  sigma_r: number
  sampled: boolean
  stats: ClubStats | null
  /** Part 28: average direction offset in degrees, positive to the right. Absent reads as 0. */
  mu_theta_deg?: number
}
export type LieName = 'tee' | 'fairway' | 'rough' | 'bunker'
export interface LieMultipliers {
  carry: number
  sigma: number
  /** Roll multiplier for a ball that lands on this lie. */
  roll: number
  /** Part 32, shots played from this lie: roll multiplier (default `roll`). */
  roll_from?: number
  /** Part 32: mishit probability for every club, replacing the club's own `p`. */
  p?: number
  /** Part 32: cap on carry plus roll in meters; no cap when absent. */
  max_total_m?: number
}
export interface Player {
  handicap: number
  clubs: Record<string, ClubParams>
  club_order: string[]
  lie: Record<LieName, LieMultipliers>
  putting: { distance_m: number[]; expected_putts: number[] }
}

/** `meta.json`. `hole` is `'toy'` for the fixture bundle the solver's `all --holes toy` writes. */
export interface Meta {
  hole: number | 'toy'
  par: number
  penalty_mode: Mode
  rows: number
  cols: number
  cell_m: number
  origin: { lat: number; lon: number }
  rotation_deg: number
  tee_xy: [number, number]
  tees: Record<string, [number, number]>
  pin_xy: [number, number]
  clubs: string[]
  directions_deg: number[]
  polygons: Record<string, [number, number][][]>
}

/** Typed arrays of length `rows * cols`, index `r * cols + c`. */
export interface HoleBundle {
  meta: Meta
  lie: Uint8Array
  value: Float32Array
  club: Uint8Array
  dir: Uint8Array
}

export interface XY {
  x: number
  y: number
}
