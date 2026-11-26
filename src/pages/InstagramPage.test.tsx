import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { InstagramPage } from './InstagramPage'
import { dayRange, todayEastern } from '@/lib/instagram'

vi.mock('@/components/layout/Page', () => ({ Page: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }))

const legacy = (date: string) => ({
  date, images: [`${date}/01-pick.jpg`, `${date}/02-today.jpg`], caption: 'Today in DC\n\nPosters: TMDB', pick: 'Touch of Evil',
})
const full = (date: string) => ({
  ...legacy(date),
  sets: [
    { key: 'today', ...legacy(date), tiktok: [`${date}/tiktok/01-pick.jpg`, `${date}/tiktok/02-today.jpg`] },
    { key: 'tomorrow', date: '2030-01-02', images: ['2030-01-02/01-pick.jpg'], caption: 'Tomorrow caption', pick: 'Yi Yi' },
    { key: 'weekend', date: '2030-01-04', end: '2030-01-06', images: [`${date}/weekend-01.jpg`], caption: 'This weekend in DC', pick: null },
    { key: 'week', date: '2030-01-01', end: '2030-01-07', images: [`${date}/week-01.jpg`, `${date}/week-02.jpg`], caption: 'This week in DC', pick: null },
  ],
})
const answer = (body: unknown, ok = true) => vi.stubGlobal('fetch', vi.fn(async (url: string) => String(url).includes('latest.json')
  ? { ok, json: async () => body }
  : { ok: true, blob: async () => new Blob(['jpeg'], { type: 'image/jpeg' }) }))
const show = () => render(<MemoryRouter><InstagramPage /></MemoryRouter>)
const phone = (share: ReturnType<typeof vi.fn>, userAgent = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)') => {
  Object.defineProperty(navigator, 'canShare', { value: () => true, configurable: true })
  Object.defineProperty(navigator, 'share', { value: share, configurable: true })
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(userAgent)
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  Reflect.deleteProperty(navigator, 'share')
  Reflect.deleteProperty(navigator, 'canShare')
})

describe('InstagramPage', () => {
  it('shows today, tomorrow and the week, each with its own images and caption', async () => {
    const today = todayEastern()
    answer(full(today))
    const user = userEvent.setup()
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue()
    show()
    const sections = await screen.findAllByRole('region')
    expect(sections.map(s => within(s).getByRole('heading', { level: 2 }).textContent)).toEqual(['Today', 'Tomorrow', 'This weekend in DC', 'This week in DC'])
    const [todaySet, tomorrowSet, weekendSet, weekSet] = sections
    expect(within(todaySet).getAllByRole('img')).toHaveLength(2)
    expect(within(todaySet).getByRole('link', { name: 'Download 1' }).getAttribute('href'))
      .toContain(`/storage/v1/object/public/instagram/${today}/01-pick.jpg?download=damovies-${today}-01-pick.jpg`)
    expect(within(todaySet).getByText(/Pick: Touch of Evil/)).toBeInTheDocument()
    expect(within(tomorrowSet).getByText(/Wednesday, January 2 · Pick: Yi Yi/)).toBeInTheDocument()
    expect(within(tomorrowSet).getByText(/rebuilt tomorrow morning/)).toBeInTheDocument()
    expect(within(weekendSet).getByText('January 4 – 6')).toBeInTheDocument()
    expect(within(weekendSet).getAllByRole('img')).toHaveLength(1)
    expect(within(weekSet).getByText(dayRange('2030-01-01', '2030-01-07'))).toBeInTheDocument()
    expect(within(weekSet).getAllByRole('img')).toHaveLength(2)
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.queryByRole('button', { name: /Photos|Save or share/ })).toBeNull()   // a desktop browser: download links only

    await user.click(within(weekSet).getByRole('button', { name: 'Copy caption' }))
    expect(writeText).toHaveBeenCalledWith('This week in DC')
    expect(await within(weekSet).findByRole('button', { name: 'Copied' })).toBeInTheDocument()
    expect(String(vi.mocked(fetch).mock.calls[0][0])).toContain('/instagram/latest.json?t=')
  })

  it('still reads a latest.json from before the sets existed', async () => {
    answer(legacy(todayEastern()))
    show()
    expect(await screen.findAllByRole('region')).toHaveLength(1)
    expect(screen.getAllByRole('img')).toHaveLength(2)
  })

  it('warns when the latest post is for an earlier day', async () => {
    answer(legacy('2020-01-06'))
    show()
    expect(await screen.findByRole('alert')).toHaveTextContent('This is the post for Monday, January 6')
  })

  it('says so when no post exists', async () => {
    answer({}, false)
    show()
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('No post has been generated yet'))
    expect(screen.queryByRole('img')).toBeNull()
  })

  it('on an iPhone saves through the share sheet, all at once or one image, so they land in Photos', async () => {
    const today = todayEastern()
    const share = vi.fn().mockResolvedValue(undefined)
    phone(share)
    answer(full(today))
    const user = userEvent.setup()
    show()
    const [todaySet] = await screen.findAllByRole('region')
    expect(within(todaySet).queryByRole('link', { name: /Download/ })).toBeNull()
    await user.click(within(todaySet).getByRole('button', { name: 'Save all 2 to Photos' }))
    await waitFor(() => expect(share).toHaveBeenCalledTimes(1))
    const all = share.mock.calls[0][0].files as File[]
    expect(all.map(f => f.name)).toEqual([`damovies-${today}-01-pick.jpg`, `damovies-${today}-02-today.jpg`])
    expect(all[0].type).toBe('image/jpeg')

    await user.click(within(todaySet).getByRole('button', { name: 'Save 2 to Photos' }))
    await waitFor(() => expect(share).toHaveBeenCalledTimes(2))
    expect((share.mock.calls[1][0].files as File[]).map(f => f.name)).toEqual([`damovies-${today}-02-today.jpg`])
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('on Android keeps the download links beside the share button', async () => {
    phone(vi.fn().mockResolvedValue(undefined), 'Mozilla/5.0 (Linux; Android 15; Pixel 9)')
    answer(legacy(todayEastern()))
    show()
    expect(await screen.findByRole('button', { name: 'Save or share all 2 images' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Download 1' })).toBeInTheDocument()
  })

  it('says what to do instead when sharing fails, and selects the caption when it cannot be copied', async () => {
    phone(vi.fn().mockRejectedValue(new Error('NotAllowedError')))
    answer(legacy(todayEastern()))
    const user = userEvent.setup()
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('denied'))
    show()
    await user.click(await screen.findByRole('button', { name: /Save all/ }))
    expect(await screen.findByText(/Press and hold the image/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Copy caption' }))
    expect(await screen.findByText(/The caption is selected below/)).toBeInTheDocument()
    expect(window.getSelection()?.toString()).toContain('Today in DC')
  })

  it('switches every set between the Instagram and TikTok images, and remembers the choice', async () => {
    const today = todayEastern()
    answer(full(today))
    localStorage.removeItem('damovies.instagram.format')
    const user = userEvent.setup()
    const first = show()
    const [todaySet, , weekendSet] = await screen.findAllByRole('region')
    expect(screen.getByRole('radio', { name: /Instagram/ })).toHaveAttribute('aria-checked', 'true')
    expect(within(todaySet).getByRole('link', { name: 'Download 1' }).getAttribute('href')).toContain(`/instagram/${today}/01-pick.jpg?download=damovies-${today}-01-pick.jpg`)

    await user.click(screen.getByRole('radio', { name: /TikTok/ }))
    const [todayTall, , weekendTall] = screen.getAllByRole('region')
    expect(within(todayTall).getByRole('link', { name: 'Download 1' }).getAttribute('href'))
      .toContain(`/instagram/${today}/tiktok/01-pick.jpg?download=damovies-${today}-tiktok-01-pick.jpg`)
    expect(within(todayTall).getAllByRole('img')[0]).toHaveAttribute('height', '1920')
    // a set without TikTok copies keeps its Instagram images
    expect(within(weekendTall).getByRole('link', { name: 'Download 1' }).getAttribute('href')).toContain(`/${today}/weekend-01.jpg`)
    expect(weekendSet).toBeTruthy()

    first.unmount()
    show()
    expect(await screen.findByRole('radio', { name: /TikTok/ })).toHaveAttribute('aria-checked', 'true')
  })

  it('offers no format choice when no set has TikTok images', async () => {
    answer(legacy(todayEastern()))
    show()
    await screen.findAllByRole('region')
    expect(screen.queryByRole('radiogroup')).toBeNull()
  })
})
