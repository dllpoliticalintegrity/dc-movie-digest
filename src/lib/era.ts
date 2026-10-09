export const ERAS = ['all', 'new', 'rerelease'] as const
export type Era = typeof ERAS[number]

export const ERA_LABELS: Record<Era, string> = { all: 'all films', new: 'new releases', rerelease: 'rereleases' }

export function isEra(s: string | null | undefined): s is Era {
  return (ERAS as readonly string[]).includes(s ?? '')
}

/**
 * A film from this year or last is a new release; anything older is a
 * rerelease (repertory, revival, anniversary screening). Films whose year is
 * unknown fall in neither bucket and only show under "all".
 */
export function eraYearBounds(era: Era, now: Date = new Date()): { minYear?: number; maxYear?: number } {
  const y = now.getFullYear()
  if (era === 'new') return { minYear: y - 1 }
  if (era === 'rerelease') return { maxYear: y - 2 }
  return {}
}
