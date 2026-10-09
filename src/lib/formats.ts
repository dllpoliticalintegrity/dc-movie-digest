export const FORMATS = ['35mm', '70mm', '16mm', 'imax70', 'imax', 'dcp', 'digital', 'video'] as const
export type Format = typeof FORMATS[number]

const LABELS: Record<string, string> = {
  '35mm': '35mm', '70mm': '70mm', '16mm': '16mm',
  imax70: 'IMAX 70mm', imax: 'IMAX',
  dcp: 'DCP', digital: 'Digital', video: 'Video',
}

/** Film gauges are the ones worth shouting about; they get the red badge. */
export const FILM_GAUGES: ReadonlySet<string> = new Set(['35mm', '70mm', '16mm', 'imax70'])

export function formatLabel(f: string | null | undefined): string | null {
  if (!f) return null
  return LABELS[f] ?? f
}

export function isFormat(s: string): s is Format {
  return (FORMATS as readonly string[]).includes(s)
}
