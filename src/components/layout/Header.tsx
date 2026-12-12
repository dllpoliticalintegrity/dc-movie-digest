import { useEffect, useRef, useState } from 'react'
import { NavLink, Link, useLocation, matchPath } from 'react-router-dom'
import { Menu, X } from 'lucide-react'
import { NEWSLETTER_ENABLED } from '@/lib/site'
import { openNewsletterPrompt } from '@/lib/newsletterPrompt'

const links = [
  { to: '/', label: 'Posters', end: true },
  { to: '/calendar', label: 'Calendar' },
  { to: '/week', label: 'This week' },
  { to: '/theaters', label: 'Theaters' },
  { to: '/map', label: 'Map' },
  { to: '/areas', label: 'Areas' },
  { to: '/newsletter', label: 'Newsletter' },
  { to: '/about', label: 'About' },
]

/** Label of the section the visitor is in, shown beside the menu button on phones. */
function currentLabel(pathname: string): string {
  if (pathname.startsWith('/month')) return 'Calendar'
  if (pathname.startsWith('/posters')) return 'Posters'
  const hit = links.find(l => matchPath({ path: l.to, end: l.end ?? false }, pathname))
  return hit?.label ?? 'Menu'
}

/** Opens the newsletter signup popup; hidden until the newsletter exists. */
function SignUpButton({ className = '' }: { className?: string }) {
  if (!NEWSLETTER_ENABLED) return null
  return (
    <button
      type="button"
      onClick={openNewsletterPrompt}
      className={`border border-marquee bg-marquee text-screen font-mono text-xs uppercase tracking-wider px-2.5 py-1 hover:bg-cream hover:border-cream ${className}`}
    >
      Sign up
    </button>
  )
}

function Masthead({ as: Tag }: { as: 'h1' | 'div' }) {
  return (
    <Tag className="border-y-4 border-double border-marquee py-3 text-center font-normal">
      <Link to="/" aria-label="Da MoVies" className="font-display text-3xl sm:text-4xl tracking-wide text-marquee">
        <span className="text-crimson">D</span>a <span className="text-crimson">M</span>o<span className="text-crimson">V</span>ies
      </Link>
      <span className="block font-mono text-[11px] text-muted tracking-widest uppercase mt-1">
        Repertory · art house · museum screenings around Washington, updated daily
      </span>
    </Tag>
  )
}

/**
 * The masthead, nav and (on phones) the menu. `headline`: the masthead is the
 * page's <h1>, for pages that have no heading of their own (the poster wall,
 * the calendar, the week feed).
 */
export function Header({ headline = false }: { headline?: boolean }) {
  const { pathname } = useLocation()
  // The menu remembers the page it was opened on, so navigating closes it without an effect.
  const [openOn, setOpenOn] = useState<string | null>(null)
  const open = openOn === pathname
  const menuRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setOpenOn(null); buttonRef.current?.focus() }
    }
    const onPointer = (e: PointerEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setOpenOn(null)
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onPointer)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onPointer)
    }
  }, [open])

  return (
    <header className="mb-6">
      <Masthead as={headline ? 'h1' : 'div'} />

      {/* phones: current section + hamburger */}
      <div ref={menuRef} className="sm:hidden relative mt-2">
        <div className="flex items-center justify-between font-mono text-xs uppercase tracking-wider">
          <span className="text-marquee">{currentLabel(pathname)}</span>
          <span className="flex items-center gap-1">
          <SignUpButton />
          <button
            ref={buttonRef}
            type="button"
            onClick={() => setOpenOn(open ? null : pathname)}
            aria-expanded={open}
            aria-controls="mobile-nav"
            aria-label={open ? 'Close menu' : 'Open menu'}
            className="-mr-2 p-2 text-cream hover:text-marquee"
          >
            {open ? <X size={22} aria-hidden /> : <Menu size={22} aria-hidden />}
          </button>
          </span>
        </div>
        {open && (
          <nav
            id="mobile-nav"
            aria-label="site"
            className="absolute left-0 right-0 top-full z-[1100] border border-marquee bg-card shadow-xl shadow-black/60"
          >
            <ul className="divide-y divide-line font-mono text-sm uppercase tracking-wider">
              {links.map(l => (
                <li key={l.to}>
                  <NavLink
                    to={l.to}
                    end={l.end}
                    onClick={() => setOpenOn(null)}
                    className={({ isActive }) =>
                      `block px-4 py-3 ${isActive ? 'text-marquee bg-screen/60' : 'text-cream hover:text-marquee hover:bg-screen/40'}`}
                  >
                    {l.label}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>
        )}
      </div>

      {/* tablets and up: one row */}
      <nav aria-label="site" className="hidden sm:flex items-center justify-center gap-6 font-mono text-xs uppercase tracking-wider mt-2">
        {links.map(l => (
          <NavLink
            key={l.to}
            to={l.to}
            end={l.end}
            className={({ isActive }) => (isActive ? 'text-marquee underline underline-offset-4' : 'text-muted hover:text-cream')}
          >
            {l.label}
          </NavLink>
        ))}
        <SignUpButton className="-my-1" />
      </nav>
    </header>
  )
}
