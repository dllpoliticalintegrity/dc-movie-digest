import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { localMidnightIso, todayStamp } from '@/lib/dates'
import { THEATERS } from '@/lib/theaters'

export type Stats = { upcoming: number; theaters: number; addedToday: number }

/** Freshness line for the listings pages: upcoming showtimes, theaters covered, rows added today. */
export function useStats() {
  const [stats, setStats] = useState<Stats | null>(null)
  useEffect(() => {
    let cancelled = false
    const now = new Date().toISOString()
    const midnight = localMidnightIso(todayStamp())
    Promise.all([
      supabase.from('screenings').select('id', { count: 'exact', head: true }).gte('start_at', now),
      supabase.from('screenings').select('id', { count: 'exact', head: true }).gte('start_at', now).gte('created_at', midnight),
    ]).then(([up, added]) => {
      if (cancelled || up.error) return
      setStats({ upcoming: up.count ?? 0, theaters: THEATERS.length, addedToday: added.count ?? 0 })
    })
    return () => { cancelled = true }
  }, [])
  return stats
}
