import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { useScreenings } from './useScreenings'

const calls: Record<string, unknown[][]> = {}
vi.mock('@/lib/supabase', () => {
  const chain: Record<string, unknown> = {}
  for (const m of ['select', 'gte', 'lt', 'lte', 'in', 'or', 'eq', 'order', 'limit', 'range']) {
    chain[m] = (...args: unknown[]) => { (calls[m] ??= []).push(args); return chain }
  }
  chain.then = (resolve: (v: unknown) => void) => {
    // first page full, second page short: the hook should ask for exactly two pages
    const page = (calls.range?.length ?? 1) - 1
    const rows = page === 0 ? Array.from({ length: 1000 }, (_, i) => ({ id: `r${i}` })) : [{ id: 'last' }]
    return Promise.resolve({ data: rows, error: null }).then(resolve)
  }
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

  it('asks for kids films only when the kids filter is on', async () => {
    const off = renderHook(() => useScreenings(base))
    await waitFor(() => expect(off.result.current.loading).toBe(false))
    expect(calls.eq ?? []).toHaveLength(0)
    expect(calls.or ?? []).not.toHaveLength(0)                       // the chains' specials-only filter
    for (const k in calls) delete calls[k]
    const on = renderHook(() => useScreenings({ ...base, kids: true }))
    await waitFor(() => expect(on.result.current.loading).toBe(false))
    expect(calls.eq).toContainEqual(['kids', true])
    expect(calls.or ?? []).toHaveLength(0)                           // first-run kids films at the chains too
  })

  it('pages past the 1,000-row cap until a short page comes back', async () => {
    const { result } = renderHook(() => useScreenings(base))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(calls.range).toEqual([[0, 999], [1000, 1999]])
    expect(result.current.screenings).toHaveLength(1001)
  })

  it('applies no year bound by default', async () => {
    const { result } = renderHook(() => useScreenings(base))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(calls.gte.every(a => a[0] !== 'film_year')).toBe(true)
    expect(calls.lte ?? []).toHaveLength(0)
  })
})

describe('useScreenings multiplex filter', () => {
  const base = { from: '2026-10-12T04:00:00.000Z', to: '2026-10-19T04:00:00.000Z' }

  it('keeps only special multiplex screenings by default', async () => {
    const { result } = renderHook(() => useScreenings(base))
    await waitFor(() => expect(result.current.loading).toBe(false))
    const filter = String(calls.or?.[0]?.[0])
    expect(filter).toContain('theater.not.in.(')
    expect(filter).toContain('amc-georgetown')
    expect(filter).toContain('series.not.is.null')
  })

  it('adds nothing when asked for every multiplex showtime', async () => {
    const { result } = renderHook(() => useScreenings({ ...base, multiplex: 'all' }))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(calls.or ?? []).toHaveLength(0)
  })

  it('adds nothing when the theater filter has no multiplex', async () => {
    const { result } = renderHook(() => useScreenings({ ...base, theaters: ['afi-silver'] }))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(calls.or ?? []).toHaveLength(0)
  })
})
