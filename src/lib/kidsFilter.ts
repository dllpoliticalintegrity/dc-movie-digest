import { useEffect, useState } from 'react'

let probe: Promise<boolean> | null = null

/**
 * Whether the database has the `kids` column (supabase/migrations/20261020120000_kids.sql),
 * asked once per page load. Until it does, the "kids" toggle stays hidden, so the
 * site never sends a filter the database would reject. The client is loaded
 * lazily so that any failure, including a missing configuration, reads as "no".
 */
export function kidsFilterAvailable(): Promise<boolean> {
  // One whole row, checked for the column: asking for `kids` by name would answer
  // 400 until the migration lands, and every visitor's console would show it.
  probe ??= import('@/lib/supabase')
    .then(({ supabase }) => supabase.from('screenings').select('*').limit(1))
    .then(({ data, error }) => !error && Array.isArray(data) && data.length > 0 && 'kids' in data[0], () => false)
  return probe
}

/** Test hook: forget the cached answer. */
export function resetKidsFilterProbe(): void {
  probe = null
}

export function useKidsFilterAvailable(): boolean {
  const [available, setAvailable] = useState(false)
  useEffect(() => {
    let live = true
    kidsFilterAvailable().then(ok => { if (live) setAvailable(ok) })
    return () => { live = false }
  }, [])
  return available
}
