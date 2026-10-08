import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { localMidnightIso, todayStamp } from '@/lib/dates'

export type Stats = { upcoming: number; theaters: number; addedToday: number }

/** Freshness line for the listings page: upcoming showtimes, theaters with listings, rows added today. */
export function useStats() {
  const [stats, setStats] = useState<Stats | null>(null)
  useEffect(() => {
    let cancelled = false
    const now = new Date().toISOString()
    const midnight = localMidnightIso(todayStamp())
    Promise.all([
      supabase.from('screenings').select('theater').gte('start_at', now).limit(5000),
      supabase.from('screenings').select('id', { count: 'exact', head: true }).gte('start_at', now).gte('created_at', midnight),
    ]).then(([up, added]) => {
      if (cancelled || up.error) return
      const rows = (up.data ?? []) as { theater: string }[]
      setStats({ upcoming: rows.length, theaters: new Set(rows.map(r => r.theater)).size, addedToday: added.count ?? 0 })
    })
    return () => { cancelled = true }
  }, [])
  return stats
}
