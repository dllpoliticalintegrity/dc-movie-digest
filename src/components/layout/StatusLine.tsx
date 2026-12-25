import { useStats } from '@/hooks/useStats'

export function StatusLine() {
  const s = useStats()
  // hold the line's height so the page does not jump when the counts arrive
  if (!s) return <div className="h-[15px] max-sm:h-[16.5px]" aria-hidden />
  return (
    <div className="font-mono text-[10px] text-muted tracking-wider text-center max-sm:text-[11px] max-sm:tracking-normal" data-testid="status-line">
      {s.upcoming} upcoming showtime{s.upcoming === 1 ? '' : 's'} across {s.theaters} theater{s.theaters === 1 ? '' : 's'}
      <span className="max-sm:hidden">{' · '}{s.addedToday} added today</span>
    </div>
  )
}
