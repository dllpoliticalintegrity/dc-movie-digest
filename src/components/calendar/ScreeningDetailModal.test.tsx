import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { ScreeningDetailModal } from './ScreeningDetailModal'
import { screening } from '@/test/fixtures'

describe('ScreeningDetailModal', () => {
  it('renders nothing when closed', () => {
    const { container } = render(<MemoryRouter><ScreeningDetailModal screening={null} onClose={() => {}} /></MemoryRouter>)
    expect(container).toBeEmptyDOMElement()
  })

  it('shows the film facts, the theater and a tickets link; closes on backdrop and Escape', () => {
    const onClose = vi.fn()
    const s = screening('a', '2026-10-14T23:00:00Z', 'Chinatown', {
      film_year: 1974, director: 'Roman Polanski', runtime_min: 130, format: '35mm',
      series: 'Noir City DC', url: 'https://silver.afi.com/x', cost_text: '$13',
    })
    render(<MemoryRouter><ScreeningDetailModal screening={s} onClose={onClose} /></MemoryRouter>)
    expect(screen.getByRole('dialog')).toHaveTextContent('Chinatown (1974)')
    expect(screen.getByText('Noir City DC')).toBeInTheDocument()
    expect(screen.getByText('dir. Roman Polanski · 130 min · 35mm · $13')).toBeInTheDocument()
    expect(screen.getByText('AFI Silver Theatre and Cultural Center')).toHaveAttribute('href', '/theaters/afi-silver')
    expect(screen.getByText('Tickets & details →')).toHaveAttribute('href', 'https://silver.afi.com/x')
    fireEvent.click(screen.getByTestId('modal-backdrop'))
    expect(onClose).toHaveBeenCalledTimes(1)
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(2)
  })
})
