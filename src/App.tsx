import { lazy, Suspense } from 'react'
import { Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { ListingsPage } from './pages/ListingsPage'
import { MonthPage } from './pages/MonthPage'
import { PostersPage } from './pages/PostersPage'
import { TheatersPage } from './pages/TheatersPage'
import { TheaterPage } from './pages/TheaterPage'
import { AreasPage } from './pages/AreasPage'
import { AreaPage } from './pages/AreaPage'
import { ScreeningPage } from './pages/ScreeningPage'
import { FilmPage } from './pages/FilmPage'
import { AboutPage } from './pages/AboutPage'
import { NewsletterPage } from './pages/NewsletterPage'
import { NewsletterThanksPage } from './pages/NewsletterThanksPage'
import { InstagramPage } from './pages/InstagramPage'

const MapPage = lazy(() => import('./pages/MapPage').then(m => ({ default: m.MapPage })))

/** /posters is the home page now; send old links there, filters and all. */
function PostersHome() {
  const { search } = useLocation()
  return <Navigate to={{ pathname: '/', search }} replace />
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<PostersPage />} />
      <Route path="/posters" element={<PostersHome />} />
      <Route path="/posters/:isoDate" element={<PostersPage />} />
      <Route path="/calendar" element={<MonthPage />} />
      <Route path="/month/:yyyymm" element={<MonthPage />} />
      <Route path="/week" element={<ListingsPage />} />
      <Route path="/week/:isoDate" element={<ListingsPage />} />
      <Route path="/theaters" element={<TheatersPage />} />
      <Route path="/theaters/:slug" element={<TheaterPage />} />
      <Route path="/areas" element={<AreasPage />} />
      <Route path="/areas/:slug" element={<AreaPage />} />
      <Route path="/films" element={<Navigate to="/" replace />} />
      <Route path="/films/:slug" element={<FilmPage />} />
      <Route path="/screening/:id" element={<ScreeningPage />} />
      <Route path="/map" element={<Suspense fallback={<div className="font-mono text-xs text-muted p-6">Loading map…</div>}><MapPage /></Suspense>} />
      <Route path="/about" element={<AboutPage />} />
      <Route path="/newsletter" element={<NewsletterPage />} />
      <Route path="/newsletter/thanks" element={<NewsletterThanksPage />} />
      <Route path="/instagram" element={<InstagramPage />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
