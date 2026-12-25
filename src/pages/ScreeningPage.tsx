import { useParams, Link } from 'react-router-dom'
import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { Page } from '@/components/layout/Page'
import { EmptyState } from '@/components/layout/EmptyState'
import type { ScreeningRow } from '@/lib/supabase-types'
import { theaterBySlug } from '@/lib/theaters'
import { formatLabel } from '@/lib/formats'
import { filmTitle } from '@/lib/films'
import { filmPath, splitTitle } from '@/lib/filmPages'
import { formatDateline } from '@/lib/dates'
import { screeningMeta } from '@/lib/seo'
import { REGISTRY } from '@/lib/seoRegistry'

export function ScreeningPage() {
  const { id } = useParams()
  // The result remembers which id it answers; a different id means "loading".
  const [result, setResult] = useState<{ id: string; s: ScreeningRow | null; error: string | null }>({ id: '', s: null, error: null })

  useEffect(() => {
    if (!id) return
    let cancelled = false
    supabase.from('screenings').select('*').eq('id', id).maybeSingle().then(res => {
      if (cancelled) return
      setResult({ id, s: res.error ? null : (res.data as ScreeningRow | null), error: res.error ? res.error.message : null })
    })
    return () => { cancelled = true }
  }, [id])

  const loading = result.id !== id
  const { s, error } = result
  if (loading) return <Page><div className="font-mono text-sm text-muted">Loading…</div></Page>
  if (error || !s) return <Page><EmptyState message="NOT FOUND" hint="Screening missing or unavailable." /></Page>

  const film = filmPath([s])
  const theater = theaterBySlug(s.theater)
  const facts = [s.director ? `dir. ${s.director}` : null, s.runtime_min ? `${s.runtime_min} min` : null, formatLabel(s.format), s.cost_text].filter(Boolean).join(' · ')
  return (
    <Page title={screeningMeta(s, REGISTRY).title}>
      <Link to="/" className="font-mono text-xs underline text-muted hover:text-marquee max-sm:inline-flex max-sm:min-h-11 max-sm:items-center max-sm:text-sm">← listings</Link>
      {s.series && <div className="font-mono text-[10px] uppercase tracking-widest text-marquee mt-4">{s.series}</div>}
      <h1 className="font-serif text-3xl font-bold text-cream max-sm:font-display max-sm:font-normal max-sm:leading-tight max-sm:tracking-wide mt-1">{filmTitle(s)}</h1>
      {facts && <div className="font-mono text-xs text-muted mt-1">{facts}</div>}
      <div className="font-mono text-sm text-cream mt-3 max-sm:font-display max-sm:text-xl max-sm:tracking-wide max-sm:text-marquee">
        {formatDateline(s.start_at)}
      </div>
      {theater && (
        <div className="font-mono text-xs text-muted mt-1 max-sm:mt-2 max-sm:text-sm max-sm:leading-relaxed">
          <Link to={`/theaters/${theater.slug}`} className="underline hover:text-marquee">{theater.name}</Link> · {theater.address}
        </div>
      )}
      {s.description && <p className="font-serif text-base mt-4 leading-relaxed text-cream/90">{s.description}</p>}
      {(s.url || theater) && (
        <a href={s.url ?? theater!.url} target="_blank" rel="noreferrer" className="font-mono text-xs underline text-marquee mt-6 inline-block max-sm:flex max-sm:min-h-12 max-sm:items-center max-sm:justify-center max-sm:bg-marquee max-sm:text-base max-sm:font-semibold max-sm:text-screen max-sm:no-underline">
          {s.url ? 'Tickets & details →' : 'Theater website →'}
        </a>
      )}
      {film && (
        <div className="mt-4 font-mono text-xs max-sm:mt-2 max-sm:text-sm">
          <Link to={film} className="underline text-muted hover:text-marquee max-sm:inline-flex max-sm:min-h-11 max-sm:items-center">All showtimes for {splitTitle(s.title).title} →</Link>
        </div>
      )}
    </Page>
  )
}
