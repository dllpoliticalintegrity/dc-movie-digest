import { useState } from 'react'
import type { FilmDay } from '@/lib/films'

/** A film's TMDB poster at list size, or its first letter on a card. Decorative: the title sits beside it. */
export function PosterThumb({ film }: { film: FilmDay }) {
  const [failed, setFailed] = useState(false)
  const poster = film.showtimes.find(s => s.tmdb_poster)?.tmdb_poster
  const frame = 'h-[72px] w-12 shrink-0 border border-line'
  if (poster && !failed) {
    return (
      <img
        src={poster.replace(/\/t\/p\/w\d+\//, '/t/p/w154/')}
        alt=""
        loading="lazy"
        width={48}
        height={72}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`${frame} bg-line object-cover`}
      />
    )
  }
  return (
    <span aria-hidden className={`${frame} flex items-center justify-center bg-card font-display text-2xl text-marquee`}>
      {film.title.replace(/^(the|a|an)\s+/i, '').charAt(0).toUpperCase()}
    </span>
  )
}
