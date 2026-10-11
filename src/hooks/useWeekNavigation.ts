import { useCallback, useEffect, useMemo } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { addDays, isoDateString, startOfIsoWeek, todayStamp } from '@/lib/dates'

function parseWeek(s?: string): Date {
  const thisWeek = startOfIsoWeek(todayStamp())
  if (!s) return thisWeek
  const d = new Date(s + 'T00:00:00Z')
  return isNaN(d.getTime()) ? thisWeek : startOfIsoWeek(d)
}

/**
 * The week in view comes from the URL (`{base}/:isoDate`; `{home}`, by
 * default `{base}`, = this week); prev / next / today / pick-a-date navigate,
 * keeping the query string (filters). Arrow keys page through weeks unless
 * `paused`.
 */
export function useWeekNavigation(base: string, paused: boolean, home: string = base) {
  const { isoDate } = useParams()
  const nav = useNavigate()
  const { search } = useLocation()
  const weekStart = useMemo(() => parseWeek(isoDate), [isoDate])
  const thisWeek = isoDateString(startOfIsoWeek(todayStamp()))
  const isCurrentWeek = isoDateString(weekStart) === thisWeek

  const goToWeek = useCallback((target: Date) => {
    const iso = isoDateString(target)
    nav({ pathname: iso === thisWeek ? home : `${base}/${iso}`, search })
    window.scrollTo({ top: 0 })
  }, [nav, thisWeek, search, base, home])
  const goPrev = useCallback(() => goToWeek(addDays(weekStart, -7)), [goToWeek, weekStart])
  const goNext = useCallback(() => goToWeek(addDays(weekStart, 7)), [goToWeek, weekStart])
  const goToday = useCallback(() => goToWeek(startOfIsoWeek(todayStamp())), [goToWeek])
  const goToDate = useCallback((day: Date) => goToWeek(startOfIsoWeek(day)), [goToWeek])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (paused || e.metaKey || e.ctrlKey || e.altKey) return
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      if (e.key === 'ArrowLeft') goPrev()
      if (e.key === 'ArrowRight') goNext()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [goPrev, goNext, paused])

  const pagerProps = { weekStart, isCurrentWeek, onPrev: goPrev, onNext: goNext, onToday: goToday, onPickDate: goToDate }
  return { weekStart, isCurrentWeek, search, pagerProps }
}
