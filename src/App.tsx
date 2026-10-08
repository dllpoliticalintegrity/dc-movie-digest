import { Routes, Route, Navigate } from 'react-router-dom'
import { ListingsPage } from './pages/ListingsPage'
import { TheatersPage } from './pages/TheatersPage'
import { TheaterPage } from './pages/TheaterPage'
import { AreasPage } from './pages/AreasPage'
import { AreaPage } from './pages/AreaPage'
import { ScreeningPage } from './pages/ScreeningPage'
import { AboutPage } from './pages/AboutPage'

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<ListingsPage />} />
      <Route path="/week/:isoDate" element={<ListingsPage />} />
      <Route path="/theaters" element={<TheatersPage />} />
      <Route path="/theaters/:slug" element={<TheaterPage />} />
      <Route path="/areas" element={<AreasPage />} />
      <Route path="/areas/:slug" element={<AreaPage />} />
      <Route path="/screening/:id" element={<ScreeningPage />} />
      <Route path="/about" element={<AboutPage />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
