import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import type { ScreeningRow } from '@/lib/supabase-types'
import { theaterBySlug } from '@/lib/theaters'
import { formatLabel } from '@/lib/formats'
import { filmTitle } from '@/lib/films'

export function ScreeningDetailModal({ screening, onClose }: { screening: ScreeningRow | null; onClose: () => void }) {
  useEffect(() => {
    if (!screening) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [screening, onClose])

  if (!screening) return null
  const theater = theaterBySlug(screening.theater)
  const start = new Date(screening.start_at)
  const dateline = start.toLocaleString('en-US', { weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' })
  const facts = [
    screening.director ? `dir. ${screening.director}` : null,
    screening.runtime_min ? `${screening.runtime_min} min` : null,
    formatLabel(screening.format),
    screening.cost_text,
  ].filter(Boolean).join(' · ')

  return (
    <div
      data-testid="modal-backdrop"
      onClick={onClose}
      className="fixed inset-0 z-40 bg-black/70 flex items-start justify-center p-4 sm:p-8 overflow-y-auto"
    >
      <div
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
        className="bg-card border-2 border-marquee shadow-[0_12px_40px_rgba(0,0,0,0.7)] max-w-2xl w-full p-6 mt-12 relative"
      >
        <button onClick={onClose} aria-label="close" className="absolute top-2 right-3 font-mono text-2xl text-muted hover:text-marquee">×</button>

        {screening.series && <div className="font-mono text-[10px] uppercase tracking-widest text-marquee">{screening.series}</div>}
        <h2 className="font-serif text-2xl font-bold text-cream pr-8">{filmTitle(screening)}</h2>
        {facts && <div className="font-mono text-xs text-muted mt-1">{facts}</div>}
        <div className="font-mono text-xs text-cream mt-3 tracking-wider">{dateline}</div>
        {theater && (
          <div className="font-mono text-xs text-muted mt-1">
            <Link to={`/theaters/${theater.slug}`} className="underline hover:text-marquee">{theater.name}</Link>
            {' · '}{theater.address}
          </div>
        )}
        {screening.description && <p className="font-serif text-base mt-4 leading-relaxed text-cream/90">{screening.description}</p>}

        <div className="mt-6 pt-4 border-t border-line flex items-baseline gap-4 font-mono text-xs">
          {screening.url ? (
            <a href={screening.url} target="_blank" rel="noreferrer" className="underline text-marquee hover:text-cream">Tickets & details →</a>
          ) : theater ? (
            <a href={theater.url} target="_blank" rel="noreferrer" className="underline text-marquee hover:text-cream">Theater website →</a>
          ) : null}
          <Link to={`/screening/${screening.id}`} className="text-muted underline hover:text-cream">permalink</Link>
        </div>
      </div>
    </div>
  )
}
