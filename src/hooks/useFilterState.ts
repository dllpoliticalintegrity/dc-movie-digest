import { useSearchParams } from 'react-router-dom'
import { useCallback, useMemo } from 'react'
import { THEATERS } from '@/lib/theaters'
import { isFormat } from '@/lib/formats'
import { isEra, type Era } from '@/lib/era'

const STORAGE_KEY = 'dcmd.theaters'
const known = new Set(THEATERS.map(t => t.slug))

function readSaved(): string[] | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const list = JSON.parse(raw)
    return Array.isArray(list) ? list.filter((s: unknown): s is string => typeof s === 'string' && known.has(s)) : null
  } catch { return null }
}

function save(list: string[] | null) {
  try {
    if (list === null) window.localStorage.removeItem(STORAGE_KEY)
    else window.localStorage.setItem(STORAGE_KEY, JSON.stringify(list))
  } catch { /* private mode etc. */ }
}

export type View = 'films' | 'list'

/**
 * Filter state lives in the query string so every view is linkable:
 *   ?theaters=afi-silver,suns-cinema   only these theaters (absent = all)
 *   ?formats=35mm,70mm                 only these projection formats
 *   ?era=rerelease                     rereleases (older films) or ?era=new for new releases
 *   ?view=list                         flat chronological list instead of grouped by film
 * The theater selection is also remembered in localStorage and applied when a
 * URL carries no `theaters` parameter, like a "my theaters" preference.
 */
export function useFilterState() {
  const [params, setParams] = useSearchParams()

  const theaters = useMemo<string[] | null>(() => {
    const raw = params.get('theaters')
    if (raw === null) return readSaved()
    if (raw === '') return null
    const list = raw.split(',').filter(s => known.has(s))
    return list.length > 0 ? list : null
  }, [params])

  const formats = useMemo(() => (params.get('formats') ?? '').split(',').filter(isFormat), [params])
  const view: View = params.get('view') === 'list' ? 'list' : 'films'
  const eraParam = params.get('era')
  const era: Era = isEra(eraParam) ? eraParam : 'all'

  const setTheaters = useCallback((list: string[] | null) => {
    save(list)
    setParams(prev => {
      const next = new URLSearchParams(prev)
      if (list === null) next.set('theaters', '')   // explicit "all" beats the saved preference
      else next.set('theaters', list.join(','))
      return next
    })
  }, [setParams])

  const toggleTheater = useCallback((slug: string) => {
    const current = theaters ?? THEATERS.map(t => t.slug)
    const set = new Set(current)
    if (set.has(slug)) set.delete(slug); else set.add(slug)
    const list = THEATERS.map(t => t.slug).filter(s => set.has(s))
    setTheaters(list.length === THEATERS.length ? null : list)
  }, [theaters, setTheaters])

  const toggleFormat = useCallback((f: string) => {
    setParams(prev => {
      const next = new URLSearchParams(prev)
      const curr = new Set((next.get('formats') ?? '').split(',').filter(Boolean))
      if (curr.has(f)) curr.delete(f); else curr.add(f)
      const value = Array.from(curr).join(',')
      if (value) next.set('formats', value); else next.delete('formats')
      return next
    })
  }, [setParams])

  const setEra = useCallback((e: Era) => {
    setParams(prev => {
      const next = new URLSearchParams(prev)
      if (e === 'all') next.delete('era'); else next.set('era', e)
      return next
    })
  }, [setParams])

  const setView = useCallback((v: View) => {
    setParams(prev => {
      const next = new URLSearchParams(prev)
      if (v === 'films') next.delete('view'); else next.set('view', v)
      return next
    })
  }, [setParams])

  const clear = useCallback(() => {
    save(null)
    setParams(prev => {
      const next = new URLSearchParams(prev)
      next.delete('theaters'); next.delete('formats'); next.delete('era')
      return next
    })
  }, [setParams])

  const hasFilters = theaters !== null || formats.length > 0 || era !== 'all'
  return { theaters, formats, era, view, hasFilters, setTheaters, toggleTheater, toggleFormat, setEra, setView, clear }
}
