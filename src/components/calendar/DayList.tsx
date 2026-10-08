import { useMemo } from 'react'
import type { ScreeningRow } from '@/lib/supabase-types'
import { groupByFilm } from '@/lib/films'
import { FilmRow } from './FilmRow'
import { ScreeningLine } from './ScreeningLine'
import type { View } from '@/hooks/useFilterState'

/** The screenings of one day, grouped by film or as a flat chronological list. */
export function DayList({ screenings, view, onSelect, showTheater = true }: {
  screenings: ScreeningRow[]; view: View; onSelect: (s: ScreeningRow) => void; showTheater?: boolean
}) {
  const films = useMemo(() => (view === 'films' ? groupByFilm(screenings) : []), [screenings, view])
  if (view === 'list') {
    return <ul>{screenings.map(s => <ScreeningLine key={s.id} s={s} onClick={() => onSelect(s)} showTheater={showTheater} />)}</ul>
  }
  return <ul className="divide-y divide-dashed divide-line">{films.map(f => <FilmRow key={f.key} film={f} onSelect={onSelect} showTheater={showTheater} />)}</ul>
}
