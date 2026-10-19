import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { FilterPanel } from './FilterPanel'
import { DEFAULT_THEATER_SLUGS, THEATERS } from '@/lib/theaters'

function renderPanel(over: Partial<Parameters<typeof FilterPanel>[0]> = {}) {
  const props = {
    theaters: null, formats: [], era: 'all' as const, view: 'films' as const,
    onToggleTheater: vi.fn(), onSetTheaters: vi.fn(), onToggleFormat: vi.fn(), onSetEra: vi.fn(), onSetView: vi.fn(), onClear: vi.fn(),
    ...over,
  }
  render(<FilterPanel {...props} />)
  return props
}

describe('FilterPanel', () => {
  it('summarizes the selection and opens to one toggle per theater', () => {
    const p = renderPanel()
    expect(screen.getByText('all theaters')).toBeInTheDocument()
    fireEvent.click(screen.getByText('filters'))
    const afi = screen.getByRole('button', { name: 'AFI Silver' })
    expect(afi).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(afi)
    expect(p.onToggleTheater).toHaveBeenCalledWith('afi-silver')
    fireEvent.click(screen.getByRole('button', { name: '35mm' }))
    expect(p.onToggleFormat).toHaveBeenCalledWith('35mm')
    fireEvent.click(screen.getByText('none'))
    expect(p.onSetTheaters).toHaveBeenCalledWith([])
  })

  it('shows a partial selection count and a clear link', () => {
    const p = renderPanel({ theaters: ['afi-silver'], formats: ['70mm'] })
    expect(screen.getByText(`1 of ${THEATERS.length} theaters · 70mm`)).toBeInTheDocument()
    fireEvent.click(screen.getByText('clear'))
    expect(p.onClear).toHaveBeenCalled()
  })

  it('offers an era toggle and summarizes it', () => {
    const p = renderPanel({ era: 'rerelease' })
    expect(screen.getByRole('button', { name: 'rereleases' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('all theaters · rereleases')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'new releases' }))
    expect(p.onSetEra).toHaveBeenCalledWith('new')
    fireEvent.click(screen.getByText('clear'))
    expect(p.onClear).toHaveBeenCalled()
  })

  it('switches multiplexes between special screenings and every showtime', () => {
    const onSetMultiplex = vi.fn()
    renderPanel({ multiplex: 'specials', onSetMultiplex })
    fireEvent.click(screen.getByText('filters'))
    expect(screen.getByRole('button', { name: 'special screenings' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'every showtime' }))
    expect(onSetMultiplex).toHaveBeenCalledWith('all')
  })

  it('summarizes the every-showtime choice', () => {
    renderPanel({ multiplex: 'all', onSetMultiplex: vi.fn() })
    expect(screen.getByText('all theaters · every multiplex showtime')).toBeInTheDocument()
  })

  it('describes the default selection without a clear link and offers "no chains"', () => {
    const p = renderPanel({ theaters: DEFAULT_THEATER_SLUGS })
    expect(screen.getByText('all but AMC, Regal & LOOK')).toBeInTheDocument()
    expect(screen.queryByText('clear')).toBeNull()
    fireEvent.click(screen.getByText('filters'))
    expect(screen.getByRole('button', { name: 'AMC Georgetown' })).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(screen.getByText('no chains'))
    expect(p.onSetTheaters).toHaveBeenCalledWith(DEFAULT_THEATER_SLUGS)
  })
})
