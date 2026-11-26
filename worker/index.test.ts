import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import worker from './index'

const shell = '<!doctype html><html><head><meta name="description" content="Generic." /><title>Da MoVies</title></head><body><div id="root"></div></body></html>'

const ASSETS = {
  fetch: vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(input instanceof Request ? input.url : String(input))
    if (url.pathname === '/favicon.svg') return new Response('<svg/>', { headers: { 'content-type': 'image/svg+xml' } })
    return new Response(shell, { headers: { 'content-type': 'text/html' } })
  }),
}
const env: Env = { ASSETS, SUPABASE_URL: 'https://db.example.supabase.co', SUPABASE_ANON_KEY: 'anon' }
const row = {
  id: '11111111-2222-3333-4444-555555555555', title: 'Chinatown', film_year: 1974, director: 'Roman Polanski', runtime_min: 130, format: '35mm',
  series: null, description: 'Jake takes a case.', start_at: '2026-10-17T23:30:00Z', end_at: null, theater: 'afi-silver', url: 'https://silver.afi.com/x',
  cost_text: '$13', poster_url: null, tmdb_poster: 'https://image.tmdb.org/t/p/w342/x.jpg',
}

const get = (path: string, init?: RequestInit) => worker.fetch(new Request(`https://damovies.org${path}`, init), env)
let rest: ReturnType<typeof vi.fn>

beforeEach(() => {
  ASSETS.fetch.mockClear()
  rest = vi.fn(async () => new Response('[]', { headers: { 'content-type': 'application/json' } }))
  vi.stubGlobal('fetch', rest)
})
afterEach(() => vi.unstubAllGlobals())

describe('worker', () => {
  it('serves the shell with the route\'s title, description and canonical', async () => {
    const res = await get('/theaters')
    const html = await res.text()
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('text/html; charset=utf-8')
    expect(html).toContain('<title>Theaters | Da MoVies</title>')
    expect(html).toContain('<link rel="canonical" href="https://damovies.org/theaters" />')
    expect(html).toContain('<div id="root"></div>')
    expect(rest).not.toHaveBeenCalled()
  })

  it('canonicalises www and query strings to the site address', async () => {
    const html = await (await worker.fetch(new Request('https://www.damovies.org/week?theaters=afi-silver'), env)).text()
    expect(html).toContain('<link rel="canonical" href="https://damovies.org/week" />')
  })

  it('looks a screening up and writes its title, poster and ScreeningEvent data into the head', async () => {
    rest.mockResolvedValueOnce(new Response(JSON.stringify([row])))
    const res = await get(`/screening/${row.id}`)
    const html = await res.text()
    expect(rest).toHaveBeenCalledTimes(1)
    const [url, init] = rest.mock.calls[0] as [string, RequestInit & { headers: Record<string, string> }]
    expect(url).toBe(`https://db.example.supabase.co/rest/v1/screenings?select=id,title,film_year,director,runtime_min,format,series,description,start_at,end_at,theater,url,cost_text,poster_url,tmdb_poster&id=eq.${row.id}&limit=1`)
    expect(init.headers.apikey).toBe('anon')
    expect(res.status).toBe(200)
    expect(html).toContain('<title>Chinatown (1974) at AFI Silver, Sat, Oct 17, 7:30pm | Da MoVies</title>')
    expect(html).toContain('<meta property="og:image" content="https://image.tmdb.org/t/p/w342/x.jpg" />')
    expect(html).toContain('"@type":"ScreeningEvent","name":"Chinatown (1974)"')
  })

  it('answers 404 noindex for a screening that is not there, and for an unknown path', async () => {
    const res = await get('/screening/11111111-2222-3333-4444-555555555556')
    expect(res.status).toBe(404)
    expect(res.headers.get('x-robots-tag')).toBe('noindex')
    expect(await res.text()).toContain('<meta name="robots" content="noindex" />')
    expect((await get('/no-such-page')).status).toBe(404)
    expect((await get('/screening/not-a-uuid')).status).toBe(404)
  })

  it('serves a screening page without the database rather than failing', async () => {
    const res = await worker.fetch(new Request(`https://damovies.org/screening/${row.id}`), { ASSETS })
    expect(res.status).toBe(200)
    expect(await res.text()).toContain('<title>Screening | Da MoVies</title>')
    expect(rest).not.toHaveBeenCalled()
  })

  it('adds MovieTheater data with upcoming events to a theater page', async () => {
    rest.mockResolvedValueOnce(new Response(JSON.stringify([row])))
    const html = await (await get('/theaters/afi-silver')).text()
    expect(rest).toHaveBeenCalledTimes(1)
    expect(String(rest.mock.calls[0][0])).toContain('theater=eq.afi-silver&start_at=gte.')
    expect(html).toContain('"@type":"MovieTheater","name":"AFI Silver Theatre and Cultural Center"')
    expect(html).toContain('"event":[{"@type":"ScreeningEvent"')
  })

  it('builds the sitemap from the registry and the default-visible upcoming screenings', async () => {
    rest.mockResolvedValueOnce(new Response(JSON.stringify([{ id: 'e1', updated_at: '2026-10-09T09:12:00Z' }])))
    const res = await get('/sitemap.xml')
    expect(res.headers.get('content-type')).toBe('application/xml; charset=utf-8')
    const xml = await res.text()
    expect(xml).toContain('<loc>https://damovies.org/theaters/afi-silver</loc>')
    expect(xml).toContain('<loc>https://damovies.org/areas/northwest-dc</loc>')
    expect(xml).toContain('<loc>https://damovies.org/screening/e1</loc>')
    const q = decodeURIComponent(String(rest.mock.calls[0][0]))
    expect(q).toContain('select=id,updated_at&start_at=gte.')
    expect(q).toContain('&or=(theater.not.in.(')
    expect(q).toContain('series.not.is.null,format.in.(35mm,70mm,16mm,imax70),film_year.lte.')
    expect(ASSETS.fetch).not.toHaveBeenCalled()
  })

  it('hands files and non-GET requests to the static assets untouched', async () => {
    const res = await get('/favicon.svg')
    expect(res.headers.get('content-type')).toBe('image/svg+xml')
    await get('/week', { method: 'POST' })
    expect(ASSETS.fetch).toHaveBeenLastCalledWith(expect.objectContaining({ method: 'POST' }))
  })

  it('answers HEAD with headers only', async () => {
    const res = await get('/about', { method: 'HEAD' })
    expect(res.status).toBe(200)
    expect(await res.text()).toBe('')
  })

  it('serves a day\'s social images from the storage bucket under damovies.org/media/', async () => {
    rest.mockResolvedValueOnce(new Response('JPEGDATA', { headers: { 'content-type': 'image/jpeg', 'content-length': '8' } }))
    const res = await get('/media/2026-11-26/tiktok/01-pick.jpg')
    expect(rest).toHaveBeenCalledTimes(1)
    expect(String(rest.mock.calls[0][0])).toBe('https://db.example.supabase.co/storage/v1/object/public/instagram/2026-11-26/tiktok/01-pick.jpg')
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('image/jpeg')
    expect(await res.text()).toBe('JPEGDATA')
  })

  it('answers 404 for a missing image and never serves other paths from the bucket', async () => {
    rest.mockResolvedValueOnce(new Response('{"error":"not found"}', { status: 400, headers: { 'content-type': 'application/json' } }))
    expect((await get('/media/2026-11-26/01-pick.jpg')).status).toBe(404)
    for (const path of ['/media/latest.json', '/media/../secret.jpg', '/media/2026-11-26/other/x.jpg']) {
      const res = await get(path)
      expect(res.headers.get('content-type')).not.toBe('image/jpeg')
    }
    expect(rest).toHaveBeenCalledTimes(1)
  })
})
