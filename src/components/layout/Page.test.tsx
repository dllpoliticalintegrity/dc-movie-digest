import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { Page } from './Page'

const at = (path: string, title?: string) => render(<MemoryRouter initialEntries={[path]}><Page title={title}>x</Page></MemoryRouter>)

describe('Page', () => {
  it('sets the document title from the route, as the Worker does for the served HTML', () => {
    at('/about')
    expect(document.title).toBe('About: a daily guide to DC repertory cinema | Da MoVies')
    at('/theaters/afi-silver')
    expect(document.title).toBe('AFI Silver Theatre and Cultural Center: showtimes and upcoming films | Da MoVies')
  })

  it('lets a page that knows more than the route (a loaded screening) set its own title', () => {
    at('/screening/e1', 'Chinatown (1974) at AFI Silver, Sat, Oct 17, 7:30pm | Da MoVies')
    expect(document.title).toBe('Chinatown (1974) at AFI Silver, Sat, Oct 17, 7:30pm | Da MoVies')
  })
})
