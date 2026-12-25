import { FILM_GAUGES, formatLabel } from '@/lib/formats'

export function FormatBadge({ format }: { format: string | null }) {
  const label = formatLabel(format)
  if (!label) return null
  const gauge = FILM_GAUGES.has(format!)
  return (
    <span
      className={`font-mono text-[10px] uppercase tracking-wider px-1 border max-sm:text-[11px] max-sm:tracking-normal ${
        gauge ? 'border-reel text-reel max-sm:border-crimson max-sm:bg-crimson max-sm:text-cream' : 'border-muted/60 text-muted'
      }`}
    >
      {label}
    </span>
  )
}
