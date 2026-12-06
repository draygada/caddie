import { afterEach, describe, expect, it, vi } from 'vitest'

import { loadBundle, loadPlayer } from './loader'
import { toArrayBuffer, toyFile, toyPlayerDoc } from './toyFiles'
import { DATA_DIR } from './toyFiles'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/** fetch stub serving /data/... from public/data, 404 elsewhere. */
function stubFetch(missing: string[] = []) {
  const calls: string[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string | URL | Request) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
      calls.push(url)
      const rel = url.replace(/^\/data\//, '')
      if (missing.some((m) => url.endsWith(m))) return new Response('not found', { status: 404 })
      let body: Buffer
      try {
        body = readFileSync(join(DATA_DIR, rel))
      } catch {
        return new Response('not found', { status: 404 })
      }
      return new Response(toArrayBuffer(body), { status: 200 })
    }),
  )
  return calls
}

afterEach(() => vi.unstubAllGlobals())

describe('toyPlayerDoc (part 23)', () => {
  it('reads the toy player from the toy folder, whatever player.json ships', () => {
    const toy = JSON.parse(readFileSync(join(DATA_DIR, 'toy', 'player.json'), 'utf8'))
    expect(toyPlayerDoc()).toEqual(toy)
    expect(toyPlayerDoc().club_order).toEqual(['test7i'])
  })
})

describe('loadPlayer', () => {
  it('fetches base/player.json and parses it', async () => {
    const calls = stubFetch()
    const player = await loadPlayer()
    expect(calls).toEqual(['/data/player.json'])
    expect(player).toEqual(JSON.parse(readFileSync(join(DATA_DIR, 'player.json'), 'utf8')))
  })

  it('honours a custom base', async () => {
    const calls = stubFetch()
    await loadPlayer('/data')
    expect(calls[0]).toBe('/data/player.json')
  })

  it('throws a clear error when the file is missing', async () => {
    stubFetch(['player.json'])
    await expect(loadPlayer()).rejects.toThrow(/player\.json.*404/)
  })
})

describe('loadBundle', () => {
  it('fetches meta.json then the four binaries into typed arrays of length rows * cols', async () => {
    const calls = stubFetch()
    const b = await loadBundle('toy', 'drop')
    expect(calls[0]).toBe('/data/toy/drop/meta.json')
    expect(new Set(calls.slice(1))).toEqual(
      new Set(['/data/toy/drop/lie.u8', '/data/toy/drop/value.f32', '/data/toy/drop/club.u8', '/data/toy/drop/dir.u8']),
    )
    const n = b.meta.rows * b.meta.cols
    expect(b.meta.hole).toBe('toy')
    expect(b.lie).toBeInstanceOf(Uint8Array)
    expect(b.value).toBeInstanceOf(Float32Array)
    expect(b.club).toBeInstanceOf(Uint8Array)
    expect(b.dir).toBeInstanceOf(Uint8Array)
    expect([b.lie.length, b.value.length, b.club.length, b.dir.length]).toEqual([n, n, n, n])
    expect(b.value.byteOffset).toBe(0)
    expect(Array.from(b.lie)).toEqual(Array.from(new Uint8Array(toArrayBuffer(toyFile('lie.u8')))))
    expect(b.value[95]).toBe(1.5) // pin cell (9, 5)
  })

  it('addresses real holes by number', async () => {
    const calls = stubFetch(['10/drop/meta.json'])
    await expect(loadBundle(10, 'drop')).rejects.toThrow(/\/data\/10\/drop\/meta\.json.*404/)
    expect(calls[0]).toBe('/data/10/drop/meta.json')
  })

  it('throws a clear error on a missing binary', async () => {
    stubFetch(['value.f32'])
    await expect(loadBundle('toy', 'drop')).rejects.toThrow(/value\.f32.*404/)
  })

  it('throws when a binary length does not match rows * cols', async () => {
    const calls = stubFetch()
    const real = globalThis.fetch
    vi.stubGlobal('fetch', async (input: string) => {
      if (input.endsWith('club.u8')) return new Response(new Uint8Array(7).buffer, { status: 200 })
      return real(input)
    })
    await expect(loadBundle('toy', 'drop')).rejects.toThrow(/club\.u8.*7.*100/)
    expect(calls.length).toBeGreaterThan(0)
  })
})

describe('shipped bundles (part 23)', () => {
  const shipped = JSON.parse(readFileSync(join(DATA_DIR, 'player.json'), 'utf8')) as { clubs: Record<string, unknown> }

  it.each(Array.from({ length: 18 }, (_, i) => i + 1))('hole %i loads in drop mode with rows x cols entries per file', async (hole) => {
    stubFetch()
    const b = await loadBundle(hole, 'drop')
    const n = b.meta.rows * b.meta.cols
    expect(String(b.meta.hole)).toBe(String(hole))
    expect(b.meta.penalty_mode).toBe('drop')
    expect([b.lie.length, b.value.length, b.club.length, b.dir.length]).toEqual([n, n, n, n])
  })

  it.each(Array.from({ length: 18 }, (_, i) => i + 1))('every club of hole %i exists in the shipped player.json', async (hole) => {
    stubFetch()
    const b = await loadBundle(hole, 'drop')
    expect(b.meta.clubs.filter((c) => !(c in shipped.clubs))).toEqual([])
  })
})

describe('shipped bundles (part 34)', () => {
  it('hole 1 has out of bounds cells where it leaves the course, and draws no new polygon', async () => {
    stubFetch()
    const b = await loadBundle(1, 'drop')
    expect(b.lie.filter((v) => v === 7).length).toBeGreaterThan(0)
    expect(b.meta.polygons.ob).toEqual([])
  })

  it.each(Array.from({ length: 18 }, (_, i) => i + 1))('hole %i still has a value and a club at its black tee', async (hole) => {
    stubFetch()
    const b = await loadBundle(hole, 'drop')
    const [x, y] = b.meta.tees.black
    const i = Math.floor(y / b.meta.cell_m) * b.meta.cols + Math.floor(x / b.meta.cell_m)
    expect(b.lie[i]).toBe(1)
    expect(Number.isFinite(b.value[i])).toBe(true)
    expect(b.club[i]).not.toBe(255)
  })
})

describe('vercel.json (part 23)', () => {
  it('does not cache /data as immutable, since part 19 replaces the files', () => {
    const cfg = JSON.parse(readFileSync(join(DATA_DIR, '..', '..', '..', 'vercel.json'), 'utf8')) as {
      headers: { source: string; headers: { key: string; value: string }[] }[]
    }
    const data = cfg.headers.find((h) => h.source === '/data/(.*)')
    expect(data?.headers).toEqual([{ key: 'Cache-Control', value: 'public, max-age=0, must-revalidate' }])
  })
})
