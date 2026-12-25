import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Page } from '@/components/layout/Page'
import { EmptyState } from '@/components/layout/EmptyState'
import { Showtimes } from '@/components/calendar/Showtimes'
import { ScreeningDetailModal } from '@/components/calendar/ScreeningDetailModal'
import { PosterArt } from '@/components/posters/PosterArt'
import { useFilm } from '@/hooks/useFilm'
import type { ScreeningRow } from '@/lib/supabase-types'
import { filmFacts, filmRun, shortDay, splitTitle, type Film } from '@/lib/filmPages'
import { formatDayLong, formatTime } from '@/lib/dates'
import { groupByDay } from '@/lib/films'
import { filmMeta } from '@/lib/seo'
import { REGISTRY } from '@/lib/seoRegistry'
import { theaterBySlug, theaterName } from '@/lib/theaters'

const SECTION = 'font-mono text-[10px] uppercase tracking-widest text-marquee border-b border-line pb-1 mt-8 max-sm:font-display max-sm:text-xl max-sm:normal-case max-sm:tracking-wide'
/** Days of showtimes shown before the rest are asked for. */
const DAYS_SHOWN = 7
/** Theaters listed before the rest are asked for: a blockbuster plays at all of them. */
const THEATERS_SHOWN = 6

const versionNote = (s: ScreeningRow) => splitTitle(s.title).note

/** One film: what it is, and every upcoming showtime around DC (`/films/dune-part-three-2026`). */
export function FilmPage() {
  const { slug = '' } = useParams()
  const { film, loading, error } = useFilm(slug)
  if (loading) return <Page><div role="status" className="font-mono text-sm text-muted min-h-screen">Loading…</div></Page>
  if (error) return <Page><div className="font-mono text-xs text-reel py-4">Could not load this film: {error}</div></Page>
  if (!film) {
    return (
      <Page>
        <EmptyState message="NOT SHOWING" hint="No showtimes for a film by that name in the last month or coming up." />
        <div className="text-center"><Link to="/" className="font-mono text-xs underline text-marquee max-sm:inline-flex max-sm:min-h-11 max-sm:items-center max-sm:text-sm">See what is playing this week</Link></div>
      </Page>
    )
  }
  return <FilmDetails key={slug} film={film} />
}

function FilmDetails({ film }: { film: Film<ScreeningRow> }) {
  const facts = useMemo(() => filmFacts(film), [film])
  const byDay = useMemo(() => groupByDay(facts.upcoming), [facts])
  const [open, setOpen] = useState<ScreeningRow | null>(null)
  const [allDays, setAllDays] = useState(false)
  const [allTheaters, setAllTheaters] = useState(false)

  const days = Object.keys(byDay).sort()
  const shownDays = allDays || days.length <= DAYS_SHOWN + 1 ? days : days.slice(0, DAYS_SHOWN)
  const theaters = allTheaters || facts.theaters.length <= THEATERS_SHOWN + 1 ? facts.theaters : facts.theaters.slice(0, THEATERS_SHOWN)
  const line = [facts.director ? `dir. ${facts.director}` : null, facts.runtime_min ? `${facts.runtime_min} min` : null, ...facts.formats].filter(Boolean).join(' · ')
  const poster = { key: film.slug ?? film.title, title: film.title, film_year: film.film_year, director: facts.director, runtime_min: facts.runtime_min, showtimes: film.rows }
  const more = 'mt-3 font-mono text-xs text-marquee underline hover:text-cream max-sm:flex max-sm:min-h-12 max-sm:w-full max-sm:items-center max-sm:justify-center max-sm:border max-sm:border-marquee max-sm:text-sm max-sm:no-underline'

  return (
    <Page title={filmMeta(film, facts, REGISTRY).title}>
      <Link to="/" className="font-mono text-xs underline text-muted hover:text-marquee max-sm:inline-flex max-sm:min-h-11 max-sm:items-center max-sm:text-sm">← all films</Link>
      <div className="mt-3 flex gap-6 max-sm:mt-1 max-sm:gap-4">
        <div className="w-48 shrink-0 max-sm:w-28"><PosterArt film={poster} className="border border-line" /></div>
        <div className="min-w-0">
          <h1 className="font-serif text-3xl font-bold text-cream max-sm:font-display max-sm:text-[1.7rem] max-sm:font-normal max-sm:leading-tight max-sm:tracking-wide">
            {film.title}{film.film_year && <span className="font-normal text-muted"> ({film.film_year})</span>}
          </h1>
          {line && <div className="font-mono text-xs text-muted mt-2 leading-relaxed">{line}</div>}
          <div className="font-mono text-sm text-marquee mt-3 max-sm:text-xs max-sm:leading-relaxed">{filmRun(film, facts)}</div>
          {facts.description && <p className="font-serif text-base mt-4 leading-relaxed text-cream/90 max-sm:hidden">{facts.description}</p>}
        </div>
      </div>
      {facts.description && <p className="sm:hidden font-serif text-base mt-4 leading-relaxed text-cream/90">{facts.description}</p>}

      {theaters.length > 0 && (
        <section>
          <h2 className={SECTION}>Where it&apos;s playing</h2>
          <ul className="divide-y divide-dashed divide-line">
            {theaters.map(({ slug, count }) => {
              const next = facts.upcoming.find(s => s.theater === slug)!
              return (
                <li key={slug} className="relative flex items-baseline justify-between gap-3 py-2 max-sm:min-h-14 max-sm:flex-col max-sm:justify-center max-sm:gap-0.5">
                  {theaterBySlug(slug)
                    ? <Link to={`/theaters/${slug}`} className="font-serif text-base text-cream hover:text-marquee max-sm:after:absolute max-sm:after:inset-0">{theaterName(slug, false)}</Link>
                    : <span className="font-serif text-base text-cream">{slug}</span>}
                  <span className="font-mono text-[11px] text-muted shrink-0 max-sm:text-xs">
                    {count} showtime{count === 1 ? '' : 's'} · next {shortDay(next.start_at)}, {formatTime(next.start_at)}
                  </span>
                </li>
              )
            })}
          </ul>
          {theaters.length < facts.theaters.length && (
            <button type="button" onClick={() => setAllTheaters(true)} className={more}>{facts.theaters.length - theaters.length} more theaters</button>
          )}
        </section>
      )}

      {days.length > 0 && (
        <section>
          <h2 className={SECTION}>Showtimes</h2>
          <ol className="divide-y divide-line">
            {shownDays.map(key => (
              <li key={key} data-testid={`day-${key}`} className="py-3 max-sm:py-5">
                <h3 className="font-mono text-xs uppercase tracking-widest text-muted mb-2 max-sm:mb-3 max-sm:font-display max-sm:text-lg max-sm:normal-case max-sm:tracking-wide max-sm:text-cream">{formatDayLong(new Date(`${key}T00:00:00Z`))}</h3>
                <Showtimes showtimes={byDay[key]} onSelect={setOpen} fold note={versionNote} />
              </li>
            ))}
          </ol>
          {shownDays.length < days.length && (
            <button type="button" onClick={() => setAllDays(true)} className={more}>
              {days.length - shownDays.length} more days, through {shortDay(facts.upcoming[facts.upcoming.length - 1].start_at)}
            </button>
          )}
        </section>
      )}
      <ScreeningDetailModal screening={open} onClose={() => setOpen(null)} />
    </Page>
  )
}
