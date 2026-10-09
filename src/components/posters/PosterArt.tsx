import { useState } from 'react'
import type { FilmDay } from '@/lib/films'
import { posterCandidates } from '@/lib/posters'

/**
 * The film's poster (TMDB first, then the theater's own artwork), trying the
 * next candidate when an image fails, or a typographic stand-in when none loads.
 */
export function PosterArt({ film, shared, className = '' }: { film: FilmDay; shared?: ReadonlySet<string>; className?: string }) {
  const candidates = posterCandidates(film, shared)
  const [failed, setFailed] = useState<string[]>([])
  const src = candidates.find(u => !failed.includes(u)) ?? null
  if (src) {
    return (
      <img
        key={src}
        src={src}
        alt={`Poster for ${film.title}`}
        loading="lazy"
        width={342}
        height={513}
        referrerPolicy="no-referrer"
        onError={() => setFailed(f => [...f, src])}
        className={`aspect-[2/3] w-full object-cover bg-line ${className}`}
      />
    )
  }
  return (
    <div
      role="img"
      aria-label={`No poster for ${film.title}`}
      className={`aspect-[2/3] w-full flex flex-col items-center justify-center gap-2 p-3 text-center bg-card border border-line ${className}`}
    >
      <span className="font-display text-marquee text-lg leading-tight line-clamp-5 break-words">{film.title}</span>
      {film.film_year && <span className="font-mono text-[10px] text-muted">{film.film_year}</span>}
    </div>
  )
}
