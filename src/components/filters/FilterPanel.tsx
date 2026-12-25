import { useCallback, useState } from 'react'
import { SlidersHorizontal } from 'lucide-react'
import { Dialog } from '@/components/layout/Dialog'
import { useIsPhone } from '@/hooks/useIsPhone'
import { AREAS, MULTIPLEX_CHAINS, MULTIPLEX_SLUGS, NO_CHAIN_SLUGS, THEATERS, isNoChainSelection, type MultiplexMode } from '@/lib/theaters'
import { FORMATS, formatLabel } from '@/lib/formats'
import type { View } from '@/hooks/useFilterState'
import { ERAS, ERA_LABELS, type Era } from '@/lib/era'

export interface FilterPanelProps {
  theaters: string[] | null
  formats: string[]
  era: Era
  view: View
  onToggleTheater: (slug: string) => void
  onSetTheaters: (list: string[] | null) => void
  onToggleFormat: (f: string) => void
  onSetEra: (e: Era) => void
  onSetView: (v: View) => void
  onClear: () => void
  /** only films for kids; the toggle is hidden when onSetKids is absent */
  kids?: boolean
  onSetKids?: (on: boolean) => void
  /** show the by-film / by-time switch (the month grid has no such modes) */
  viewSwitch?: boolean
  /** first-run chains (AMC, Regal, LOOK, Angelika): special screenings only, or every showtime (switch hidden when absent) */
  multiplex?: MultiplexMode
  onSetMultiplex?: (m: MultiplexMode) => void
}

/**
 * Which theaters' listings to show (remembered), formats, and the view
 * mode. The full set folds out in the page, or on phones rises as a sheet
 * behind a row of the filters used most.
 */
export function FilterPanel(p: FilterPanelProps) {
  const [open, setOpen] = useState(false)
  const phone = useIsPhone()
  const close = useCallback(() => setOpen(false), [])
  const selected = new Set(p.theaters ?? THEATERS.map(t => t.slug))
  const summary = p.theaters === null ? 'all theaters'
    : isNoChainSelection(p.theaters) ? 'all but the first-run chains'
    : `${p.theaters.length} of ${THEATERS.length} theaters`
  const fmtSummary = p.formats.length > 0 ? ` · ${p.formats.map(formatLabel).join(', ')}` : ''
  const eraSummary = p.era !== 'all' ? ` · ${ERA_LABELS[p.era]}` : ''
  const multiplexSummary = p.multiplex === 'all' ? ' · every multiplex showtime' : ''
  const kidsSummary = p.kids ? ' · kids' : ''
  // the kids filter lists every kids showtime at the chains, so the switch has nothing to do then
  const showMultiplex = p.onSetMultiplex !== undefined && MULTIPLEX_SLUGS.length > 0 && !p.kids

  const hasFilters = p.theaters !== null || p.formats.length > 0 || p.era !== 'all' || p.multiplex === 'all' || p.kids === true

  const options = (
    <>
      <div className="flex gap-3 max-sm:flex-wrap max-sm:items-center">
        {phone && <h3 className="basis-full text-base text-cream">Theaters</h3>}
        <button onClick={() => p.onSetTheaters(null)} className="underline text-muted hover:text-marquee max-sm:min-h-11 max-sm:px-1 max-sm:text-sm max-sm:text-cream max-sm:first-letter:uppercase">all</button>
        {MULTIPLEX_SLUGS.length > 0 && (
          <button onClick={() => p.onSetTheaters(NO_CHAIN_SLUGS)} className="underline text-muted hover:text-marquee max-sm:min-h-11 max-sm:px-1 max-sm:text-sm max-sm:text-cream max-sm:first-letter:uppercase">no chains</button>
        )}
        <button onClick={() => p.onSetTheaters([])} className="underline text-muted hover:text-marquee max-sm:min-h-11 max-sm:px-1 max-sm:text-sm max-sm:text-cream max-sm:first-letter:uppercase">none</button>
        <span className="text-muted/70 max-sm:basis-full max-sm:text-muted">{phone ? 'Your choice is remembered on this device.' : '— your choice is remembered on this device'}</span>
      </div>
      {showMultiplex && (
        <div>
          <div className="text-[10px] uppercase tracking-widest text-muted mb-1 max-sm:mb-2 max-sm:text-sm max-sm:normal-case max-sm:tracking-normal">{`First-run chains (${MULTIPLEX_CHAINS.join(', ')})`}</div>
          <div className="flex flex-wrap items-center gap-1.5 max-sm:gap-2" role="group" aria-label="multiplex showtimes">
            {(['specials', 'all'] as MultiplexMode[]).map(m => (
              <button
                key={m}
                onClick={() => p.onSetMultiplex?.(m)}
                aria-pressed={(p.multiplex ?? 'specials') === m}
                className={`px-2 py-0.5 border max-sm:min-h-11 max-sm:px-3 max-sm:text-sm max-sm:first-letter:uppercase ${(p.multiplex ?? 'specials') === m ? 'border-marquee text-marquee' : 'border-line text-muted hover:text-cream'}`}
              >
                {m === 'specials' ? 'special screenings' : 'every showtime'}
              </button>
            ))}
            <span className="text-[10px] text-muted/70 max-sm:text-xs max-sm:leading-relaxed max-sm:text-muted">
              special = re-releases, Fathom events, repertory bookings and film prints
            </span>
          </div>
        </div>
      )}
      <div className="text-[10px] text-muted/70 max-sm:text-xs max-sm:leading-relaxed max-sm:text-muted">
        "New releases" are films from this year or last; "rereleases" are older. Films with no known year appear only under "all".
      </div>
      {AREAS.map(area => {
        const list = THEATERS.filter(t => t.area === area.slug)
        if (list.length === 0) return null
        return (
          <div key={area.slug}>
            <div className="text-[10px] uppercase tracking-widest text-muted mb-1 max-sm:mb-2 max-sm:text-sm max-sm:normal-case max-sm:tracking-normal">{area.name}</div>
            <div className="flex flex-wrap gap-1.5 max-sm:gap-2">
              {list.map(t => {
                const on = selected.has(t.slug)
                return (
                  <button
                    key={t.slug}
                    onClick={() => p.onToggleTheater(t.slug)}
                    aria-pressed={on}
                    className={`px-2 py-0.5 border max-sm:min-h-11 max-sm:px-3 max-sm:text-sm max-sm:first-letter:uppercase ${on ? 'border-marquee text-marquee' : 'border-line text-muted hover:text-cream'}`}
                  >
                    {t.short_name}
                  </button>
                )
              })}
            </div>
          </div>
        )
      })}
      <div className="max-sm:order-first">
        <div className="text-[10px] uppercase tracking-widest text-muted mb-1 max-sm:mb-2 max-sm:text-sm max-sm:normal-case max-sm:tracking-normal">Format</div>
        <div className="flex flex-wrap gap-1.5 max-sm:gap-2">
          {FORMATS.map(f => {
            const on = p.formats.includes(f)
            return (
              <button
                key={f}
                onClick={() => p.onToggleFormat(f)}
                aria-pressed={on}
                className={`px-2 py-0.5 border max-sm:min-h-11 max-sm:px-3 max-sm:text-sm max-sm:first-letter:uppercase ${on ? 'border-reel text-reel' : 'border-line text-muted hover:text-cream'}`}
              >
                {formatLabel(f)}
              </button>
            )
          })}
        </div>
      </div>
    </>
  )

  if (phone) {
    const chip = (on: boolean) => `min-h-11 shrink-0 whitespace-nowrap border px-3 text-sm first-letter:uppercase ${on ? 'border-marquee bg-marquee font-semibold text-screen' : 'border-line bg-card text-cream'}`
    return (
      <div className="font-mono">
        <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
          <button onClick={() => setOpen(true)} aria-haspopup="dialog" className={`${chip(false)} flex items-center gap-2 !border-marquee text-marquee`}>
            <SlidersHorizontal size={16} aria-hidden /> Filters
          </button>
          <div className="flex gap-2" role="group" aria-label="era">
            {ERAS.map(e => (
              <button key={e} onClick={() => p.onSetEra(e)} aria-pressed={p.era === e} className={chip(p.era === e)}>
                {e === 'all' ? 'all' : ERA_LABELS[e]}
              </button>
            ))}
          </div>
          {p.onSetKids && <button onClick={() => p.onSetKids?.(!p.kids)} aria-pressed={p.kids === true} className={chip(p.kids === true)}>kids</button>}
        </div>
        {hasFilters && (
          <div className="mt-1 flex items-center gap-3 text-xs text-muted">
            <span>{summary}{fmtSummary}{eraSummary}{kidsSummary}{multiplexSummary}</span>
            <button onClick={p.onClear} className="ml-auto min-h-11 pl-3 text-sm text-marquee underline first-letter:uppercase">clear</button>
          </div>
        )}
        {p.viewSwitch !== false && (
          <div className="mt-2 grid grid-cols-2 border border-line text-sm" role="group" aria-label="view">
            {(['films', 'list'] as View[]).map(v => (
              <button key={v} onClick={() => p.onSetView(v)} aria-pressed={p.view === v} className={`min-h-11 first-letter:uppercase ${p.view === v ? 'bg-line text-marquee' : 'text-muted'}`}>
                {v === 'films' ? 'by film' : 'by time'}
              </button>
            ))}
          </div>
        )}
        {open && (
          <Dialog
            labelledBy="filters-title"
            onClose={close}
            testId="filters-backdrop"
            footer={
              <div className="flex gap-3 font-mono">
                {hasFilters && <button onClick={p.onClear} className="min-h-12 flex-1 border border-line text-base text-cream">Clear all</button>}
                <button onClick={close} className="min-h-12 flex-[2] bg-marquee text-base font-semibold text-screen active:bg-cream">Show films</button>
              </div>
            }
          >
            <h2 id="filters-title" className="font-display text-2xl tracking-wide text-marquee">Filters</h2>
            <div className="mt-3 flex flex-col gap-6 font-mono text-sm">{options}</div>
          </Dialog>
        )}
      </div>
    )
  }

  return (
    <div className="font-mono text-xs">
      <div className="flex items-center gap-3 flex-wrap">
        <button
          onClick={() => setOpen(o => !o)}
          aria-expanded={open}
          className="border border-line bg-card px-2 py-1 text-muted hover:border-marquee hover:text-marquee"
        >
          {open ? 'hide filters' : 'filters'}
        </button>
        <span className="text-muted">{summary}{fmtSummary}{eraSummary}{kidsSummary}{multiplexSummary}</span>
        {hasFilters && (
          <button onClick={p.onClear} className="underline text-muted hover:text-marquee">clear</button>
        )}
        <span className="ml-auto flex gap-1" role="group" aria-label="era">
          {ERAS.map(e => (
            <button
              key={e}
              onClick={() => p.onSetEra(e)}
              aria-pressed={p.era === e}
              className={`px-2 py-1 border ${p.era === e ? 'border-marquee text-marquee' : 'border-line text-muted hover:text-cream'}`}
            >
              {e === 'all' ? 'all' : ERA_LABELS[e]}
            </button>
          ))}
        </span>
        {p.onSetKids && (
          <button
            onClick={() => p.onSetKids?.(!p.kids)}
            aria-pressed={p.kids === true}
            title="Family films, G and PG animation, and kids' series, new releases at the chains included"
            className={`px-2 py-1 border ${p.kids ? 'border-marquee text-marquee' : 'border-line text-muted hover:text-cream'}`}
          >
            kids
          </button>
        )}
        {p.viewSwitch !== false && <span className="flex gap-1" role="group" aria-label="view">
          {(['films', 'list'] as View[]).map(v => (
            <button
              key={v}
              onClick={() => p.onSetView(v)}
              aria-pressed={p.view === v}
              className={`px-2 py-1 border ${p.view === v ? 'border-marquee text-marquee' : 'border-line text-muted hover:text-cream'}`}
            >
              {v === 'films' ? 'by film' : 'by time'}
            </button>
          ))}
        </span>}
      </div>

      {open && (
        <div className="mt-3 border border-line bg-card p-3 space-y-3">
          {options}
        </div>
      )}
    </div>
  )
}
