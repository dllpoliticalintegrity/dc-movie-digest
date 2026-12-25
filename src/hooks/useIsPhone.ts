import { useSyncExternalStore } from 'react'

/** Below Tailwind's `sm`: the phone layout (tab bar, bottom sheets, showtimes by theater). */
const QUERY = '(max-width: 639.98px)'

const media = () => (typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(QUERY) : null)

function subscribe(onChange: () => void) {
  const m = media()
  m?.addEventListener('change', onChange)
  return () => m?.removeEventListener('change', onChange)
}

/**
 * True on phones. Only for screens whose structure differs there (a sheet
 * instead of an inline panel, a day picker instead of a month of cells);
 * anything that is just size or spacing uses Tailwind's `max-sm:`.
 */
export function useIsPhone(): boolean {
  return useSyncExternalStore(subscribe, () => media()?.matches ?? false, () => false)
}
