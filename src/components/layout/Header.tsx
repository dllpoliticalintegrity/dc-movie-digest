import { NavLink, Link } from 'react-router-dom'
import { Mail } from 'lucide-react'
import { NEWSLETTER_ENABLED } from '@/lib/site'
import { openNewsletterPrompt } from '@/lib/newsletterPrompt'
import { links } from './nav'
import { TabBar } from './TabBar'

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

/** The marquee: the wordmark between two rows of bulbs on phones, between double rules above that. */
function Masthead({ as: Tag }: { as: 'h1' | 'div' }) {
  return (
    <div className="relative max-sm:-mx-4 max-sm:bg-gradient-to-b max-sm:from-[#2a2013] max-sm:to-screen">
      <div className="bulbs sm:hidden" aria-hidden />
      <Tag className="text-center font-normal py-3 max-sm:py-1.5 sm:border-y-4 sm:border-double sm:border-marquee max-sm:px-14">
        <Link to="/" aria-label="Da MoVies" className="font-display text-3xl sm:text-4xl tracking-wide text-marquee max-sm:inline-block max-sm:leading-[44px]">
          <span className="text-crimson">D</span>a <span className="text-crimson">M</span>o<span className="text-crimson">V</span>ies
        </Link>
        <span className="block font-mono text-[11px] text-muted tracking-widest uppercase mt-1 max-sm:tracking-normal max-sm:mt-0 max-sm:pb-1.5">
          <span className="max-sm:hidden">Repertory · art house · museum screenings around Washington, updated daily</span>
          <span className="sm:hidden" aria-hidden>Now showing in Washington</span>
        </span>
      </Tag>
      {NEWSLETTER_ENABLED && (
        <button
          type="button"
          onClick={openNewsletterPrompt}
          className="sm:hidden absolute right-1 top-1/2 -translate-y-1/2 flex h-12 w-14 flex-col items-center justify-center gap-0.5 font-mono text-[11px] text-marquee"
        >
          <Mail size={20} aria-hidden />
          Sign up
        </button>
      )}
      <div className="bulbs sm:hidden" aria-hidden />
    </div>
  )
}

/**
 * The masthead and nav: a row of links from tablets up, a tab bar at the
 * bottom of the screen on phones. `headline`: the masthead is the page's
 * <h1>, for pages that have no heading of their own (the poster wall, the
 * calendar, the week feed).
 */
export function Header({ headline = false }: { headline?: boolean }) {
  return (
    <header className="mb-6 max-sm:mb-4">
      <Masthead as={headline ? 'h1' : 'div'} />
      <TabBar />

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
