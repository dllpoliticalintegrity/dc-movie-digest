import type { ReactNode } from 'react'
import { Header } from './Header'

export function Page({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  return (
    <div className={`${wide ? 'max-w-6xl' : 'max-w-3xl'} mx-auto px-4 py-6`}>
      <Header />
      {children}
      <footer className="mt-12 pt-4 border-t border-line font-mono text-[10px] text-muted text-center">
        <div>Showtimes come straight from each theater's own listings; always confirm with the box office.</div>
        <div className="mt-1">
          Posters and film details may come from{' '}
          <a href="https://www.themoviedb.org/" target="_blank" rel="noreferrer" className="underline">TMDB</a>.
          This site uses the TMDB API but is not endorsed or certified by TMDB.
        </div>
      </footer>
    </div>
  )
}
