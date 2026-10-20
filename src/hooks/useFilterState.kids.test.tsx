import { describe, it, expect, vi } from 'vitest'
import { renderHook, act, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { ReactNode } from 'react'

const available = { value: true }
vi.mock('@/lib/kidsFilter', () => ({ useKidsFilterAvailable: () => available.value }))

import { useFilterState } from './useFilterState'

function wrapper(path: string) {
  return ({ children }: { children: ReactNode }) => <MemoryRouter initialEntries={[path]}>{children}</MemoryRouter>
}

describe('useFilterState kids filter', () => {
  it('reads ?kids=1, toggles it, and clears it with the rest', async () => {
    available.value = true
    const { result } = renderHook(() => useFilterState(), { wrapper: wrapper('/?kids=1') })
    await waitFor(() => expect(result.current.kids).toBe(true))
    expect(result.current.hasFilters).toBe(true)
    act(() => result.current.setKids(false))
    expect(result.current.kids).toBe(false)
    act(() => result.current.setKids(true))
    expect(result.current.kids).toBe(true)
    act(() => result.current.clear())
    expect(result.current.kids).toBe(false)
  })

  it('ignores ?kids=1 until the database has the column', () => {
    available.value = false
    const { result } = renderHook(() => useFilterState(), { wrapper: wrapper('/?kids=1') })
    expect(result.current.kidsAvailable).toBe(false)
    expect(result.current.kids).toBe(false)
    expect(result.current.hasFilters).toBe(false)
  })
})
