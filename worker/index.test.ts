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
  cost_text: '$13', poster_url: null, tmdb_poster: 'https://image.tmdb.org/t/p/w342/x.jpg', tmdb_id: 829,
}

const get = (path: string, init?: RequestInit) => worker.fetch(new Request(`https://damovies.org${path}`, init), env)
let rest: ReturnType<typeof vi.fn>

beforeEach(() => {
  ASSETS.fetch.mockClear()
  vi.useFakeTimers({ now: new Date('2026-10-14T16:00:00Z'), toFake: ['Date'] })   // Wednesday noon in DC
  rest = vi.fn(async () => new Response('[]', { headers: { 'content-type': 'application/json' } }))
  vi.stubGlobal('fetch', rest)
})
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers() })

describe('worker', () => {
  it('serves the shell with the route\'s title, description and canonical', async () => {
    const res = await get('/theaters')
    const html = await res.text()
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('text/html; charset=utf-8')
    expect(html).toContain('<title>DC-area theaters: repertory, art house, museums | Da MoVies</title>')
    expect(html).toContain('<link rel="canonical" href="https://damovies.org/theaters" />')
    expect(rest).not.toHaveBeenCalled()
  })

  it('writes the page\'s heading, text and links inside #root for crawlers that do not run the app', async () => {
    const html = await (await get('/theaters')).text()
    expect(html).not.toContain('<div id="root"></div>')
    expect(html).toMatch(/<div id="root"><div class="max-w-3xl[^"]*">/)
    expect(html).toContain('<h1 class="font-serif text-3xl font-bold text-cream">DC-area theaters: repertory, art house, museums</h1>')
    expect(html).toContain('<a href="/theaters/afi-silver"')
    expect(html).toContain('<nav aria-label="site"')
  })

  it('sends www to the bare domain, keeping the path and query', async () => {
    const res = await worker.fetch(new Request('https://www.damovies.org/week?theaters=afi-silver'), env)
    expect(res.status).toBe(301)
    expect(res.headers.get('location')).toBe('https://damovies.org/week?theaters=afi-silver')
    expect(ASSETS.fetch).not.toHaveBeenCalled()
  })

  it('canonicalises query strings to the page address', async () => {
    const html = await (await get('/about?ref=x')).text()
    expect(html).toContain('<link rel="canonical" href="https://damovies.org/about" />')
  })

  it('sends the old dcmoviedigest.com addresses to the same page on damovies.org', async () => {
    for (const host of ['dcmoviedigest.com', 'www.dcmoviedigest.com']) {
      const res = await worker.fetch(new Request(`https://${host}/theaters/afi-silver?week=2026-12-14`), env)
      expect(res.status).toBe(301)
      expect(res.headers.get('location')).toBe('https://damovies.org/theaters/afi-silver?week=2026-12-14')
    }
    const root = await worker.fetch(new Request('http://dcmoviedigest.com/'), env)
    expect(root.headers.get('location')).toBe('https://damovies.org/')
    const asset = await worker.fetch(new Request('https://dcmoviedigest.com/favicon.svg', { method: 'HEAD' }), env)
    expect(asset.status).toBe(301)
    expect(ASSETS.fetch).not.toHaveBeenCalled()
    expect(rest).not.toHaveBeenCalled()
  })

  it('looks a screening up and writes its title, poster and ScreeningEvent data into the head', async () => {
    rest.mockResolvedValueOnce(new Response(JSON.stringify([row])))
    const res = await get(`/screening/${row.id}`)
    const html = await res.text()
    const [url, init] = rest.mock.calls[0] as [string, RequestInit & { headers: Record<string, string> }]
    expect(url).toBe(`https://db.example.supabase.co/rest/v1/screenings?select=id,title,film_year,director,runtime_min,format,series,description,start_at,end_at,theater,url,cost_text,poster_url,tmdb_poster,tmdb_id&id=eq.${row.id}&limit=1`)
    expect(init.headers.apikey).toBe('anon')
    expect(res.status).toBe(200)
    expect(html).toContain(`<link rel="canonical" href="https://damovies.org/screening/${row.id}" />`)
    expect(html).toContain('<a href="/films/chinatown-1974" class="underline">All showtimes for Chinatown</a>')
    expect(html).toContain('<title>Chinatown (1974) at AFI Silver, Sat, Oct 17, 7:30pm | Da MoVies</title>')
    expect(html).toContain('<meta property="og:image" content="https://image.tmdb.org/t/p/w342/x.jpg" />')
    expect(html).toContain('"@type":"ScreeningEvent","name":"Chinatown (1974)"')
    // the body: the film, the DC time whatever the server's zone, the theater and the tickets link
    expect(html).toContain('<h1 class="font-serif text-3xl font-bold text-cream">Chinatown (1974)</h1>')
    expect(html).toContain('Sat, Oct 17, 7:30pm</time> (Washington, DC time)')
    expect(html).toContain('<a href="/theaters/afi-silver" class="underline">AFI Silver Theatre and Cultural Center</a>')
    expect(html).toContain('<a href="https://silver.afi.com/x" rel="noreferrer" class="underline">Tickets &amp; details →</a>')
  })

  it('lists the coming week\'s films on the home page, linked to their pages', async () => {
    rest.mockResolvedValueOnce(new Response(JSON.stringify([row, { ...row, id: 'b2', start_at: '2026-10-18T23:30:00Z' }, { ...row, id: 'c3', title: 'Vertigo <1958>', film_year: 1958, tmdb_id: 426 }])))
    const html = await (await get('/')).text()
    const q = decodeURIComponent(String(rest.mock.calls[0][0]))
    expect(q).toContain('select=id,title,')
    expect(q).toContain('&or=(theater.not.in.(')
    expect(html).toContain('<h1 class="border-y-4')
    expect(html).toContain('<a href="/films/chinatown-1974" class="underline text-cream">Chinatown (1974)</a>')
    expect(html).toContain('2 showtimes at AFI Silver')
    expect(html).toContain('Vertigo &lt;1958&gt; (1958)')
    expect(html).not.toContain('Vertigo <1958>')
  })

  describe('film pages', () => {
    /** Answers title lookups with `rows` that start in the span asked for; TMDB lookups find nothing more. */
    const serve = (rows: Array<typeof row>) => rest.mockImplementation(async (input: string) => {
      const q = new URL(input).searchParams
      const [from, to] = ['gte', 'lt'].map(op => q.getAll('start_at').find(v => v.startsWith(`${op}.`))?.slice(op.length + 1))
      if (q.get('id')) return new Response(JSON.stringify(rows.slice(0, 1)))
      const found = q.get('tmdb_id') ? [] : rows.filter(r => r.start_at >= from! && (!to || r.start_at < to))
      return new Response(JSON.stringify(found))
    })
    const run = (n: number, extra: Partial<typeof row> = {}) =>
      Array.from({ length: n }, (_, i) => ({ ...row, ...extra, id: i ? `s${i}` : row.id, start_at: `2026-10-${17 + i}T23:30:00Z` }))
    const canonical = (html: string) => /rel="canonical" href="([^"]*)"/.exec(html)?.[1]

    it('describes the film and lists its showtimes and theaters', async () => {
      serve([...run(2), { ...row, id: 'x', theater: 'suns-cinema', title: 'Chinatown (Subtitled)', start_at: '2026-10-19T23:30:00Z' }])
      const res = await get('/films/chinatown-1974')
      const html = await res.text()
      expect(res.status).toBe(200)
      expect(res.headers.get('x-robots-tag')).toBeNull()
      expect(html).toContain('<title>Chinatown (1974) showtimes in Washington, DC | Da MoVies</title>')
      expect(canonical(html)).toBe('https://damovies.org/films/chinatown-1974')
      expect(html).toContain('"@type":"Movie","name":"Chinatown","dateCreated":"1974"')
      expect(html).toContain('Chinatown (1974)</h1>')
      expect(html).toContain('3 showtimes at 2 DC-area theaters, Sat, Oct 17 to Mon, Oct 19')
      expect(html).toContain('<a href="/theaters/suns-cinema"')
      expect(html).toContain('· Suns Cinema · 35mm · subtitled')
      expect(String(rest.mock.calls[1][0])).toContain('tmdb_id=eq.829&title=not.imatch.')
    })

    it('names the film\'s main address as canonical under its other spellings', async () => {
      serve([...run(1), ...run(1, { title: 'Roman Polanski\'s Chinatown' })])
      expect(canonical(await (await get('/films/chinatown')).text())).toBe('https://damovies.org/films/chinatown-1974')
    })

    it('stays up but out of the index when the film is not showing, and is 404 when unknown', async () => {
      serve([{ ...row, start_at: '2026-10-01T23:30:00Z' }])
      const res = await get('/films/chinatown-1974')
      expect([res.status, res.headers.get('x-robots-tag')]).toEqual([200, 'noindex'])
      expect(await res.text()).toContain('No showtimes right now. Last shown in the DC area on Thu, Oct 1.')
      serve([])
      for (const path of ['/films/chinatown-1974', '/films/a.*b', '/films/Chinatown']) expect((await get(path)).status, path).toBe(404)
    })

    it('asks crawlers to come back when the database fails', async () => {
      rest.mockImplementation(async () => new Response('timeout', { status: 500 }))
      const res = await get('/films/chinatown-1974')
      expect([res.status, res.headers.get('x-robots-tag')]).toEqual([503, null])
    })

    it('is canonical for the screenings of a film with many, and for ordinary showtimes at a chain', async () => {
      const of = async (rows: Array<typeof row>) => { serve(rows); return canonical(await (await get(`/screening/${row.id}`)).text()) }
      const own = `https://damovies.org/screening/${row.id}`
      expect(await of(run(3))).toBe(own)
      expect(await of(run(4))).toBe('https://damovies.org/films/chinatown-1974')
      expect(await of(run(1, { theater: 'amc-georgetown', film_year: 2026, format: 'digital' }))).toBe('https://damovies.org/films/chinatown-2026')
      expect(await of(run(1, { theater: 'amc-georgetown' }))).toBe(own)
    })

    it('sends /films to the poster wall', async () => {
      const res = await get('/films')
      expect([res.status, res.headers.get('location')]).toEqual([301, 'https://damovies.org/'])
    })
  })

  it('writes the About text and every source', async () => {
    const html = await (await get('/about')).text()
    expect(html).toContain('Da MoVies is a daily-updated guide to repertory')
    expect(html).toContain('<h2 class="font-serif text-xl font-semibold mt-6 text-cream">Sources</h2>')
    expect(html).toContain('href="https://silver.afi.com/calendar/"')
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
    rest.mockResolvedValueOnce(new Response(JSON.stringify([{ id: 'e1', title: 'Chinatown', film_year: 1974, tmdb_id: null }])))
    const res = await get('/sitemap.xml')
    expect(res.headers.get('content-type')).toBe('application/xml; charset=utf-8')
    const xml = await res.text()
    expect(xml).toContain('<loc>https://damovies.org/theaters/afi-silver</loc>')
    expect(xml).toContain('<loc>https://damovies.org/areas/northwest-dc</loc>')
    expect(xml).toContain('<loc>https://damovies.org/screening/e1</loc>')
    expect(xml).toContain('<loc>https://damovies.org/films/chinatown-1974</loc>')
    const q = decodeURIComponent(String(rest.mock.calls[0][0]))
    expect(q).toContain('select=id,title,film_year,tmdb_id&start_at=gte.')
    expect(q).toContain('&or=(theater.not.in.(')
    expect(q).toContain('series.not.is.null,format.in.(35mm,70mm,16mm,imax70),film_year.lte.')
    expect(ASSETS.fetch).not.toHaveBeenCalled()
  })

  it('keeps a past screening readable but out of the index, from the day after it plays', async () => {
    const at = async (now: string) => {
      vi.setSystemTime(new Date(now))
      rest.mockResolvedValueOnce(new Response(JSON.stringify([row])))
      const res = await get(`/screening/${row.id}`)
      return { status: res.status, robots: res.headers.get('x-robots-tag'), html: await res.text() }
    }
    const sameNight = await at('2026-10-18T03:30:00Z')   // 11:30pm that evening in DC
    expect(sameNight.robots).toBeNull()
    expect(sameNight.html).toContain('ScreeningEvent')
    const nextDay = await at('2026-10-18T12:00:00Z')
    expect(nextDay).toMatchObject({ status: 200, robots: 'noindex' })
    expect(nextDay.html).toContain('Chinatown (1974)</h1>')
    expect(nextDay.html).not.toContain('ScreeningEvent')
  })

  it('leaves dated pages with no listings out of the index, but not when the database fails', async () => {
    for (const path of ['/week/1950-01-02', '/month/1999-01', '/posters/2031-01-01']) {
      expect((await get(path)).headers.get('x-robots-tag'), path).toBe('noindex')
      rest.mockResolvedValueOnce(new Response('timeout', { status: 500 }))
      expect((await get(path)).headers.get('x-robots-tag'), path).toBeNull()
      rest.mockResolvedValueOnce(new Response(JSON.stringify([row])))
      expect((await get(path)).headers.get('x-robots-tag'), path).toBeNull()
    }
    for (const path of ['/', '/week', '/calendar']) expect((await get(path)).headers.get('x-robots-tag'), path).toBeNull()
  })

  it('points the current week and month at their undated pages', async () => {
    const canonical = async (path: string) => /rel="canonical" href="([^"]*)"/.exec(await (await get(path)).text())?.[1]
    expect(await canonical('/week/2026-10-12')).toBe('https://damovies.org/week')
    expect(await canonical('/posters/2026-10-12')).toBe('https://damovies.org')
    expect(await canonical('/month/2026-10')).toBe('https://damovies.org/calendar')
    expect(await canonical('/week/2026-10-19')).toBe('https://damovies.org/week/2026-10-19')
    expect(await canonical('/month/2026-11')).toBe('https://damovies.org/month/2026-11')
  })

  it('describes the site and its publisher on the home page only', async () => {
    const home = await (await get('/')).text()
    expect(home).toContain('"@type":"WebSite","name":"Da MoVies"')
    expect(home).toContain('"sameAs":["https://www.instagram.com/damovies202/"')
    expect(await (await get('/week')).text()).not.toContain('"@type":"WebSite"')
  })

  it('answers 404 for a file the build does not have', async () => {
    for (const path of ['/llms.txt', '/feed.xml', '/favicon.ico']) {
      const res = await get(path)
      expect(res.status, path).toBe(404)
      expect(await res.text()).toBe('Not found\n')
    }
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
})
