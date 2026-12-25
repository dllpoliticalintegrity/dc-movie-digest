import type { MouseEvent, ReactNode } from 'react'
import { Link } from 'react-router-dom'
import type { ScreeningRow } from '@/lib/supabase-types'
import { filmHref } from '@/lib/filmPages'

/**
 * A real link to a page, so crawlers and middle-clicks reach it, that a plain
 * click turns into a popout instead of a navigation.
 */
function PopoutLink({ to, onOpen, className, title, label, children }: {
  to: string
  onOpen: () => void
  className?: string
  title?: string
  /** accessible name, when the visible text is not enough */
  label?: string
  children: ReactNode
}) {
  const onClick = (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    e.preventDefault()
    onOpen()
  }
  return (
    <Link to={to} onClick={onClick} className={className} title={title} aria-label={label}>
      {children}
    </Link>
  )
}

type LinkProps = { className?: string; title?: string; label?: string; children: ReactNode }

/** A link to a screening's page (/screening/:id) that a click opens as the detail modal. */
export function ScreeningLink({ s, onOpen, ...rest }: LinkProps & { s: ScreeningRow; onOpen: (s: ScreeningRow) => void }) {
  return <PopoutLink to={`/screening/${s.id}`} onOpen={() => onOpen(s)} {...rest} />
}

/** A link to a film's page (/films/:slug) that a click opens as a popout. */
export function FilmLink({ showtimes, onOpen, ...rest }: LinkProps & { showtimes: ScreeningRow[]; onOpen: () => void }) {
  return <PopoutLink to={filmHref(showtimes)} onOpen={onOpen} {...rest} />
}
