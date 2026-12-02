import { describe, expect, it } from 'vitest'

import { rampColour, STOPS } from './heatmap'
import {
  landingZone,
  ZONE_BLUR_CELLS,
  ZONE_MAX_OPACITY,
  ZONE_PX_PER_CELL,
  ZONE_SPAN_STROKES,
  type ZoneCell,
  type ZoneRaster,
  zoneRaster,
} from './landingZone'
import { readToyBundle } from './toyFiles'

const b = readToyBundle()
const at = (cells: ZoneCell[], r: number, c: number) => cells.find((z) => z.r === r && z.c === c)

describe('rampColour', () => {
  it('runs from the first stop to the last and clamps', () => {
    expect(rampColour(0)).toEqual(STOPS[0])
    expect(rampColour(1)).toEqual(STOPS[STOPS.length - 1])
    expect(rampColour(-3)).toEqual(STOPS[0])
    expect(rampColour(9)).toEqual(STOPS[STOPS.length - 1])
    expect(rampColour(0.2)).toEqual(STOPS[1])
  })
})

describe('landingZone', () => {
  it('is the finish cell and its neighbours inside the grid, and nothing else', () => {
    const cells = landingZone(b, [{ x: 2.5, y: 2.5 }])
    expect(cells.map((z) => [z.r, z.c]).sort()).toEqual([[0, 0], [0, 1], [1, 0], [1, 1]])
    const mid = landingZone(b, [{ x: 22.5, y: 12.5 }])
    expect(mid).toHaveLength(9)
  })

  it('no finishes, or only finishes off the grid, give no cells', () => {
    expect(landingZone(b, [])).toEqual([])
    expect(landingZone(b, [{ x: -40, y: 900 }])).toEqual([])
  })

  it('colours by strokes to go against the typical finish: as good or better 0, a stroke or more worse 1', () => {
    expect(ZONE_SPAN_STROKES).toBe(1)
    // Row 4, column 8 of the toy hole is its best fairway cell near the out of bounds column.
    const cells = landingZone(b, [{ x: 42.5, y: 22.5 }])
    expect(at(cells, 4, 8)?.t).toBe(0)
    const worse = b.value[3 * 10 + 8] - b.value[4 * 10 + 8]
    expect(at(cells, 3, 8)?.t).toBeCloseTo(worse, 6)
    // On the green edge: green cells are far better than the fairway behind them.
    const green = landingZone(b, [{ x: 27.5, y: 42.5 }])
    expect(at(green, 8, 5)?.t).toBe(0)
    expect(at(green, 7, 5)?.t).toBe(1)
  })

  it('the typical finish is the median strokes to go over the finishes, so one lucky spot does not dim the rest', () => {
    // Values 2.50, 2.79 and 3.11: the median is the middle one.
    const cells = landingZone(b, [{ x: 42.5, y: 22.5 }, { x: 42.5, y: 17.5 }, { x: 37.5, y: 27.5 }])
    expect(at(cells, 4, 8)?.t).toBe(0)
    expect(at(cells, 3, 8)?.t).toBe(0)
    expect(at(cells, 5, 7)?.t).toBeCloseTo(b.value[5 * 10 + 7] - b.value[3 * 10 + 8], 6)
  })

  it('out of bounds and water cells are marked as penalty cells', () => {
    const ob = landingZone(b, [{ x: 42.5, y: 22.5 }])
    expect(at(ob, 4, 9)?.penalty).toBe(true)
    expect(at(ob, 4, 8)?.penalty).toBe(false)
    const water = landingZone(b, [{ x: 7.5, y: 32.5 }])
    expect(at(water, 7, 1)?.penalty).toBe(true)
  })

  it('leaves out a cell the ball cannot rest in (no value, not a penalty cell)', () => {
    const trees = { ...b, value: Float32Array.from(b.value) }
    trees.value[1 * 10 + 1] = NaN
    const cells = landingZone(trees, [{ x: 2.5, y: 2.5 }])
    expect(cells.map((z) => [z.r, z.c]).sort()).toEqual([[0, 0], [0, 1], [1, 0]])
  })

  it('is most opaque where most shots finish nearby, and fainter elsewhere', () => {
    const near = { x: 2.5, y: 2.5 }
    const cells = landingZone(b, [near, near, near, { x: 32.5, y: 2.5 }])
    expect(ZONE_MAX_OPACITY).toBe(0.7)
    expect(at(cells, 0, 0)?.opacity).toBeCloseTo(0.7, 9)
    expect(at(cells, 0, 6)?.opacity).toBeCloseTo(0.7 / Math.sqrt(3), 9)
    expect(Math.max(...cells.map((z) => z.opacity))).toBeCloseTo(0.7, 9)
  })
})

describe('zoneRaster', () => {
  const lone: ZoneCell = { r: 1, c: 2, t: 0, opacity: 0.4, penalty: false }
  const px = (z: ZoneRaster, x: number, y: number) => Array.from(z.data.slice((y * z.width + x) * 4, (y * z.width + x) * 4 + 4))

  it('no cells is no picture', () => {
    expect(zoneRaster(b.meta, [])).toBeNull()
  })

  it('covers the cells plus a three cell margin, at four pixels a cell', () => {
    expect(ZONE_PX_PER_CELL).toBe(4)
    expect(ZONE_BLUR_CELLS).toBe(1)
    const z = zoneRaster(b.meta, [lone])
    if (!z) throw new Error('no raster')
    expect([z.width, z.height]).toEqual([28, 28])
    expect([z.x0, z.y0, z.x1, z.y1]).toEqual([-5, -10, 30, 25])
    expect(z.data).toHaveLength(28 * 28 * 4)
  })

  it('a lone cell is its own colour, most opaque at its centre and clear at the edge of the picture', () => {
    const z = zoneRaster(b.meta, [lone])
    if (!z) throw new Error('no raster')
    const centre = px(z, 14, 14)
    // Red is where to land.
    expect(centre.slice(0, 3)).toEqual([179, 38, 30])
    // The strongest pixel is as opaque as the strongest cell, so smoothing does not wash the zone out.
    expect(Math.max(...Array.from(z.data).filter((_, i) => i % 4 === 3))).toBe(Math.round(255 * 0.4))
    expect(centre[3]).toBeGreaterThan(px(z, 18, 14)[3])
    expect(px(z, 18, 14)[3]).toBeGreaterThan(px(z, 23, 14)[3])
    expect(px(z, 0, 0)[3]).toBe(0)
    // Row 0 is the far edge: the cell (row 1) sits below the middle of nothing, mirrored in y.
    expect(px(z, 14, 13)[3]).toBe(centre[3])
  })

  it('leaves water and out of bounds cells clear', () => {
    expect(zoneRaster(b.meta, [{ r: 1, c: 2, t: 1, opacity: 0.4, penalty: true }])).toBeNull()
    const z = zoneRaster(b.meta, [lone, { r: 1, c: 9, t: 1, opacity: 0.4, penalty: true }])
    if (!z) throw new Error('no raster')
    // The picture is sized to the cells that are drawn.
    expect(z.width).toBe(28)
  })

  it('blends between a red cell and a yellow one beside it', () => {
    const z = zoneRaster(b.meta, [lone, { r: 1, c: 3, t: 1, opacity: 0.4, penalty: false }])
    if (!z) throw new Error('no raster')
    // Green channel: 38 in the red stop, 212 in the yellow one.
    const green = px(z, 15, 14)[1]
    expect(green).toBeGreaterThan(38)
    expect(green).toBeLessThan(212)
    expect(px(z, 10, 14)[1]).toBeLessThan(px(z, 21, 14)[1])
    expect(px(z, 26, 14).slice(0, 3)).toEqual([232, 212, 90])
  })
})
