import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { useScreenings } from './useScreenings'

const calls: Record<string, unknown[][]> = {}
vi.mock('@/lib/supabase', () => {
  const chain: Record<string, unknown> = {}
  for (const m of ['select', 'gte', 'lt', 'lte', 'in', 'order', 'limit']) {
    chain[m] = (...args: unknown[]) => { (calls[m] ??= []).push(args); return chain }
  }
  chain.then = (resolve: (v: unknown) => void) => Promise.resolve({ data: [], error: null }).then(resolve)
  return { supabase: { from: () => chain } }
})

beforeEach(() => { for (const k in calls) delete calls[k] })

describe('useScreenings era filter', () => {
  const base = { from: '2026-10-12T04:00:00.000Z', to: '2026-10-19T04:00:00.000Z' }
  const year = new Date().getFullYear()

  it('restricts new releases to this year and last', async () => {
    const { result } = renderHook(() => useScreenings({ ...base, era: 'new' }))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(calls.gte).toContainEqual(['film_year', year - 1])
    expect(calls.lte ?? []).toHaveLength(0)
  })

  it('restricts rereleases to older films', async () => {
    const { result } = renderHook(() => useScreenings({ ...base, era: 'rerelease' }))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(calls.lte).toContainEqual(['film_year', year - 2])
  })

  it('applies no year bound by default', async () => {
    const { result } = renderHook(() => useScreenings(base))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(calls.gte.every(a => a[0] !== 'film_year')).toBe(true)
    expect(calls.lte ?? []).toHaveLength(0)
  })
})
