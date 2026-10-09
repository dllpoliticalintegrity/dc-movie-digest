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
  children: ReactNode
}

/** Modal shell: backdrop click and Escape close it, focus moves in and returns to the opener. */
export function Dialog({ labelledBy, onClose, suspended = false, testId, wide = false, children }: DialogProps) {
  const closeRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    closeRef.current?.focus()
    return () => previous?.focus?.()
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
      className="fixed inset-0 z-40 bg-black/70 flex items-start justify-center p-4 sm:p-8 overflow-y-auto"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        onClick={e => e.stopPropagation()}
        className={`bg-card border-2 border-marquee shadow-[0_12px_40px_rgba(0,0,0,0.7)] w-full p-5 mt-8 relative ${wide ? 'max-w-2xl' : 'max-w-xl'}`}
      >
        <button ref={closeRef} onClick={onClose} aria-label="close" className="absolute top-3 right-3 text-muted hover:text-marquee">
          <X size={20} aria-hidden />
        </button>
        {children}
      </div>
    </div>
  )
}
