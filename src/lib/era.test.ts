import { describe, it, expect } from 'vitest'
import { eraYearBounds, isEra } from './era'

describe('era', () => {
  const now = new Date(2026, 9, 9)
  it('splits films at two years before the current year', () => {
    expect(eraYearBounds('new', now)).toEqual({ minYear: 2025 })
    expect(eraYearBounds('rerelease', now)).toEqual({ maxYear: 2024 })
    expect(eraYearBounds('all', now)).toEqual({})
  })
  it('validates era strings', () => {
    expect(isEra('new') && isEra('rerelease') && isEra('all')).toBe(true)
    expect(isEra('vintage')).toBe(false)
    expect(isEra(null)).toBe(false)
  })
})
