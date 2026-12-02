import { describe, expect, it } from 'vitest'

import { gridToLonLat } from './geo'
import { rampColour, STOPS } from './heatmap'
import { landingZone, ZONE_MAX_OPACITY, ZONE_SPAN_STROKES, type ZoneCell, zoneFeatures } from './landingZone'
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

  it('colours by strokes to go against the best cell: best 0, a stroke or more worse 1', () => {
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

  it('out of bounds and water cells take the last stop', () => {
    const ob = landingZone(b, [{ x: 42.5, y: 22.5 }])
    expect(at(ob, 4, 9)?.t).toBe(1)
    const water = landingZone(b, [{ x: 7.5, y: 32.5 }])
    expect(at(water, 7, 1)?.t).toBe(1)
  })

  it('is most opaque where most shots finish nearby, and fainter elsewhere', () => {
    const near = { x: 2.5, y: 2.5 }
    const cells = landingZone(b, [near, near, near, { x: 32.5, y: 2.5 }])
    expect(ZONE_MAX_OPACITY).toBe(0.55)
    expect(at(cells, 0, 0)?.opacity).toBeCloseTo(0.55, 9)
    expect(at(cells, 0, 6)?.opacity).toBeCloseTo(0.55 / 3, 9)
    expect(Math.max(...cells.map((z) => z.opacity))).toBeCloseTo(0.55, 9)
  })
})

describe('zoneFeatures', () => {
  it('is one closed square per cell at the cell corners, with its colour and opacity', () => {
    const fc = zoneFeatures(b.meta, [{ r: 1, c: 2, t: 0, opacity: 0.4 }, { r: 3, c: 3, t: 1, opacity: 0.1 }])
    expect(fc.features).toHaveLength(2)
    const [first, second] = fc.features
    if (first.geometry.type !== 'Polygon') throw new Error('not a polygon')
    const ring = first.geometry.coordinates[0]
    const corner = (x: number, y: number) => {
      const { lon, lat } = gridToLonLat(b.meta, { x, y })
      return [lon, lat]
    }
    expect(ring).toEqual([corner(10, 5), corner(15, 5), corner(15, 10), corner(10, 10), corner(10, 5)])
    expect(first.properties).toEqual({ colour: 'rgb(29,43,83)', opacity: 0.4 })
    expect(second.properties).toEqual({ colour: 'rgb(179,38,30)', opacity: 0.1 })
  })

  it('no cells is an empty collection', () => {
    expect(zoneFeatures(b.meta, []).features).toEqual([])
  })
})
