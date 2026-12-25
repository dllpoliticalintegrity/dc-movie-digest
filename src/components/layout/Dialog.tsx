import { useEffect, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'

export interface DialogProps {
  /** id of the element that names the dialog */
  labelledBy: string
  onClose: () => void
  /** true while another dialog is open on top, so Escape closes that one first */
  suspended?: boolean
  testId?: string
  wide?: boolean
  /** actions kept in view under the scrolling content (in thumb reach on phones) */
  footer?: ReactNode
  children: ReactNode
}

/** Dialogs open right now: the page behind stays still until the last one closes. */
let openCount = 0

/**
 * Modal shell: backdrop click and Escape close it, focus moves in and returns
 * to the opener. On phones it is a sheet that rises from the bottom edge
 * under a row of marquee bulbs, its close button always in view.
 */
export function Dialog({ labelledBy, onClose, suspended = false, testId, wide = false, footer, children }: DialogProps) {
  const closeRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    closeRef.current?.focus()
    openCount += 1
    document.documentElement.classList.add('dialog-open')
    return () => {
      openCount -= 1
      if (openCount === 0) document.documentElement.classList.remove('dialog-open')
      previous?.focus?.({ preventScroll: true })
    }
  }, [])

  useEffect(() => {
    if (suspended) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, suspended])

  return (
    <div
      data-testid={testId}
      onClick={onClose}
      className="fixed inset-0 z-40 bg-black/70 flex items-start justify-center p-4 sm:p-8 overflow-y-auto max-sm:items-end max-sm:p-0 max-sm:overflow-hidden max-sm:animate-fade-in"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        onClick={e => e.stopPropagation()}
        className={`bg-card border-2 border-marquee shadow-[0_12px_40px_rgba(0,0,0,0.7)] w-full mt-8 relative ${wide ? 'max-w-2xl' : 'max-w-xl'} max-sm:mt-0 max-sm:max-w-none max-sm:max-h-[88dvh] max-sm:flex max-sm:flex-col max-sm:border-0 max-sm:animate-sheet-up`}
      >
        <div className="bulbs sm:hidden shrink-0" aria-hidden />
        <button
          ref={closeRef}
          onClick={onClose}
          aria-label="close"
          className="absolute top-3 right-3 z-10 text-muted hover:text-marquee max-sm:right-2 max-sm:top-5 max-sm:flex max-sm:h-11 max-sm:w-11 max-sm:items-center max-sm:justify-center max-sm:bg-card max-sm:text-cream"
        >
          <X size={20} aria-hidden />
        </button>
        <div className={`p-5 max-sm:min-h-0 max-sm:overflow-y-auto max-sm:overscroll-contain max-sm:px-4 ${footer ? '' : 'max-sm:pb-[calc(1.5rem+env(safe-area-inset-bottom))]'}`}>
          {children}
        </div>
        {footer && (
          <div className="ticket-tear shrink-0 px-5 py-4 max-sm:px-4 max-sm:pb-[calc(1rem+env(safe-area-inset-bottom))]">{footer}</div>
        )}
      </div>
    </div>
  )
}
