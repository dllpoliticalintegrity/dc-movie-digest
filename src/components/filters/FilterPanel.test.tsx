import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { FilterPanel } from './FilterPanel'
import { THEATERS } from '@/lib/theaters'

function renderPanel(over: Partial<Parameters<typeof FilterPanel>[0]> = {}) {
  const props = {
    theaters: null, formats: [], view: 'films' as const,
    onToggleTheater: vi.fn(), onSetTheaters: vi.fn(), onToggleFormat: vi.fn(), onSetView: vi.fn(), onClear: vi.fn(),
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
})
