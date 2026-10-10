import type { MouseEvent, ReactNode } from 'react'
import { Link } from 'react-router-dom'
import type { ScreeningRow } from '@/lib/supabase-types'

/**
 * A real link to a screening's page (/screening/:id), so crawlers and
 * middle-clicks reach it, that a plain click turns into the detail modal
 * instead of a navigation.
 */
export function ScreeningLink({ s, onOpen, className, title, label, children }: {
  s: ScreeningRow
  onOpen: (s: ScreeningRow) => void
  className?: string
  title?: string
  /** accessible name, when the visible text is not enough */
  label?: string
  children: ReactNode
}) {
  const onClick = (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    e.preventDefault()
    onOpen(s)
  }
  return (
    <Link to={`/screening/${s.id}`} onClick={onClick} className={className} title={title} aria-label={label}>
      {children}
    </Link>
  )
}
