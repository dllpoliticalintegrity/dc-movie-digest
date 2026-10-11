import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { Header } from './Header'
import { NewsletterPrompt } from '@/components/newsletter/NewsletterPrompt'

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Header />
      <Routes><Route path="*" element={<div data-testid="page" />} /></Routes>
    </MemoryRouter>,
  )
}

describe('Header mobile menu', () => {
  it('names the current section and toggles the menu', () => {
    renderAt('/posters/2026-10-05')
    expect(screen.getByText('Posters', { selector: 'span' })).toBeInTheDocument()
    const button = screen.getByRole('button', { name: 'Open menu' })
    expect(button).toHaveAttribute('aria-expanded', 'false')
    expect(document.getElementById('mobile-nav')).toBeNull()
    fireEvent.click(button)
    expect(screen.getByRole('button', { name: 'Close menu' })).toHaveAttribute('aria-expanded', 'true')
    const menu = document.getElementById('mobile-nav')!
    expect(menu.querySelectorAll('a')).toHaveLength(8)
  })

  it('closes when a link is chosen, on Escape and on a tap outside', () => {
    renderAt('/')
    expect(screen.getByText('Posters', { selector: 'span' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Open menu' }))
    fireEvent.click(document.getElementById('mobile-nav')!.querySelector('a[href="/map"]')!)
    expect(document.getElementById('mobile-nav')).toBeNull()
    expect(screen.getByText('Map', { selector: 'span' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Open menu' }))
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(document.getElementById('mobile-nav')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Open menu' }))
    fireEvent.pointerDown(screen.getByTestId('page'))
    expect(document.getElementById('mobile-nav')).toBeNull()
  })

  it('treats month pages as the calendar and the home page as the posters', () => {
    renderAt('/month/2026-11')
    expect(screen.getByText('Calendar', { selector: 'span' })).toBeInTheDocument()
    renderAt('/calendar')
    expect(screen.getAllByText('Calendar', { selector: 'span' })).toHaveLength(2)
    const nav = document.querySelectorAll('nav a')
    expect(nav[0]).toHaveAttribute('href', '/')
    expect(nav[0]).toHaveTextContent('Posters')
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
    expect(screen.getByRole('textbox', { name: 'Email' })).toBeInTheDocument()
  })
})
