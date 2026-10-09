import { NavLink, Link } from 'react-router-dom'

const links = [
  { to: '/', label: 'Calendar', end: true },
  { to: '/week', label: 'This week' },
  { to: '/posters', label: 'Posters' },
  { to: '/theaters', label: 'Theaters' },
  { to: '/map', label: 'Map' },
  { to: '/areas', label: 'Areas' },
  { to: '/about', label: 'About' },
]

export function Header() {
  return (
    <header className="mb-6">
      <div className="border-y-4 border-double border-marquee py-3 text-center">
        <Link to="/" className="font-display text-3xl sm:text-4xl tracking-wide text-marquee">
          DC Movie Digest
        </Link>
        <div className="font-mono text-[11px] text-muted tracking-widest uppercase mt-1">
          Repertory · art house · museum screenings around Washington, updated daily
        </div>
      </div>
      <nav aria-label="site" className="flex justify-center gap-4 sm:gap-6 font-mono text-xs uppercase tracking-wider mt-2">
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
      </nav>
    </header>
  )
}
