import type { ScreeningRow } from '@/lib/supabase-types'

export function screening(id: string, isoStart: string, title: string, extra: Partial<ScreeningRow> = {}): ScreeningRow {
  return {
    id, title, start_at: isoStart, theater: 'afi-silver',
    film_year: null, director: null, runtime_min: null, format: null, series: null, description: null,
    poster_url: null, tmdb_poster: null, tmdb_id: null, end_at: null, url: null, cost_text: null,
    source: 'afisilver', source_external_id: id, created_at: '', updated_at: '', ...extra,
  }
}
