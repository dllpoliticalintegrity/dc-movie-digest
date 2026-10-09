import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import type { ScreeningRow } from '@/lib/supabase-types'
import { addDays, localMidnightIso } from '@/lib/dates'
import { eraYearBounds, type Era } from '@/lib/era'

export type { ScreeningRow }

export type ScreeningQuery = {
  /** ISO instant, inclusive */
  from: string
  /** ISO instant, exclusive */
  to: string
  /** restrict to these theater slugs (undefined = all) */
  theaters?: string[]
  /** restrict to these projection formats (undefined = all) */
  formats?: string[]
  /** new releases vs rereleases (undefined = all) */
  era?: Era
}

type Result = { key: string; screenings: ScreeningRow[]; error: string | null }

export function useScreenings(q: ScreeningQuery) {
  const theatersKey = q.theaters?.join(',') ?? '*'
  const formatsKey = q.formats?.join(',') ?? ''
  const era = q.era ?? 'all'
  const key = `${q.from}|${q.to}|${theatersKey}|${formatsKey}|${era}`
  // The result remembers which query it answers; a different key means "loading".
  const [result, setResult] = useState<Result>({ key: '', screenings: [], error: null })

  useEffect(() => {
    let cancelled = false
    let query = supabase.from('screenings').select('*')
      .gte('start_at', q.from)
      .lt('start_at', q.to)
      .order('start_at', { ascending: true })
      .limit(2000)
    if (q.theaters) query = query.in('theater', q.theaters)
    if (q.formats && q.formats.length > 0) query = query.in('format', q.formats)
    const { minYear, maxYear } = eraYearBounds(era)
    if (minYear !== undefined) query = query.gte('film_year', minYear)   // null years drop out of both buckets
    if (maxYear !== undefined) query = query.lte('film_year', maxYear)

    query.then(({ data, error }) => {
      if (cancelled) return
      setResult({ key, screenings: error ? [] : ((data ?? []) as ScreeningRow[]), error: error ? error.message : null })
    })
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` captures every field of q
  }, [key])

  const loading = result.key !== key
  return { screenings: loading ? [] : result.screenings, loading, error: loading ? null : result.error }
}

/**
 * Screenings whose start falls inside the local-time week beginning at `monday`
 * (a UTC-midnight day stamp). The range is converted to local midnight so
 * late shows land on the evening they happen for the viewer.
 */
export function useScreeningsForWeek(monday: Date, theaters?: string[], formats?: string[], era?: Era) {
  return useScreenings({
    from: localMidnightIso(monday),
    to: localMidnightIso(addDays(monday, 7)),
    theaters,
    formats,
    era,
  })
}
