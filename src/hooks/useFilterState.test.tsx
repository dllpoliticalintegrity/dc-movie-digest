import { describe, it, expect, beforeEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { ReactNode } from 'react'
import { useFilterState } from './useFilterState'
import { MULTIPLEX_SLUGS, NO_CHAIN_SLUGS, THEATERS } from '@/lib/theaters'

function wrapper(path: string) {
  return ({ children }: { children: ReactNode }) => <MemoryRouter initialEntries={[path]}>{children}</MemoryRouter>
}

beforeEach(() => window.localStorage.clear())

describe('useFilterState', () => {
  it('defaults to every theater (the chains through their special screenings), no formats, film view', () => {
    const { result } = renderHook(() => useFilterState(), { wrapper: wrapper('/') })
    expect(result.current.theaters).toBeNull()
    expect(result.current.multiplex).toBe('specials')
    expect(result.current.formats).toEqual([])
    expect(result.current.view).toBe('films')
    expect(result.current.hasFilters).toBe(false)
  })

  it('reads theaters, formats and view from the query string, ignoring unknown values', () => {
    const { result } = renderHook(() => useFilterState(), { wrapper: wrapper('/?theaters=afi-silver,bogus&formats=35mm,vhs&view=list') })
    expect(result.current.theaters).toEqual(['afi-silver'])
    expect(result.current.formats).toEqual(['35mm'])
    expect(result.current.view).toBe('list')
    expect(result.current.hasFilters).toBe(true)
  })

  it('toggling a theater off narrows the list and remembers it in localStorage', () => {
    const { result } = renderHook(() => useFilterState(), { wrapper: wrapper('/') })
    act(() => result.current.toggleTheater('afi-silver'))
    expect(result.current.theaters).toHaveLength(THEATERS.length - 1)
    expect(result.current.theaters).not.toContain('afi-silver')
    expect(result.current.hasFilters).toBe(true)
    expect(JSON.parse(window.localStorage.getItem('dcmd.theaters')!)).not.toContain('afi-silver')
    act(() => result.current.toggleTheater('afi-silver'))
    expect(result.current.theaters).toBeNull()                      // every theater again
  })

  it('applies the remembered selection when the URL has no theaters parameter', () => {
    window.localStorage.setItem('dcmd.theaters', JSON.stringify(['suns-cinema']))
    const { result } = renderHook(() => useFilterState(), { wrapper: wrapper('/') })
    expect(result.current.theaters).toEqual(['suns-cinema'])
    const explicit = renderHook(() => useFilterState(), { wrapper: wrapper('/?theaters=') })
    expect(explicit.result.current.theaters).toBeNull()
  })

  it('clear drops theaters and formats and forgets the saved selection', () => {
    window.localStorage.setItem('dcmd.theaters', JSON.stringify(['suns-cinema']))
    const { result } = renderHook(() => useFilterState(), { wrapper: wrapper('/?formats=70mm') })
    act(() => result.current.clear())
    expect(result.current.theaters).toBeNull()
    expect(result.current.formats).toEqual([])
    expect(window.localStorage.getItem('dcmd.theaters')).toBeNull()
  })

  it('reads the era from the query string and clears it with the rest', () => {
    const { result } = renderHook(() => useFilterState(), { wrapper: wrapper('/?era=rerelease') })
    expect(result.current.era).toBe('rerelease')
    expect(result.current.hasFilters).toBe(true)
    act(() => result.current.setEra('new'))
    expect(result.current.era).toBe('new')
    act(() => result.current.clear())
    expect(result.current.era).toBe('all')
    const bogus = renderHook(() => useFilterState(), { wrapper: wrapper('/?era=vintage') })
    expect(bogus.result.current.era).toBe('all')
  })

  it('"no chains" drops the first-run chains and "all" brings them back', () => {
    const { result } = renderHook(() => useFilterState(), { wrapper: wrapper('/') })
    act(() => result.current.setTheaters(NO_CHAIN_SLUGS))
    expect(result.current.theaters).not.toContain(MULTIPLEX_SLUGS[0])
    expect(result.current.hasFilters).toBe(true)
    act(() => result.current.setTheaters(null))
    expect(result.current.theaters).toBeNull()
    expect(THEATERS.length).toBeGreaterThan(NO_CHAIN_SLUGS.length)
  })
})
