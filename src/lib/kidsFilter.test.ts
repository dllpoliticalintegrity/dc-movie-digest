import { describe, it, expect, vi, beforeEach } from 'vitest'

const answer: { data: unknown; error: unknown } = { data: [{ id: 'a', kids: false }], error: null }
vi.mock('@/lib/supabase', () => {
  const chain = { select: () => chain, limit: () => Promise.resolve(answer) }
  return { supabase: { from: () => chain } }
})

import { kidsFilterAvailable, resetKidsFilterProbe } from './kidsFilter'

beforeEach(() => resetKidsFilterProbe())

describe('kidsFilterAvailable', () => {
  it('is true once rows carry the kids column', async () => {
    answer.data = [{ id: 'a', kids: false }]
    expect(await kidsFilterAvailable()).toBe(true)
  })

  it('is false while rows lack the column, or on an error', async () => {
    answer.data = [{ id: 'a', title: 'x' }]
    expect(await kidsFilterAvailable()).toBe(false)
    resetKidsFilterProbe()
    answer.data = null
    answer.error = { message: 'down' }
    expect(await kidsFilterAvailable()).toBe(false)
    answer.error = null
  })

  it('asks only once per page load', async () => {
    answer.data = [{ id: 'a' }]
    expect(await kidsFilterAvailable()).toBe(false)
    answer.data = [{ id: 'a', kids: true }]
    expect(await kidsFilterAvailable()).toBe(false)   // cached
    resetKidsFilterProbe()
    expect(await kidsFilterAvailable()).toBe(true)
  })
})
