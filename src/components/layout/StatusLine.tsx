import { useStats } from '@/hooks/useStats'

export function StatusLine() {
  const s = useStats()
  if (!s) return null
  return (
    <div className="font-mono text-[10px] text-muted tracking-wider text-center" data-testid="status-line">
      {s.upcoming} upcoming showtime{s.upcoming === 1 ? '' : 's'} across {s.theaters} theater{s.theaters === 1 ? '' : 's'}
      {' · '}{s.addedToday} added today
    </div>
  )
}
