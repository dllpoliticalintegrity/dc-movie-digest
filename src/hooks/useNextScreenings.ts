import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import type { ScreeningRow } from '@/lib/supabase-types'

/** The next `n` screenings at one theater, for the map's popups. */
export function useNextScreenings(theater: string, n = 4) {
  const [result, setResult] = useState<{ theater: string; rows: ScreeningRow[] } | null>(null)
  useEffect(() => {
    let cancelled = false
    supabase.from('screenings').select('*')
      .eq('theater', theater)
      .gte('start_at', new Date().toISOString())
      .order('start_at', { ascending: true })
      .limit(n)
      .then(({ data }) => { if (!cancelled) setResult({ theater, rows: (data ?? []) as ScreeningRow[] }) })
    return () => { cancelled = true }
  }, [theater, n])
  const loading = result?.theater !== theater
  return { screenings: loading ? [] : result!.rows, loading }
}
