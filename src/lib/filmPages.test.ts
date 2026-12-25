import { describe, it, expect, vi } from 'vitest'
import { filmFacts, filmPath, filmRun, groupFilms, isFilmSlug, resolveFilm, slugify, splitTitle, titlePattern, type FilmFetcher } from './filmPages'
import { screening } from '@/test/fixtures'
import type { ScreeningRow } from './supabase-types'

const at = '2026-10-17T23:30:00Z'
const film = (title: string, film_year: number | null = null, extra: Partial<ScreeningRow> = {}) =>
  screening(`${title}-${film_year}-${Math.random()}`, at, title, { film_year, ...extra })

describe('film titles', () => {
  it('sets version notes apart from the title, and nothing else', () => {
    expect(splitTitle('Perfect Blue (Subtitled)')).toEqual({ title: 'Perfect Blue', note: 'subtitled' })
    expect(splitTitle('Jumanji: Open World: Sensory Friendly')).toEqual({ title: 'Jumanji: Open World', note: 'sensory friendly' })
    expect(splitTitle('Dune: Part Three - The IMAX 70mm Experience')).toEqual({ title: 'Dune: Part Three', note: 'the IMAX 70mm experience' })
    expect(splitTitle('The Metropolitan Opera: Tosca Encore')).toEqual({ title: 'The Metropolitan Opera: Tosca', note: 'encore' })
    for (const t of ['Encore', 'The Last Encore', 'The Prestige: 20th Anniversary', 'Digital', 'Birds (of Prey)']) {
      expect(splitTitle(t)).toEqual({ title: t, note: null })
    }
  })

  it('makes addresses from Latin letters and digits', () => {
    expect(slugify('Amélie & the Łódź Straße')).toBe('amelie-the-lodz-strasse')
    expect(slugify("So's Your Old Man")).toBe('so-s-your-old-man')
    expect(slugify('千と千尋')).toBe('')
    expect(filmPath([film('Chinatown', 1974)])).toBe('/films/chinatown-1974')
    expect(filmPath([film('千と千尋', 2001)])).toBeNull()
    expect(filmPath([])).toBeNull()
  })
})

describe('groupFilms', () => {
  it('folds spellings, versions, missing years and a year apart into one film', () => {
    const [f, ...rest] = groupFilms([
      film('WHEN HARRY MET SALLY...', 1989), film('When Harry Met Sally…', 1989), film('When Harry Met Sally (Digital)'), film('When Harry Met Sally', 1990),
    ])
    expect(rest).toEqual([])
    expect(f).toMatchObject({ slug: 'when-harry-met-sally-1989', title: 'When Harry Met Sally', film_year: 1989 })
    expect(f.aliases).toEqual(new Set(['when-harry-met-sally', 'when-harry-met-sally-1989', 'when-harry-met-sally-1990']))
  })

  it('keeps remakes apart, and joins different titles of one TMDB film', () => {
    expect(groupFilms([film('Nosferatu', 1922), film('Nosferatu', 2024)]).map(f => f.slug).sort()).toEqual(['nosferatu-1922', 'nosferatu-2024'])
    expect(groupFilms([film('Emma', 2020, { tmdb_id: 1 }), film('Emma', 2021, { tmdb_id: 2 })])).toHaveLength(2)
    const [f, ...rest] = groupFilms([film('Spirited Away', 2001, { tmdb_id: 129 }), film('Studio Ghibli Fest: Spirited Away', 2026, { tmdb_id: 129 }), film('Spirited Away', 2001, { tmdb_id: 0 })])
    expect(rest).toEqual([])
    expect(f.slug).toBe('spirited-away-2001')
    expect(f.aliases.has('studio-ghibli-fest-spirited-away-2026')).toBe(true)
  })

  it('gives the same address whatever the mix of spellings', () => {
    const a = film('Hansel & Gretel', 2013, { tmdb_id: 7 })
    const b = film('Hansel and Gretel', 2013, { tmdb_id: 7 })
    expect(groupFilms([a, b, b])[0].slug).toBe(groupFilms([a, a, b])[0].slug)
  })
})

describe('titlePattern', () => {
  const matches = (slug: string, title: string) => new RegExp(titlePattern(slug), 'i').test(title)
  it('finds every spelling of the slug and no longer titles', () => {
    expect(matches('amelie-2001', 'Amélie')).toBe(true)
    expect(matches('when-harry-met-sally-1989', 'WHEN HARRY MET SALLY...')).toBe(true)
    expect(matches('perfect-blue-1997', 'Perfect Blue (Subtitled)')).toBe(true)
    expect(matches('blade-runner-2049-2017', 'Blade Runner 2049')).toBe(true)
    expect(matches('blade-runner-2049', 'Blade Runner 2049')).toBe(true)
    expect(matches('strasse-2000', 'Straße')).toBe(true)
    expect(matches('it-2017', "It's a Wonderful Life")).toBe(false)
    expect(matches('dune-2021', 'Dune: Part Three')).toBe(false)
  })
  it('accepts only slugs', () => {
    expect(isFilmSlug('dune-part-three-2026')).toBe(true)
    for (const s of ['', '-a', 'a--b', 'Dune', 'a.*', 'a'.repeat(151)]) expect(isFilmSlug(s), s).toBe(false)
  })
})

describe('resolveFilm', () => {
  const now = new Date('2026-10-14T16:00:00Z')
  const db = (rows: ScreeningRow[]): FilmFetcher<ScreeningRow> => async ({ pattern, tmdbId, from, to }) => rows.filter(r => {
    const t = new Date(r.start_at)
    const titled = new RegExp(pattern, 'i').test(r.title)
    return t >= from && (!to || t < to) && (tmdbId ? r.tmdb_id === tmdbId && !titled : titled)
  })

  it('gathers every upcoming screening, under other titles too', async () => {
    const fetcher = db([
      screening('b', '2026-10-18T23:00:00Z', 'Ghibli Fest: Spirited Away', { film_year: 2001, tmdb_id: 129 }),
      screening('a', at, 'Spirited Away', { film_year: 2001, tmdb_id: 129 }),
      screening('c', at, 'Spirited Away Again', { film_year: 2020 }),
      screening('d', '2026-10-01T23:00:00Z', 'Spirited Away', { film_year: 2001, tmdb_id: 129 }),
    ])
    const f = await resolveFilm('spirited-away-2001', fetcher, now)
    expect(f?.rows.map(r => r.id)).toEqual(['a', 'b'])
    expect((await resolveFilm('spirited-away', fetcher, now))?.slug).toBe('spirited-away-2001')
    expect((await resolveFilm('spirited-away-2002', fetcher, now))?.slug).toBe('spirited-away-2001')
    expect(await resolveFilm('spirited-away-1950', fetcher, now)).toBeNull()
  })

  it('looks back a month when nothing is coming up', async () => {
    const f = await resolveFilm('chinatown-1974', db([screening('a', '2026-10-01T23:00:00Z', 'Chinatown', { film_year: 1974 })]), now)
    expect(f).not.toBeNull()
    expect(filmRun(f!, filmFacts(f!, now))).toBe('No showtimes right now. Last shown in the DC area on Thu, Oct 1.')
    expect(await resolveFilm('chinatown-1974', db([screening('a', '2026-08-01T23:00:00Z', 'Chinatown', { film_year: 1974 })]), now)).toBeNull()
  })

  it('does not ask the database about a malformed address, and passes its failures on', async () => {
    const fetcher = vi.fn(async () => { throw new Error('timeout') })
    expect(await resolveFilm('a.*b', fetcher, now)).toBeNull()
    expect(fetcher).not.toHaveBeenCalled()
    await expect(resolveFilm('dune-2021', fetcher, now)).rejects.toThrow('timeout')
  })
})

describe('filmFacts', () => {
  it('sums up the run from what most listings say', () => {
    const now = new Date('2026-10-17T16:00:00Z')
    const synopsis = 'A private detective hired to expose an adulterer finds himself caught up in a web of deceit, corruption and murder.'
    const [f] = groupFilms([
      screening('a', at, 'Chinatown', { film_year: 1974, director: 'Roman Polanski', runtime_min: 130, format: '35mm', description: synopsis }),
      screening('b', '2026-10-20T23:00:00Z', 'Chinatown', { film_year: 1974, theater: 'suns-cinema', format: 'digital', description: 'Free popcorn.' }),
      screening('c', '2026-10-21T23:00:00Z', 'Chinatown', { film_year: 1974, theater: 'suns-cinema' }),
      screening('d', '2026-10-17T12:00:00Z', 'Chinatown', { film_year: 1974, theater: 'avalon' }),
    ])
    const facts = filmFacts(f, now)
    expect(facts).toMatchObject({
      name: 'Chinatown (1974)', director: 'Roman Polanski', runtime_min: 130, formats: ['35mm'], description: synopsis,
      theaters: [{ slug: 'suns-cinema', count: 2 }, { slug: 'afi-silver', count: 1 }],
    })
    expect(filmRun(f, facts)).toBe('3 showtimes at 2 DC-area theaters, Sat, Oct 17 to Wed, Oct 21')
  })
})
