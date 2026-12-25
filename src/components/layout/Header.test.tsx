import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { Header } from './Header'
import { NewsletterPrompt } from '@/components/newsletter/NewsletterPrompt'

function Probe() {
  const { pathname, search } = useLocation()
  return <div data-testid="page">{pathname}{search}</div>
}

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Header />
      <Routes><Route path="*" element={<Probe />} /></Routes>
    </MemoryRouter>,
  )
}

const tabs = () => screen.getByRole('navigation', { name: 'main' })
const lit = () => tabs().querySelector('[aria-current="page"]')

describe('Header tab bar', () => {
  it('lights the current section: home and /posters are the posters, /month is the calendar', () => {
    const at = (path: string) => { const { unmount } = renderAt(path); const label = lit()?.textContent; unmount(); return label }
    expect(at('/')).toBe('Posters')
    expect(at('/posters/2026-10-05')).toBe('Posters')
    expect(at('/month/2026-11')).toBe('Calendar')
    expect(at('/week/2026-11-16')).toBe('This week')
    expect(at('/theaters/afi-silver')).toBe('Theaters')
    expect(at('/about')).toBeUndefined()   // behind "More"
  })

  it('reaches every section between the tabs and the More menu', () => {
    renderAt('/')
    const button = screen.getByRole('button', { name: 'Open menu' })
    expect(button).toHaveAttribute('aria-expanded', 'false')
    expect(document.getElementById('mobile-nav')).toBeNull()
    fireEvent.click(button)
    expect(screen.getByRole('button', { name: 'Close menu' })).toHaveAttribute('aria-expanded', 'true')
    const hrefs = [tabs(), document.getElementById('mobile-nav')!].flatMap(n => within(n).getAllByRole('link').map(a => a.getAttribute('href')))
    const row = within(screen.getByRole('navigation', { name: 'site' })).getAllByRole('link').map(a => a.getAttribute('href'))
    expect(hrefs).toEqual(row)
  })

  it('the menu closes when a link is chosen, on Escape and on a tap outside', () => {
    renderAt('/')
    const openMenu = () => fireEvent.click(screen.getByRole('button', { name: 'Open menu' }))
    openMenu()
    fireEvent.click(document.getElementById('mobile-nav')!.querySelector('a[href="/map"]')!)
    expect(document.getElementById('mobile-nav')).toBeNull()
    expect(screen.getByTestId('page')).toHaveTextContent('/map')

    openMenu()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(document.getElementById('mobile-nav')).toBeNull()

    openMenu()
    fireEvent.pointerDown(screen.getByTestId('page'))
    expect(document.getElementById('mobile-nav')).toBeNull()
  })

  it('carries the filters between the listing views, and nowhere else', () => {
    renderAt('/?era=rerelease')
    expect(within(tabs()).getByRole('link', { name: 'Calendar' })).toHaveAttribute('href', '/calendar?era=rerelease')
    expect(within(tabs()).getByRole('link', { name: 'Theaters' })).toHaveAttribute('href', '/theaters')
  })

  it('the Sign Up button opens the newsletter popup', () => {
    render(
      <MemoryRouter initialEntries={['/']}>
        <Header />
        <NewsletterPrompt />
      </MemoryRouter>,
    )
    expect(screen.queryByRole('dialog')).toBeNull()
    fireEvent.click(screen.getAllByRole('button', { name: 'Sign up' })[0])
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByTitle('Newsletter signup')).toBeInTheDocument()
  })
})
