import { useState } from 'react'
import { AREAS, THEATERS } from '@/lib/theaters'
import { FORMATS, formatLabel } from '@/lib/formats'
import type { View } from '@/hooks/useFilterState'

export interface FilterPanelProps {
  theaters: string[] | null
  formats: string[]
  view: View
  onToggleTheater: (slug: string) => void
  onSetTheaters: (list: string[] | null) => void
  onToggleFormat: (f: string) => void
  onSetView: (v: View) => void
  onClear: () => void
}

/** Collapsible panel: which theaters' listings to show (remembered), formats, and the view mode. */
export function FilterPanel(p: FilterPanelProps) {
  const [open, setOpen] = useState(false)
  const selected = new Set(p.theaters ?? THEATERS.map(t => t.slug))
  const summary = p.theaters === null ? 'all theaters' : `${p.theaters.length} of ${THEATERS.length} theaters`
  const fmtSummary = p.formats.length > 0 ? ` · ${p.formats.map(formatLabel).join(', ')}` : ''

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
        <span className="text-muted">{summary}{fmtSummary}</span>
        {(p.theaters !== null || p.formats.length > 0) && (
          <button onClick={p.onClear} className="underline text-muted hover:text-marquee">clear</button>
        )}
        <span className="ml-auto flex gap-1" role="group" aria-label="view">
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
        </span>
      </div>

      {open && (
        <div className="mt-3 border border-line bg-card p-3 space-y-3">
          <div className="flex gap-3">
            <button onClick={() => p.onSetTheaters(null)} className="underline text-muted hover:text-marquee">all</button>
            <button onClick={() => p.onSetTheaters([])} className="underline text-muted hover:text-marquee">none</button>
            <span className="text-muted/70">— your choice is remembered on this device</span>
          </div>
          {AREAS.map(area => {
            const list = THEATERS.filter(t => t.area === area.slug)
            if (list.length === 0) return null
            return (
              <div key={area.slug}>
                <div className="text-[10px] uppercase tracking-widest text-muted mb-1">{area.name}</div>
                <div className="flex flex-wrap gap-1.5">
                  {list.map(t => {
                    const on = selected.has(t.slug)
                    return (
                      <button
                        key={t.slug}
                        onClick={() => p.onToggleTheater(t.slug)}
                        aria-pressed={on}
                        className={`px-2 py-0.5 border ${on ? 'border-marquee text-marquee' : 'border-line text-muted hover:text-cream'}`}
                      >
                        {t.short_name}
                      </button>
                    )
                  })}
                </div>
              </div>
            )
          })}
          <div>
            <div className="text-[10px] uppercase tracking-widest text-muted mb-1">Format</div>
            <div className="flex flex-wrap gap-1.5">
              {FORMATS.map(f => {
                const on = p.formats.includes(f)
                return (
                  <button
                    key={f}
                    onClick={() => p.onToggleFormat(f)}
                    aria-pressed={on}
                    className={`px-2 py-0.5 border ${on ? 'border-reel text-reel' : 'border-line text-muted hover:text-cream'}`}
                  >
                    {formatLabel(f)}
                  </button>
                )
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
