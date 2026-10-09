import { useState } from 'react'
import type { FilmDay } from '@/lib/films'

/** The film's TMDB poster, or a typographic stand-in when TMDB has none (or the image fails). */
export function PosterArt({ film, className = '' }: { film: FilmDay; className?: string }) {
  const src = film.showtimes.find(s => s.tmdb_poster)?.tmdb_poster ?? null
  const [failed, setFailed] = useState(false)
  if (src && !failed) {
    return (
      <img
        src={src}
        alt={`Poster for ${film.title}`}
        loading="lazy"
        width={342}
        height={513}
        onError={() => setFailed(true)}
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
