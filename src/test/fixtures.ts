import type { ScreeningRow } from '@/lib/supabase-types'

export function screening(id: string, isoStart: string, title: string, extra: Partial<ScreeningRow> = {}): ScreeningRow {
  return {
    id, title, start_at: isoStart, theater: 'afi-silver',
    film_year: null, director: null, runtime_min: null, format: null, series: null, description: null,
    poster_url: null, tmdb_poster: null, tmdb_id: null, end_at: null, url: null, cost_text: null,
    source: 'afisilver', source_external_id: id, created_at: '', updated_at: '', ...extra,
  }
}

const DC_CLOCK = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })

/**
 * The instant DC clocks show a wall time, `new Date(y, monthIndex, d, h, min)`
 * style but in Washington rather than wherever the tests run: the site shows
 * every time in DC time, so fixtures are written in it.
 */
export function dc(y: number, monthIndex: number, d: number, h = 0, min = 0): Date {
  const want = `${y}-${String(monthIndex + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}, ${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`
  for (const offset of [4, 5]) {
    const t = new Date(Date.UTC(y, monthIndex, d, h + offset, min))
    if (DC_CLOCK.format(t) === want) return t
  }
  throw new Error(`no DC wall time ${want}`)
}
