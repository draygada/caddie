/**
 * The aim on the map (part 22): a ring the player can drag or place with a tap, a line from
 * the ball to it and on to the pin with both distances, and a dot for where each of 200
 * shots with the current club finishes. Replaces the fixed aim arrow and its labels.
 * Part 26 adds the landing zone: a ring around where the caddie's shot finishes.
 */
import { type GeoJSONSource, type Map as MLMap, Marker } from 'maplibre-gl'
import { useEffect, useRef } from 'react'

import type { Aim } from '../lib/aim'
import { gridToLonLat, lonLatToGrid } from '../lib/geo'
import { landingZone, zoneFeatures } from '../lib/landingZone'
import { whenStyleReady } from '../lib/mapReady'
import type { ActionOutcome } from '../lib/rollout'
import { clubDisplayName, token } from '../lib/tokens'
import type { Meta, XY } from '../lib/types'
import { currentAim, currentOutcome, recommendedAim, recommendedOutcome, useStore } from '../store'
import { insideGrid } from './BallMarker'
import { toYards } from './CaddiePanel'

const SOURCE = 'aim-target'
const ZONE = 'landing-zone'

/**
 * "Driver · 252 yd · fairway 50%". The share (part 26) is of the 200 shots drawn for this aim:
 * the fairway, or the green when at least as many finish there.
 */
export function targetLabel(aim: Aim, share?: ActionOutcome['share']): string {
  const base = `${clubDisplayName(aim.club)} · ${Math.round(toYards(aim.stopM))} yd`
  if (!share) return base
  const onGreen = share.green >= share.fairway
  return `${base} · ${onGreen ? 'green' : 'fairway'} ${Math.round(100 * (onGreen ? share.green : share.fairway))}%`
}

/** The label on the caddie's aim point once the player has moved away from it. */
export function caddieLabel(aim: Aim): string {
  return `Caddie · ${clubDisplayName(aim.club)}`
}

export function restLabel(aim: Aim): string {
  return `${Math.round(toYards(aim.restM))} yd to pin`
}

function lonLat(meta: Meta, p: XY): [number, number] {
  const { lon, lat } = gridToLonLat(meta, p)
  return [lon, lat]
}

/** The two lines and the finish dots as GeoJSON. */
export function aimFeatures(meta: Meta, ball: XY, aim: Aim | null, finishes: ActionOutcome['finishes']) {
  if (!aim) return { type: 'FeatureCollection' as const, features: [] }
  const pin = { x: meta.pin_xy[0], y: meta.pin_xy[1] }
  const line = (kind: string, a: XY, b: XY) => ({
    type: 'Feature' as const,
    properties: { kind, penalty: false },
    geometry: { type: 'LineString' as const, coordinates: [lonLat(meta, a), lonLat(meta, b)] },
  })
  const dots = finishes.map((f) => ({
    type: 'Feature' as const,
    properties: { kind: 'dot', penalty: f.penalty },
    geometry: { type: 'Point' as const, coordinates: lonLat(meta, f) },
  }))
  // The solid line ends where the ball stops; if the ring is somewhere else, a thin line runs on
  // to it, so the lines always meet at the ring: ball, stop, ring, pin.
  const apart = aim.stop.x !== aim.target.x || aim.stop.y !== aim.target.y
  const reach = apart ? [line('reach', aim.stop, aim.target)] : []
  return { type: 'FeatureCollection' as const, features: [...dots, line('rest', aim.target, pin), ...reach, line('aim', ball, aim.stop)] }
}

/** A small dot on the caddie's aim point with its label under it. */
function caddieElement(): HTMLElement {
  const el = document.createElement('div')
  el.style.cssText = 'display:flex;flex-direction:column;align-items:center;gap:4px;pointer-events:none'
  const dot = document.createElement('div')
  dot.style.cssText = `width:10px;height:10px;border-radius:50%;background:${token('--color-surface-2')};box-shadow:0 0 0 1.5px rgba(17,23,20,0.75)`
  el.appendChild(dot)
  el.appendChild(pill())
  return el
}

function ringElement(): HTMLElement {
  const el = document.createElement('div')
  // A 48 px touch target around a 22 px ring.
  el.style.cssText = 'width:48px;height:48px;display:flex;align-items:center;justify-content:center;cursor:grab;touch-action:none'
  const ring = document.createElement('div')
  ring.style.cssText = `width:22px;height:22px;border-radius:50%;border:3px solid ${token('--color-surface-2')};box-shadow:0 0 0 1.5px rgba(17,23,20,0.7), inset 0 0 0 1.5px rgba(17,23,20,0.7)`
  el.appendChild(ring)
  el.setAttribute('aria-label', 'Aim target, drag to move')
  return el
}

function pill(): HTMLDivElement {
  const el = document.createElement('div')
  el.className = 'map-pill'
  el.setAttribute('aria-hidden', 'true')
  return el
}

export function AimTarget({ map, spread = true, zone = false }: { map: MLMap; spread?: boolean; zone?: boolean }) {
  const bundle = useStore((s) => s.bundle)
  const ball = useStore((s) => s.ball)
  const aim = useStore(currentAim)
  const outcome = useStore(currentOutcome)
  const recOutcome = useStore(recommendedOutcome)
  const recAim = useStore(recommendedAim)
  const setTarget = useStore((s) => s.setTarget)
  const ringRef = useRef<Marker | null>(null)
  const targetPillRef = useRef<Marker | null>(null)
  const restPillRef = useRef<Marker | null>(null)
  const caddieRef = useRef<Marker | null>(null)
  const metaRef = useRef<Meta | null>(null)
  metaRef.current = bundle?.meta ?? null

  // Lines and dots.
  useEffect(() => {
    if (!bundle) return
    const data = aimFeatures(bundle.meta, ball ?? { x: 0, y: 0 }, ball ? aim : null, outcome?.finishes ?? [])
    return whenStyleReady(map, () => {
      const source = map.getSource(SOURCE) as GeoJSONSource | undefined
      if (source) {
        source.setData(data)
        return
      }
      const rec = token('--color-rec')
      map.addSource(SOURCE, { type: 'geojson', data })
      map.addLayer({
        id: `${SOURCE}-dots`,
        type: 'circle',
        source: SOURCE,
        filter: ['==', ['get', 'kind'], 'dot'],
        paint: {
          'circle-radius': 2.5,
          'circle-color': ['case', ['get', 'penalty'], token('--color-bad'), '#ffffff'],
          'circle-opacity': 0.75,
          'circle-stroke-color': 'rgba(17,23,20,0.5)',
          'circle-stroke-width': 0.5,
        },
      })
      map.addLayer({
        id: `${SOURCE}-rest`,
        type: 'line',
        source: SOURCE,
        filter: ['==', ['get', 'kind'], 'rest'],
        paint: { 'line-color': '#ffffff', 'line-width': 1.5, 'line-dasharray': [2, 2], 'line-opacity': 0.9 },
      })
      map.addLayer({
        id: `${SOURCE}-reach`,
        type: 'line',
        source: SOURCE,
        filter: ['==', ['get', 'kind'], 'reach'],
        paint: { 'line-color': rec, 'line-width': 1.5, 'line-opacity': 0.7 },
      })
      map.addLayer({
        id: `${SOURCE}-aim`,
        type: 'line',
        source: SOURCE,
        filter: ['==', ['get', 'kind'], 'aim'],
        paint: { 'line-color': rec, 'line-width': 3 },
      })
    })
  }, [map, bundle, ball, aim, outcome])

  // Part 26: the landing zone, a ring around where the caddie's shot finishes. It is the
  // recommendation, so it does not follow the ring.
  useEffect(() => {
    if (!bundle) return
    const found = zone && ball && recOutcome ? landingZone(bundle, recOutcome.finishes) : null
    const data = zoneFeatures(bundle.meta, found)
    return whenStyleReady(map, () => {
      const source = map.getSource(ZONE) as GeoJSONSource | undefined
      if (source) {
        source.setData(data)
        return
      }
      const under = () => (map.getLayer(`${SOURCE}-dots`) ? `${SOURCE}-dots` : undefined)
      const only = (kind: string) => ['==', ['get', 'kind'], kind] as ['==', ['get', string], string]
      const dark = 'rgba(17,23,20,0.7)'
      map.addSource(ZONE, { type: 'geojson', data })
      const fill = (kind: string, colour: string, opacity: number) =>
        map.addLayer({ id: `${ZONE}-${kind}`, type: 'fill', source: ZONE, filter: only(kind), paint: { 'fill-color': colour, 'fill-opacity': opacity } }, under())
      fill('ring', '#ffffff', 0.16)
      fill('penalty', token('--color-bad'), 0.5)
      const line = (id: string, kind: string, colour: string, width: number, dash?: number[]) =>
        map.addLayer(
          {
            id: `${ZONE}-${id}`,
            type: 'line',
            source: ZONE,
            filter: only(kind),
            layout: { 'line-join': 'round' },
            paint: { 'line-color': colour, 'line-width': width, ...(dash ? { 'line-dasharray': dash } : {}) },
          },
          under(),
        )
      // A dark casing under the white line, so it holds on pale and on dark ground.
      line('ring-casing', 'ring', dark, 5)
      line('ring-line', 'ring', '#ffffff', 2.5)
    })
  }, [map, bundle, ball, recOutcome, zone])

  // Part 26: once the player has moved off the caddie's aim, mark where it was.
  useEffect(() => {
    const show = zone && bundle && ball && aim?.custom && recAim
    if (!show) {
      caddieRef.current?.remove()
      caddieRef.current = null
      return
    }
    const at = lonLat(bundle.meta, recAim.target)
    caddieRef.current ??= new Marker({ element: caddieElement(), anchor: 'top', offset: [0, -5] }).setLngLat(at).addTo(map)
    caddieRef.current.setLngLat(at)
    const label = caddieRef.current.getElement().querySelector('.map-pill')
    if (label) label.textContent = caddieLabel(recAim)
  }, [map, bundle, ball, aim, recAim, zone])

  // Part 25: the finish dots can be hidden; the lines and the ring always show.
  useEffect(
    () =>
      whenStyleReady(map, () => {
        if (map.getLayer(`${SOURCE}-dots`)) map.setLayoutProperty(`${SOURCE}-dots`, 'visibility', spread ? 'visible' : 'none')
      }),
    [map, spread, bundle, ball, aim, outcome],
  )

  // The ring and the two distance pills.
  useEffect(() => {
    const clear = () => {
      for (const ref of [ringRef, targetPillRef, restPillRef]) {
        ref.current?.remove()
        ref.current = null
      }
    }
    if (!bundle || !ball || !aim) {
      clear()
      return
    }
    const meta = bundle.meta
    const at = lonLat(meta, aim.target)
    if (!ringRef.current) {
      const ring = new Marker({ element: ringElement(), draggable: true }).setLngLat(at).addTo(map)
      const move = () => {
        const m = metaRef.current
        if (!m) return
        const ll = ring.getLngLat()
        const p = lonLatToGrid(m, ll.lng, ll.lat)
        if (insideGrid(m, p)) setTarget(p)
      }
      ring.on('drag', move)
      ring.on('dragend', move)
      ringRef.current = ring
      targetPillRef.current = new Marker({ element: pill(), anchor: 'bottom', offset: [0, -18] }).setLngLat(at).addTo(map)
      restPillRef.current = new Marker({ element: pill(), anchor: 'center' }).setLngLat(at).addTo(map)
    }
    ringRef.current.setLngLat(at)
    // The club's pill sits where the ball stops, which is the ring unless the ring is out of reach.
    targetPillRef.current?.setLngLat(lonLat(meta, aim.stop))
    // What is left to the pin: on the dashed line while the ball stops at the ring. When it stops
    // somewhere else the figure is from there, not from the ring, so it goes on a second line of
    // the club's pill and the pill on the dashed line is hidden.
    const apart = aim.stop.x !== aim.target.x || aim.stop.y !== aim.target.y
    const mid = { x: (aim.target.x + meta.pin_xy[0]) / 2, y: (aim.target.y + meta.pin_xy[1]) / 2 }
    restPillRef.current?.setLngLat(lonLat(meta, mid))
    const t = targetPillRef.current?.getElement()
    const r = restPillRef.current?.getElement()
    if (t) {
      t.style.whiteSpace = 'pre'
      t.style.textAlign = 'center'
      t.style.borderRadius = apart ? '14px' : ''
      t.textContent = apart ? `${targetLabel(aim, outcome?.share)}\n${restLabel(aim)}` : targetLabel(aim, outcome?.share)
    }
    if (r) {
      r.textContent = restLabel(aim)
      r.style.display = apart ? 'none' : ''
    }
  }, [map, bundle, ball, aim, outcome, setTarget])

  useEffect(
    () => () => {
      for (const ref of [ringRef, targetPillRef, restPillRef, caddieRef]) {
        ref.current?.remove()
        ref.current = null
      }
    },
    [],
  )

  return null
}
