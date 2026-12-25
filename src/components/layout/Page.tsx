import { useEffect, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Header } from './Header'
import { NewsletterPrompt } from '@/components/newsletter/NewsletterPrompt'
import { routeMeta } from '@/lib/seo'
import { REGISTRY } from '@/lib/seoRegistry'

/**
 * The page frame: header, content, footer, the newsletter prompt. It also
 * keeps the document title in step with the route as the visitor navigates
 * (the Worker writes the same title into the HTML it serves); a page that
 * knows more than the route (a screening, once loaded) passes `title`. A page
 * with no <h1> of its own passes `headline` to make the masthead its heading.
 */
export function Page({ children, wide = false, title, headline = false }: { children: ReactNode; wide?: boolean; title?: string; headline?: boolean }) {
  const { pathname } = useLocation()
  useEffect(() => {
    document.title = title ?? routeMeta(pathname, REGISTRY).title
  }, [pathname, title])
  return (
    <div className={`${wide ? 'max-w-6xl' : 'max-w-3xl'} mx-auto px-4 py-6 max-sm:pb-[calc(5.5rem+env(safe-area-inset-bottom))] max-sm:pt-0`}>
      <Header headline={headline} />
      {children}
      <footer className="mt-12 pt-4 border-t border-line font-mono text-[10px] text-muted text-center max-sm:text-xs max-sm:leading-relaxed">
        <div className="mb-2">
          <Link to="/newsletter" className="underline hover:text-marquee max-sm:inline-flex max-sm:min-h-11 max-sm:items-center">Get DC's films by email, Sunday and Thursday evenings</Link>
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
