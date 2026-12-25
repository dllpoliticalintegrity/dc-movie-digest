import { matchPath } from 'react-router-dom'

export type NavItem = { to: string; label: string; end?: boolean }

/** The site's sections, in nav order (worker/body.ts writes the same list for crawlers). */
export const links: NavItem[] = [
  { to: '/', label: 'Posters', end: true },
  { to: '/calendar', label: 'Calendar' },
  { to: '/week', label: 'This week' },
  { to: '/theaters', label: 'Theaters' },
  { to: '/map', label: 'Map' },
  { to: '/areas', label: 'Areas' },
  { to: '/newsletter', label: 'Newsletter' },
  { to: '/about', label: 'About' },
]

/** The section a path belongs to: /month/… is the calendar, /posters/… and /films/… the poster wall. */
export function currentSection(pathname: string): string | null {
  if (pathname.startsWith('/month')) return '/calendar'
  if (pathname.startsWith('/posters') || pathname.startsWith('/films')) return '/'
  return links.find(l => matchPath({ path: l.to, end: l.end ?? false }, pathname))?.to ?? null
}

/** Sections that read the listing filters from the query string, so moving between them keeps it. */
export const LISTING_SECTIONS: ReadonlySet<string> = new Set(['/', '/calendar', '/week'])
