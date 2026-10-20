import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import type { ScreeningRow } from '@/lib/supabase-types'
import { addDays, localMidnightIso } from '@/lib/dates'
import { eraYearBounds, type Era } from '@/lib/era'
import { multiplexSpecialsFilter, type MultiplexMode } from '@/lib/theaters'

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
  /** at the first-run chains (AMC, Regal, LOOK, Angelika), list only special screenings (default) or every showtime */
  multiplex?: MultiplexMode
  /** only films for kids (the database's computed `kids` column), first-run releases at the chains included */
  kids?: boolean
}

type Result = { key: string; screenings: ScreeningRow[]; error: string | null }

/** Supabase caps a response at 1,000 rows, and a month of multiplex listings runs past that. */
const PAGE_SIZE = 1000
const MAX_ROWS = 20000

async function fetchAllScreenings(q: ScreeningQuery, era: Era): Promise<ScreeningRow[]> {
  const { minYear, maxYear } = eraYearBounds(era)
  // Kids films include new releases, so the chains list every kids showtime, not just their reruns.
  const specials = q.multiplex === 'all' || q.kids ? null : multiplexSpecialsFilter(q.theaters)
  const out: ScreeningRow[] = []
  for (let from = 0; from < MAX_ROWS; from += PAGE_SIZE) {
    let query = supabase.from('screenings').select('*')
      .gte('start_at', q.from)
      .lt('start_at', q.to)
      .order('start_at', { ascending: true })
      .order('id', { ascending: true })   // a stable order so pages never overlap
      .range(from, from + PAGE_SIZE - 1)
    if (q.theaters) query = query.in('theater', q.theaters)
    if (q.formats && q.formats.length > 0) query = query.in('format', q.formats)
    if (minYear !== undefined) query = query.gte('film_year', minYear)   // null years drop out of both buckets
    if (maxYear !== undefined) query = query.lte('film_year', maxYear)
    if (specials) query = query.or(specials)
    if (q.kids) query = query.eq('kids', true)
    const { data, error } = await query
    if (error) throw new Error(error.message)
    const rows = (data ?? []) as ScreeningRow[]
    out.push(...rows)
    if (rows.length < PAGE_SIZE) break
  }
  return out
}

export function useScreenings(q: ScreeningQuery) {
  const theatersKey = q.theaters?.join(',') ?? '*'
  const formatsKey = q.formats?.join(',') ?? ''
  const era = q.era ?? 'all'
  const multiplex = q.multiplex ?? 'specials'
  const key = `${q.from}|${q.to}|${theatersKey}|${formatsKey}|${era}|${multiplex}|${q.kids ? 'kids' : ''}`
  // The result remembers which query it answers; a different key means "loading".
  const [result, setResult] = useState<Result>({ key: '', screenings: [], error: null })

  useEffect(() => {
    let cancelled = false
    fetchAllScreenings(q, era).then(
      rows => { if (!cancelled) setResult({ key, screenings: rows, error: null }) },
      (e: Error) => { if (!cancelled) setResult({ key, screenings: [], error: e.message }) },
    )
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
export function useScreeningsForWeek(monday: Date, theaters?: string[], formats?: string[], era?: Era, multiplex?: MultiplexMode, kids?: boolean) {
  return useScreenings({
    from: localMidnightIso(monday),
    to: localMidnightIso(addDays(monday, 7)),
    theaters,
    formats,
    era,
    multiplex,
    kids,
  })
}
