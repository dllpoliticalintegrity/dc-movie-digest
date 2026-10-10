import { lazy, Suspense } from 'react'
import { Routes, Route, Navigate } from 'react-router-dom'
import { ListingsPage } from './pages/ListingsPage'
import { MonthPage } from './pages/MonthPage'
import { PostersPage } from './pages/PostersPage'
import { TheatersPage } from './pages/TheatersPage'
import { TheaterPage } from './pages/TheaterPage'
import { AreasPage } from './pages/AreasPage'
import { AreaPage } from './pages/AreaPage'
import { ScreeningPage } from './pages/ScreeningPage'
import { AboutPage } from './pages/AboutPage'
import { NewsletterPage } from './pages/NewsletterPage'

const MapPage = lazy(() => import('./pages/MapPage').then(m => ({ default: m.MapPage })))

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<MonthPage />} />
      <Route path="/month/:yyyymm" element={<MonthPage />} />
      <Route path="/week" element={<ListingsPage />} />
      <Route path="/week/:isoDate" element={<ListingsPage />} />
      <Route path="/posters" element={<PostersPage />} />
      <Route path="/posters/:isoDate" element={<PostersPage />} />
      <Route path="/theaters" element={<TheatersPage />} />
      <Route path="/theaters/:slug" element={<TheaterPage />} />
      <Route path="/areas" element={<AreasPage />} />
      <Route path="/areas/:slug" element={<AreaPage />} />
      <Route path="/screening/:id" element={<ScreeningPage />} />
      <Route path="/map" element={<Suspense fallback={<div className="font-mono text-xs text-muted p-6">Loading map…</div>}><MapPage /></Suspense>} />
      <Route path="/about" element={<AboutPage />} />
      <Route path="/newsletter" element={<NewsletterPage />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
