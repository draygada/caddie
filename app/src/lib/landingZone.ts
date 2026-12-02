/**
 * The landing zone (part 26): the cells the current club and aim can reach, each with how
 * good it is to finish there and how likely. Built from the finishes the aim already draws.
 * Pure TypeScript.
 */
import { rampColour, type RGB, STOPS } from './heatmap'
import type { HoleBundle, Meta } from './types'

/** The ramp spans the typical finish of the shot to this many strokes worse: what a penalty costs. */
export const ZONE_SPAN_STROKES = 1
/**
 * Reached where most shots finish. Above the 0.55 of docs/design.md section 5: the zone is a
 * small patch and has to read in sunlight.
 */
export const ZONE_MAX_OPACITY = 0.7

const LIE_WATER = 6
const LIE_OB = 7

export interface ZoneCell {
  r: number
  c: number
  /** 0 is as good as the typical finish or better, 1 is `ZONE_SPAN_STROKES` or more worse. */
  t: number
  opacity: number
  /** Water or out of bounds: part of the zone, but left clear in the picture. */
  penalty: boolean
}

/**
 * Red is where to land (the owner's choice, like a weather heat map): a good spot takes the
 * last stop, red, and a stroke worse takes the yellow one, through orange.
 */
const BEST_STOP = STOPS.length - 1
const WORST_STOP = 3

export function zoneColour(z: Pick<ZoneCell, 't'>): RGB {
  return rampColour((BEST_STOP - z.t * (BEST_STOP - WORST_STOP)) / (STOPS.length - 1))
}

/** The legend bar: a good spot on the left, a stroke worse on the right. */
export function zoneGradientCss(): string {
  const stops = STOPS.slice(WORST_STOP, BEST_STOP + 1).reverse()
  return `linear-gradient(90deg, ${stops.map((s, k) => `rgb(${s[0]} ${s[1]} ${s[2]}) ${(100 * k) / (stops.length - 1)}%`).join(', ')})`
}

export function landingZone(b: HoleBundle, finishes: { x: number; y: number }[]): ZoneCell[] {
  const { rows, cols, cell_m } = b.meta
  // near[i]: finishes in cell i and its eight neighbours.
  const near = new Map<number, number>()
  for (const f of finishes) {
    const r0 = Math.floor(f.y / cell_m)
    const c0 = Math.floor(f.x / cell_m)
    if (r0 < 0 || r0 >= rows || c0 < 0 || c0 >= cols) continue
    for (let r = Math.max(r0 - 1, 0); r <= Math.min(r0 + 1, rows - 1); r++) {
      for (let c = Math.max(c0 - 1, 0); c <= Math.min(c0 + 1, cols - 1); c++) {
        const i = r * cols + c
        near.set(i, (near.get(i) ?? 0) + 1)
      }
    }
  }
  if (near.size === 0) return []

  const penalty = (i: number) => b.lie[i] === LIE_WATER || b.lie[i] === LIE_OB || b.lie[i] === 0
  // A cell with no value that is not a penalty cell is one the ball cannot rest in (trees, part 17).
  for (const i of [...near.keys()]) if (!penalty(i) && Number.isNaN(b.value[i])) near.delete(i)
  if (near.size === 0) return []
  // The yardstick is the typical result of this shot: the median strokes to go over the
  // finishes. The single best cell would be one lucky spot and would dim everything else.
  const landed: number[] = []
  for (const f of finishes) {
    const r = Math.floor(f.y / cell_m)
    const c = Math.floor(f.x / cell_m)
    if (r < 0 || r >= rows || c < 0 || c >= cols) continue
    const v = b.value[r * cols + c]
    if (!penalty(r * cols + c) && !Number.isNaN(v)) landed.push(v)
  }
  landed.sort((p, q) => p - q)
  let best = landed.length > 0 ? landed[Math.floor((landed.length - 1) / 2)] : Infinity
  let most = 0
  for (const [i, n] of near) {
    // Every finish was a penalty: fall back to the best cell beside them.
    if (landed.length === 0 && !penalty(i)) best = Math.min(best, b.value[i])
    most = Math.max(most, n)
  }
  const cells: ZoneCell[] = []
  for (const [i, n] of near) {
    const t = penalty(i) ? 1 : Math.min(Math.max((b.value[i] - best) / ZONE_SPAN_STROKES, 0), 1)
    // Square root: the count falls off fast from the middle, and a linear scale leaves the zone too faint to read.
    cells.push({ r: Math.floor(i / cols), c: i % cols, t, opacity: ZONE_MAX_OPACITY * Math.sqrt(n / most), penalty: penalty(i) })
  }
  return cells.sort((p, q) => p.r - q.r || p.c - q.c)
}

/** Pixels per grid cell in the zone picture. */
export const ZONE_PX_PER_CELL = 4
/** Standard deviation of the Gaussian each cell is spread with, in cells. */
export const ZONE_BLUR_CELLS = 1
/** The spread is cut off here, and the picture has this much margin around the cells. */
const REACH_CELLS = 3

export interface ZoneRaster {
  width: number
  height: number
  /** RGBA, straight alpha, row 0 at the far (high y) edge. */
  data: Uint8ClampedArray
  /** The box the picture covers, in grid metres. */
  x0: number
  y0: number
  x1: number
  y1: number
}

/**
 * The zone as a smooth picture: each cell's colour and opacity spread with a Gaussian, so the
 * patch has no squares and fades out at its edge. Colours are mixed weighted by opacity.
 */
export function zoneRaster(meta: Meta, all: ZoneCell[]): ZoneRaster | null {
  // The glow stops at the trouble: the terrain outlines already mark water and out of bounds.
  const cells = all.filter((z) => !z.penalty)
  if (cells.length === 0) return null
  const k = ZONE_PX_PER_CELL
  const m = meta.cell_m
  let c0 = Infinity
  let c1 = -Infinity
  let r0 = Infinity
  let r1 = -Infinity
  for (const z of cells) {
    c0 = Math.min(c0, z.c)
    c1 = Math.max(c1, z.c)
    r0 = Math.min(r0, z.r)
    r1 = Math.max(r1, z.r)
  }
  c0 -= REACH_CELLS
  r0 -= REACH_CELLS
  c1 += REACH_CELLS
  r1 += REACH_CELLS
  const width = (c1 - c0 + 1) * k
  const height = (r1 - r0 + 1) * k
  const alpha = new Float32Array(width * height)
  const rgb = new Float32Array(width * height * 3)
  const reachPx = REACH_CELLS * k
  const twoVar = 2 * (ZONE_BLUR_CELLS * k) ** 2
  for (const z of cells) {
    const [red, green, blue] = zoneColour(z)
    // The cell centre in picture pixels; y runs down the picture, so rows are mirrored.
    const cx = (z.c - c0 + 0.5) * k
    const cy = (r1 - z.r + 0.5) * k
    for (let y = Math.max(0, Math.floor(cy - reachPx)); y <= Math.min(height - 1, Math.ceil(cy + reachPx)); y++) {
      for (let x = Math.max(0, Math.floor(cx - reachPx)); x <= Math.min(width - 1, Math.ceil(cx + reachPx)); x++) {
        const d2 = (x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2
        if (d2 > reachPx * reachPx) continue
        const w = Math.exp(-d2 / twoVar) * z.opacity
        const i = y * width + x
        alpha[i] += w
        rgb[i * 3] += w * red
        rgb[i * 3 + 1] += w * green
        rgb[i * 3 + 2] += w * blue
      }
    }
  }
  // Spreading lowers the peak, so scale it back: the strongest pixel is as opaque as the strongest cell.
  let peak = 0
  for (const a of alpha) peak = Math.max(peak, a)
  let strongest = 0
  for (const z of cells) strongest = Math.max(strongest, z.opacity)
  const full = strongest > 0 ? peak / strongest : 1
  const data = new Uint8ClampedArray(width * height * 4)
  for (let i = 0; i < width * height; i++) {
    if (alpha[i] === 0) continue
    data[i * 4] = Math.round(rgb[i * 3] / alpha[i])
    data[i * 4 + 1] = Math.round(rgb[i * 3 + 1] / alpha[i])
    data[i * 4 + 2] = Math.round(rgb[i * 3 + 2] / alpha[i])
    data[i * 4 + 3] = Math.round(255 * Math.min(1, alpha[i] / full))
  }
  return { width, height, data, x0: c0 * m, y0: r0 * m, x1: (c1 + 1) * m, y1: (r1 + 1) * m }
}
