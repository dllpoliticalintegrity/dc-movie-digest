import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { InstagramPage } from './InstagramPage'
import { todayEastern } from '@/lib/instagram'

vi.mock('@/components/layout/Page', () => ({ Page: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }))

const post = (date: string) => ({
  date, images: [`${date}/01-pick.jpg`, `${date}/02-today.jpg`], caption: 'Today in DC\n\nPosters: TMDB', pick: 'Touch of Evil',
})
const answer = (body: unknown, ok = true) => vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok, json: async () => body }))
const show = () => render(<MemoryRouter><InstagramPage /></MemoryRouter>)

afterEach(() => {
  vi.unstubAllGlobals()
  Reflect.deleteProperty(navigator, 'share')
  Reflect.deleteProperty(navigator, 'canShare')
})

describe('InstagramPage', () => {
  it("shows today's images with download links and copies the caption", async () => {
    const today = todayEastern()
    answer(post(today))
    const user = userEvent.setup()
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue()
    show()
    const first = await screen.findByRole('link', { name: 'Download 1' })
    expect(first.getAttribute('href')).toContain(`/storage/v1/object/public/instagram/${today}/01-pick.jpg?download=damovies-${today}-01-pick.jpg`)
    expect(screen.getAllByRole('img')).toHaveLength(2)
    expect(screen.getByText(/Pick: Touch of Evil/)).toBeInTheDocument()
    expect(screen.queryByRole('alert')).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Copy caption' }))
    expect(writeText).toHaveBeenCalledWith('Today in DC\n\nPosters: TMDB')
    expect(await screen.findByRole('button', { name: 'Copied' })).toBeInTheDocument()
    expect(String(vi.mocked(fetch).mock.calls[0][0])).toContain('/instagram/latest.json?t=')
  })

  it('warns when the latest post is for an earlier day', async () => {
    answer(post('2020-01-06'))
    show()
    expect(await screen.findByRole('alert')).toHaveTextContent('This is the post for Monday, January 6')
  })

  it('says so when no post exists', async () => {
    answer({}, false)
    show()
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('No post has been generated yet'))
    expect(screen.queryByRole('img')).toBeNull()
  })

  it('offers no share button where the browser cannot share files', async () => {
    answer(post(todayEastern()))
    show()
    await screen.findByRole('link', { name: 'Download 1' })
    expect(screen.queryByRole('button', { name: /Save or share/ })).toBeNull()
  })

  it('hands every image to the share sheet on a phone', async () => {
    const today = todayEastern()
    const share = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'canShare', { value: () => true, configurable: true })
    Object.defineProperty(navigator, 'share', { value: share, configurable: true })
    vi.stubGlobal('fetch', vi.fn(async (url: string) => String(url).includes('latest.json')
      ? { ok: true, json: async () => post(today) }
      : { ok: true, blob: async () => new Blob(['jpeg'], { type: 'image/jpeg' }) }))
    const user = userEvent.setup()
    show()
    await user.click(await screen.findByRole('button', { name: 'Save or share all 2 images' }))
    await waitFor(() => expect(share).toHaveBeenCalledTimes(1))
    const files = share.mock.calls[0][0].files as File[]
    expect(files.map(f => f.name)).toEqual([`damovies-${today}-01-pick.jpg`, `damovies-${today}-02-today.jpg`])
    expect(files[0].type).toBe('image/jpeg')
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('says what to do instead when sharing fails, and selects the caption when it cannot be copied', async () => {
    Object.defineProperty(navigator, 'canShare', { value: () => true, configurable: true })
    Object.defineProperty(navigator, 'share', { value: vi.fn().mockRejectedValue(new Error('NotAllowedError')), configurable: true })
    vi.stubGlobal('fetch', vi.fn(async (url: string) => String(url).includes('latest.json')
      ? { ok: true, json: async () => post(todayEastern()) }
      : { ok: true, blob: async () => new Blob(['jpeg']) }))
    const user = userEvent.setup()
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('denied'))
    show()
    await user.click(await screen.findByRole('button', { name: /Save or share/ }))
    expect(await screen.findByText(/Press and hold each image/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Copy caption' }))
    expect(await screen.findByText(/The caption is selected below/)).toBeInTheDocument()
    expect(window.getSelection()?.toString()).toContain('Today in DC')
  })
})
