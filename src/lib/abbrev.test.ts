import { describe, it, expect } from 'vitest'
import { abbrev } from '@/lib/abbrev'

describe('abbrev', () => {
  it('shortens theater names for calendar cells', () => {
    expect(abbrev('AFI Silver')).toBe('AFI')
    expect(abbrev('Suns Cinema')).toBe('Suns')
    expect(abbrev('Alamo DC')).toBe('Alamo')
    expect(abbrev('Alamo Crystal City')).toBe('ACC')
    expect(abbrev('Freer')).toBe('Freer')
    expect(abbrev('National Gallery')).toBe('Natio')
  })
})
