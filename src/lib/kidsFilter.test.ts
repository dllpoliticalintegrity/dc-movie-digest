import { describe, it, expect, vi, beforeEach } from 'vitest'

const answer: { error: unknown } = { error: null }
vi.mock('@/lib/supabase', () => {
  const chain = { select: () => chain, limit: () => Promise.resolve(answer) }
  return { supabase: { from: () => chain } }
})

import { kidsFilterAvailable, resetKidsFilterProbe } from './kidsFilter'

beforeEach(() => resetKidsFilterProbe())

describe('kidsFilterAvailable', () => {
  it('is true once the database has the kids column', async () => {
    answer.error = null
    expect(await kidsFilterAvailable()).toBe(true)
  })

  it('is false while the column is missing, and asks only once per load', async () => {
    answer.error = { message: 'column screenings.kids does not exist' }
    expect(await kidsFilterAvailable()).toBe(false)
    answer.error = null
    expect(await kidsFilterAvailable()).toBe(false)   // cached
    resetKidsFilterProbe()
    expect(await kidsFilterAvailable()).toBe(true)
  })
})
