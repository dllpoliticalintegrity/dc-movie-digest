import { useScreenings } from './useScreenings'
import { addDays, localMidnightIso } from '@/lib/dates'
import type { Era } from '@/lib/era'
import type { MultiplexMode } from '@/lib/theaters'

/** Screenings from the local midnight starting `first` up to (not including) the day after `last`. */
export function useScreeningsForRange(first: Date, last: Date, theaters?: string[], formats?: string[], era?: Era, multiplex?: MultiplexMode, kids?: boolean) {
  return useScreenings({
    from: localMidnightIso(first),
    to: localMidnightIso(addDays(last, 1)),
    theaters,
    formats,
    era,
    multiplex,
    kids,
  })
}
