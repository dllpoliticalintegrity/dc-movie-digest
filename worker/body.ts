/**
 * The page body the Worker writes inside <div id="root"> so that crawlers
 * which do not run JavaScript (AI answer engines, most link previewers) see
 * each page's heading, text and links, not an empty shell. The app's
 * createRoot().render() clears it and draws the real page, so this is plain
 * HTML with no hydration contract: it only has to say the same things.
 *
 * Times are DC times whatever the reader's timezone. Every string from the
 * database or the registry goes through escapeHtml.
 */
import { escapeHtml } from './html'
import { DC_TIMEZONE, whenInDC, type PageMeta, type SeoArea, type SeoRegistry, type SeoTheater } from '../src/lib/seo'
import { formatLabel } from '../src/lib/formats'
import { ABOUT_ADD_THEATER, ABOUT_METHOD, ABOUT_REVIVAL_HOUSES_URL, aboutLead } from '../src/lib/about'
import type { ScreeningLd } from './supabase'

const esc = escapeHtml

/** The app's nav, in the same order (src/components/layout/Header.tsx). */
const NAV: Array<[string, string]> = [
  ['/', 'Posters'], ['/calendar', 'Calendar'], ['/week', 'This week'], ['/theaters', 'Theaters'],
  ['/map', 'Map'], ['/areas', 'Areas'], ['/newsletter', 'Newsletter'], ['/about', 'About'],
]

// ---------- DC time ----------

const fmt = (opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-US', { timeZone: DC_TIMEZONE, ...opts })
const DAY_KEY = new Intl.DateTimeFormat('en-CA', { timeZone: DC_TIMEZONE, year: 'numeric', month: '2-digit', day: '2-digit' })
const HOUR = fmt({ hour: 'numeric', hourCycle: 'h23' })
const DAY_LABEL = fmt({ weekday: 'long', month: 'long', day: 'numeric' })
const SHORT_DAY = fmt({ weekday: 'short', month: 'short', day: 'numeric' })
const TIME = fmt({ hour: 'numeric', minute: '2-digit', hour12: true })

/** "2026-12-12": the DC calendar day an instant falls on. */
export const dcDayKey = (at: Date | string) => DAY_KEY.format(new Date(at))

/** The instant DC's clocks read midnight on a YYYY-MM-DD day (EST or EDT). */
export function dcMidnight(isoDate: string): Date {
  const [y, m, d] = isoDate.split('-').map(Number)
  for (const offset of [5, 4]) {
    const t = new Date(Date.UTC(y, m - 1, d, offset))
    if (Number(HOUR.format(t)) % 24 === 0) return t
  }
  return new Date(Date.UTC(y, m - 1, d, 5))
}

/** "7:30pm", "8pm" */
function timeInDC(iso: string): string {
  return TIME.format(new Date(iso)).replace(':00', '').replace(/\s?([AP]M)$/i, (_, p: string) => p.toLowerCase())
}

// ---------- pieces ----------

const theaterOf = (reg: SeoRegistry, slug: string) => reg.theaters.find(t => t.slug === slug)
const shortName = (reg: SeoRegistry, slug: string) => theaterOf(reg, slug)?.short_name ?? slug
const filmName = (s: Pick<ScreeningLd, 'title' | 'film_year'>) => `${s.title}${s.film_year ? ` (${s.film_year})` : ''}`
const isWeb = (u: string | null | undefined): u is string => !!u && /^https?:\/\//i.test(u)
const external = (href: string, text: string) => `<a href="${esc(href)}" rel="noreferrer" class="underline">${esc(text)}</a>`
const p = (text: string, cls = 'font-serif text-base mt-3 leading-relaxed text-cream/90') => `<p class="${cls}">${text}</p>`
const h1 = (text: string) => `<h1 class="font-serif text-3xl font-bold text-cream">${esc(text)}</h1>`
const h2 = (text: string) => `<h2 class="font-serif text-xl font-semibold mt-6 text-cream">${esc(text)}</h2>`
const h3 = (text: string) => `<h3 class="font-mono text-xs uppercase tracking-widest text-marquee mt-4">${esc(text)}</h3>`
const ul = (items: string[]) => `<ul class="font-mono text-sm mt-2 space-y-1">${items.map(i => `<li>${i}</li>`).join('')}</ul>`
/** The page title without " | Da MoVies". */
const heading = (meta: PageMeta, reg: SeoRegistry) => meta.title.replace(` | ${reg.site.name}`, '')

/** Header, nav and footer around `main`, as the app's Page frame has them. */
export function frame(reg: SeoRegistry, main: string, { headline = false, wide = false } = {}): string {
  const tag = headline ? 'h1' : 'div'
  return [
    `<div class="${wide ? 'max-w-6xl' : 'max-w-3xl'} mx-auto px-4 py-6">`,
    '<header class="mb-6">',
    `<${tag} class="border-y-4 border-double border-marquee py-3 text-center font-normal">`,
    `<a href="/" class="font-display text-3xl sm:text-4xl tracking-wide text-marquee">${esc(reg.site.name)}</a>`,
    `<span class="block font-mono text-[11px] text-muted tracking-widest uppercase mt-1">${esc(reg.site.tagline)}</span>`,
    `</${tag}>`,
    `<nav aria-label="site" class="mt-3 flex flex-wrap justify-center gap-x-4 gap-y-1 font-mono text-xs uppercase tracking-wider">${NAV.map(([href, label]) => `<a href="${href}" class="text-muted hover:text-marquee">${label}</a>`).join('')}</nav>`,
    '</header>',
    `<main>${main}</main>`,
    '<footer class="mt-12 pt-4 border-t border-line font-mono text-[10px] text-muted text-center">',
    '<div class="mb-2"><a href="/newsletter" class="underline">Get the week\'s films by email every Thursday evening</a></div>',
    "<div>Showtimes come straight from each theater's own listings; always confirm with the box office.</div>",
    '<div class="mt-1">Posters and film details may come from <a href="https://www.themoviedb.org/" rel="noreferrer" class="underline">TMDB</a>. This site uses the TMDB API but is not endorsed or certified by TMDB.</div>',
    '</footer>',
    '</div>',
  ].join('')
}

/** One line of a day's listing: time, film, theater, format, linking to the screening page. */
function screeningLine(s: ScreeningLd, reg: SeoRegistry, withTheater: boolean): string {
  const extras = [withTheater ? shortName(reg, s.theater) : null, formatLabel(s.format), s.series].filter(Boolean) as string[]
  return `${esc(timeInDC(s.start_at))} · <a href="/screening/${esc(s.id)}" class="underline text-cream">${esc(filmName(s))}</a>` +
    (s.director ? ` <span class="text-muted">dir. ${esc(s.director)}</span>` : '') +
    (extras.length ? ` · ${esc(extras.join(' · '))}` : '')
}

/** Screenings grouped under a heading per DC day, soonest first. */
export function byDay(screenings: ScreeningLd[], reg: SeoRegistry, { withTheater = true } = {}): string {
  if (!screenings.length) return p('Nothing listed yet.', 'font-mono text-xs text-muted mt-3')
  const days = new Map<string, ScreeningLd[]>()
  for (const s of [...screenings].sort((a, b) => a.start_at.localeCompare(b.start_at))) {
    const key = dcDayKey(s.start_at)
    days.set(key, [...(days.get(key) ?? []), s])
  }
  return [...days.values()].map(list =>
    `<section>${h3(DAY_LABEL.format(new Date(list[0].start_at)))}${ul(list.map(s => screeningLine(s, reg, withTheater)))}</section>`).join('')
}

/** One entry per film: its soonest screening, director, how many showtimes and where. Most showtimes first. */
export function byFilm(screenings: ScreeningLd[], reg: SeoRegistry): string {
  if (!screenings.length) return p('Nothing listed yet.', 'font-mono text-xs text-muted mt-3')
  const films = new Map<string, ScreeningLd[]>()
  for (const s of [...screenings].sort((a, b) => a.start_at.localeCompare(b.start_at))) {
    const key = `${s.title.trim().toLowerCase()}|${s.film_year ?? ''}`
    films.set(key, [...(films.get(key) ?? []), s])
  }
  const sorted = [...films.values()].sort((a, b) => b.length - a.length || a[0].title.localeCompare(b[0].title))
  return p(`${sorted.length} film${sorted.length === 1 ? '' : 's'}, ${screenings.length} showtime${screenings.length === 1 ? '' : 's'}.`, 'font-mono text-xs text-muted mt-3') +
    ul(sorted.map(list => {
      const first = list[0]
      const theaters = [...new Set(list.map(s => shortName(reg, s.theater)))]
      const days = [...new Set(list.map(s => SHORT_DAY.format(new Date(s.start_at))))]
      return `<a href="/screening/${esc(first.id)}" class="underline text-cream">${esc(filmName(first))}</a>` +
        (first.director ? ` <span class="text-muted">dir. ${esc(first.director)}</span>` : '') +
        ` · ${list.length} showtime${list.length === 1 ? '' : 's'} at ${esc(theaters.join(', '))}` +
        ` · ${esc(days.length > 3 ? `${days[0]} to ${days[days.length - 1]}` : days.join(', '))}`
    }))
}

const theaterLink = (t: SeoTheater) =>
  `<a href="/theaters/${esc(t.slug)}" class="underline text-cream">${esc(t.name)}</a> <span class="text-muted">${esc(t.neighborhood)}</span>`

/** The covered theaters under a heading per area. */
export function theatersByArea(reg: SeoRegistry): string {
  return reg.areas.map(a => {
    const list = reg.theaters.filter(t => t.area === a.slug)
    if (!list.length) return ''
    return `<section>${h2(a.name)}${ul(list.map(theaterLink))}<p class="font-mono text-xs mt-1"><a href="/areas/${esc(a.slug)}" class="underline text-muted">What's on in ${esc(a.name)}</a></p></section>`
  }).join('')
}

// ---------- pages ----------

export type BodyInput =
  | { kind: 'films'; meta: PageMeta; screenings: ScreeningLd[]; headline?: boolean }
  | { kind: 'days'; meta: PageMeta; screenings: ScreeningLd[]; headline?: boolean }
  | { kind: 'theaters'; meta: PageMeta }
  | { kind: 'theater'; meta: PageMeta; theater: SeoTheater; upcoming: ScreeningLd[] }
  | { kind: 'areas'; meta: PageMeta }
  | { kind: 'area'; meta: PageMeta; area: SeoArea; upcoming: ScreeningLd[] }
  | { kind: 'screening'; meta: PageMeta; screening: ScreeningLd }
  | { kind: 'about'; meta: PageMeta; sources: Array<{ name: string; url: string }> }
  | { kind: 'text'; meta: PageMeta }

/** The HTML that goes inside <div id="root"> for a page. */
export function renderBody(input: BodyInput, reg: SeoRegistry): string {
  const { meta } = input
  const intro = p(esc(meta.description))
  switch (input.kind) {
    case 'films':
    case 'days': {
      // the poster wall, calendar and week feed have no heading of their own: the masthead is the <h1>
      const list = input.kind === 'films' ? byFilm(input.screenings, reg) : byDay(input.screenings, reg)
      return frame(reg, `${h2(heading(meta, reg))}${intro}${list}`, { headline: input.headline ?? true, wide: input.kind === 'films' })
    }
    case 'theaters':
      return frame(reg, `${h1(heading(meta, reg))}${intro}${p('<a href="/map" class="underline">See them on the map</a>.')}${theatersByArea(reg)}`)
    case 'theater': {
      const t = input.theater
      const area = reg.areas.find(a => a.slug === t.area)
      return frame(reg, [
        '<p class="font-mono text-xs"><a href="/theaters" class="underline text-muted">← all theaters</a></p>',
        h1(t.name),
        p(`${esc(t.address)} · ${esc(t.neighborhood)}${area ? ` · <a href="/areas/${esc(area.slug)}" class="underline">${esc(area.name)}</a>` : ''}${isWeb(t.url) ? ` · ${external(t.url, 'website')}` : ''}`, 'font-mono text-xs text-muted mt-2'),
        t.notes ? p(esc(t.notes)) : '',
        h2('Upcoming'),
        byDay(input.upcoming, reg, { withTheater: false }),
      ].join(''))
    }
    case 'areas':
      return frame(reg, `${h1(heading(meta, reg))}${intro}${ul(reg.areas.map(a => {
        const n = reg.theaters.filter(t => t.area === a.slug).length
        return `<a href="/areas/${esc(a.slug)}" class="underline text-cream">${esc(a.name)}</a> <span class="text-muted">${n} theater${n === 1 ? '' : 's'}</span>${a.blurb ? `<br />${esc(a.blurb)}` : ''}`
      }))}`)
    case 'area': {
      const a = input.area
      const list = reg.theaters.filter(t => t.area === a.slug)
      return frame(reg, [
        '<p class="font-mono text-xs"><a href="/areas" class="underline text-muted">← all areas</a></p>',
        h1(`Movies in ${a.name}`),
        a.blurb ? p(esc(a.blurb)) : '',
        list.length ? ul(list.map(theaterLink)) : '',
        h2('Upcoming'),
        byDay(input.upcoming, reg),
      ].join(''))
    }
    case 'screening': {
      const s = input.screening
      const t = theaterOf(reg, s.theater)
      const facts = [s.director ? `dir. ${s.director}` : null, s.runtime_min ? `${s.runtime_min} min` : null, formatLabel(s.format), s.series, s.cost_text].filter(Boolean) as string[]
      return frame(reg, [
        '<p class="font-mono text-xs"><a href="/week" class="underline text-muted">← listings</a></p>',
        h1(filmName(s)),
        facts.length ? p(esc(facts.join(' · ')), 'font-mono text-xs text-muted mt-2') : '',
        p(`<time datetime="${esc(s.start_at)}">${esc(whenInDC(s.start_at))}</time> (Washington, DC time)`, 'font-serif text-lg mt-3 text-cream'),
        p(t ? `<a href="/theaters/${esc(t.slug)}" class="underline">${esc(t.name)}</a> · ${esc(t.address)}` : esc(s.theater), 'font-mono text-xs mt-1'),
        s.description ? p(esc(s.description)) : '',
        isWeb(s.url) ? p(external(s.url, 'Tickets & details →'), 'font-mono text-sm mt-4') : '',
      ].join(''))
    }
    case 'about':
      return frame(reg, [
        h1('About'),
        p(esc(aboutLead(reg.site.name, reg.theaters.length))),
        p(`It is modeled on Los Angeles's ${external(ABOUT_REVIVAL_HOUSES_URL, 'Revival Houses')}. ${esc(ABOUT_METHOD)}`),
        h2('Sources'),
        ul(input.sources.filter(s => isWeb(s.url)).map(s => external(s.url, s.name))),
        h2('Missing a theater?'),
        p(esc(ABOUT_ADD_THEATER)),
      ].join(''))
    case 'text':
      return frame(reg, `${h1(heading(meta, reg))}${intro}`)
  }
}
