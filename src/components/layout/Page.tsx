import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Header } from './Header'
import { NewsletterPrompt } from '@/components/newsletter/NewsletterPrompt'

export function Page({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  return (
    <div className={`${wide ? 'max-w-6xl' : 'max-w-3xl'} mx-auto px-4 py-6`}>
      <Header />
      {children}
      <footer className="mt-12 pt-4 border-t border-line font-mono text-[10px] text-muted text-center">
        <div className="mb-2">
          <Link to="/newsletter" className="underline hover:text-marquee">Get the week's films by email every Thursday</Link>
        </div>
        <div>Showtimes come straight from each theater's own listings; always confirm with the box office.</div>
        <div className="mt-1">
          Posters and film details may come from{' '}
          <a href="https://www.themoviedb.org/" target="_blank" rel="noreferrer" className="underline">TMDB</a>.
          This site uses the TMDB API but is not endorsed or certified by TMDB.
        </div>
      </footer>
      <NewsletterPrompt />
    </div>
  )
}
