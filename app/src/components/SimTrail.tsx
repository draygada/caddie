/**
 * The trail of simulated shots on the map (part 29): one line per shot from where it was hit
 * to where it came to rest, red when it cost a penalty.
 */
import type { Feature, FeatureCollection, LineString } from 'geojson'
import type { GeoJSONSource, Map as MLMap } from 'maplibre-gl'
import { useEffect } from 'react'

import { gridToLonLat } from '../lib/geo'
import { whenStyleReady } from '../lib/mapReady'
import { token } from '../lib/tokens'
import type { Meta } from '../lib/types'
import { type SimShot, useStore } from '../store'

const SOURCE = 'sim-trail'

export function simTrailFeatures(meta: Meta, shots: SimShot[]): FeatureCollection<LineString, { penalty: boolean }> {
  const at = (p: { x: number; y: number }) => {
    const { lon, lat } = gridToLonLat(meta, p)
    return [lon, lat]
  }
  const features: Feature<LineString, { penalty: boolean }>[] = shots.map((s) => ({
    type: 'Feature',
    properties: { penalty: s.penalty },
    geometry: { type: 'LineString', coordinates: [at(s.from), at(s.to)] },
  }))
  return { type: 'FeatureCollection', features }
}

export function SimTrail({ map }: { map: MLMap }) {
  const bundle = useStore((s) => s.bundle)
  const shots = useStore((s) => s.sim.shots)

  useEffect(() => {
    if (!bundle) return
    const data = simTrailFeatures(bundle.meta, shots)
    return whenStyleReady(map, () => {
      const source = map.getSource(SOURCE) as GeoJSONSource | undefined
      if (source) {
        source.setData(data)
        return
      }
      const under = () => (map.getLayer('aim-target-dots') ? 'aim-target-dots' : undefined)
      map.addSource(SOURCE, { type: 'geojson', data })
      // A dark casing under a white line, so the trail holds on any ground; red for a penalty.
      map.addLayer({ id: `${SOURCE}-casing`, type: 'line', source: SOURCE, layout: { 'line-cap': 'round' }, paint: { 'line-color': 'rgba(17,23,20,0.6)', 'line-width': 4.5 } }, under())
      map.addLayer(
        {
          id: `${SOURCE}-line`,
          type: 'line',
          source: SOURCE,
          layout: { 'line-cap': 'round' },
          paint: { 'line-color': ['case', ['get', 'penalty'], token('--color-bad'), '#ffffff'], 'line-width': 2.5 },
        },
        under(),
      )
    })
  }, [map, bundle, shots])

  return null
}
