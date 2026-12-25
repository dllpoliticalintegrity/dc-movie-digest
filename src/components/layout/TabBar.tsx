import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { CalendarDays, GalleryHorizontalEnd, Landmark, Menu, Ticket, X, type LucideIcon } from 'lucide-react'
import { LISTING_SECTIONS, currentSection, links } from './nav'

const TABS: Array<{ to: string; Icon: LucideIcon }> = [
  { to: '/', Icon: GalleryHorizontalEnd },
  { to: '/calendar', Icon: CalendarDays },
  { to: '/week', Icon: Ticket },
  { to: '/theaters', Icon: Landmark },
]
const tabbed = new Set(TABS.map(t => t.to))
const more = links.filter(l => !tabbed.has(l.to))

const TAB = 'relative flex h-[60px] w-full flex-col items-center justify-end gap-1 pb-1.5 font-mono text-[11px]'

/** Three lit bulbs over the tab you are on. */
function Lit() {
  return (
    <span aria-hidden className="absolute top-1.5 flex gap-1">
      {[0, 1, 2].map(i => <span key={i} className="h-1 w-1 rounded-full bg-marquee shadow-[0_0_4px_rgba(242,177,52,0.8)]" />)}
    </span>
  )
}

/** Phones: the main sections in thumb reach, the rest behind "More". */
export function TabBar() {
  const { pathname, search } = useLocation()
  // The menu remembers the page it was opened on, so navigating closes it without an effect.
  const [openOn, setOpenOn] = useState<string | null>(null)
  const open = openOn === pathname
  const ref = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const section = currentSection(pathname)
  const inMore = more.some(l => l.to === section)

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setOpenOn(null); buttonRef.current?.focus() }
    }
    const onPointer = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpenOn(null)
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onPointer)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onPointer)
    }
  }, [open])

  /** Filters live in the query string: carry them from one listing view to another. */
  const target = (to: string) =>
    ({ pathname: to, search: section && LISTING_SECTIONS.has(section) && LISTING_SECTIONS.has(to) ? search : '' })

  return (
    <div ref={ref} className="sm:hidden fixed inset-x-0 bottom-0 z-30">
      {open && (
        <nav id="mobile-nav" aria-label="more pages" className="border-t-2 border-marquee bg-card shadow-[0_-12px_32px_rgba(0,0,0,0.7)]">
          <ul className="divide-y divide-line">
            {more.map(l => (
              <li key={l.to}>
                <Link
                  to={l.to}
                  onClick={() => setOpenOn(null)}
                  aria-current={section === l.to ? 'page' : undefined}
                  className={`flex min-h-[52px] items-center px-5 font-display text-lg tracking-wide ${section === l.to ? 'text-marquee' : 'text-cream'}`}
                >
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
      <nav aria-label="main" className="border-t border-marquee/60 bg-[#0d0b0a] pb-[env(safe-area-inset-bottom)]">
        <ul className="grid grid-cols-5">
          {TABS.map(({ to, Icon }) => {
            const active = section === to
            return (
              <li key={to}>
                <Link to={target(to)} aria-current={active ? 'page' : undefined} className={`${TAB} ${active ? 'text-marquee' : 'text-muted'}`}>
                  {active && <Lit />}
                  <Icon size={20} aria-hidden />
                  {links.find(l => l.to === to)!.label}
                </Link>
              </li>
            )
          })}
          <li>
            <button
              ref={buttonRef}
              type="button"
              onClick={() => setOpenOn(open ? null : pathname)}
              aria-expanded={open}
              aria-controls="mobile-nav"
              aria-label={open ? 'Close menu' : 'Open menu'}
              className={`${TAB} ${inMore || open ? 'text-marquee' : 'text-muted'}`}
            >
              {inMore && !open && <Lit />}
              {open ? <X size={20} aria-hidden /> : <Menu size={20} aria-hidden />}
              More
            </button>
          </li>
        </ul>
      </nav>
    </div>
  )
}
