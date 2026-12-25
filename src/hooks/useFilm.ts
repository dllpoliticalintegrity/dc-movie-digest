import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import type { ScreeningRow } from '@/lib/supabase-types'
import { resolveFilm, type Film, type FilmFetcher } from '@/lib/filmPages'

const PAGE_SIZE = 1000   // Supabase's cap on one response
const MAX_ROWS = 5000

const fetchRows: FilmFetcher<ScreeningRow> = async ({ pattern, tmdbId, from, to }) => {
  const out: ScreeningRow[] = []
  for (let offset = 0; offset < MAX_ROWS; offset += PAGE_SIZE) {
    let query = supabase.from('screenings').select('*').gte('start_at', from.toISOString())
    query = tmdbId ? query.eq('tmdb_id', tmdbId).not('title', 'imatch', pattern) : query.filter('title', 'imatch', pattern)
    if (to) query = query.lt('start_at', to.toISOString())
    const { data, error } = await query
      .order('start_at', { ascending: true })
      .order('id', { ascending: true })
      .range(offset, offset + PAGE_SIZE - 1)
    if (error) throw new Error(error.message)
    const rows = (data ?? []) as ScreeningRow[]
    out.push(...rows)
    if (rows.length < PAGE_SIZE) break
  }
  return out
}

/** The film at /films/:slug, with its screenings from today on (or the last month's when none are coming up). */
export function useFilm(slug: string) {
  // The result remembers which slug it answers; a different one means "loading".
  const [result, setResult] = useState<{ slug: string | null; film: Film<ScreeningRow> | null; error: string | null }>({ slug: null, film: null, error: null })
  useEffect(() => {
    let cancelled = false
    resolveFilm(slug, fetchRows).then(
      film => { if (!cancelled) setResult({ slug, film, error: null }) },
      (e: Error) => { if (!cancelled) setResult({ slug, film: null, error: e.message }) },
    )
    return () => { cancelled = true }
  }, [slug])
  const loading = result.slug !== slug
  return { film: loading ? null : result.film, loading, error: loading ? null : result.error }
}
