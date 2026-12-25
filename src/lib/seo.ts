/**
 * Page metadata (title, description, canonical URL, Open Graph image) for
 * every route, shared by the Cloudflare Worker, which writes it into the HTML
 * it serves to crawlers and link previews, and by the browser, which only
 * updates the document title as the visitor moves between pages.
 *
 * Pure: the registry (site, theaters, areas) comes in as plain data, so the
 * same code runs in the Worker (YAML parsed at deploy) and in the SPA (YAML
 * bundled by Vite). Nothing here may import the YAML-backed modules.
 */
import type { ScreeningRow } from './supabase-types'
import { formatLabel } from './formats'
import { DC_TIMEZONE } from './dates'
import { filmRun, isFilmSlug, type Film, type FilmDetails, type FilmFacts } from './filmPages'
import { theaterAbout } from './theaterInfo'

export type SeoSite = { name: string; url: string; tagline: string; alternate_names?: string[]; profiles?: string[]; facebook_app_id?: string; cloudflare_analytics_token?: string }
export type SeoTheater = {
  slug: string
  name: string
  short_name: string
  address: string
  neighborhood: string
  area: string
  url: string
  notes?: string
  multiplex?: boolean
  lat?: number
  lng?: number
}
export type SeoArea = { slug: string; name: string; blurb?: string }
export type SeoRegistry = { site: SeoSite; theaters: SeoTheater[]; areas: SeoArea[] }

export type PageMeta = {
  title: string
  description: string
  /** absolute URL, without query string */
  canonical: string
  /** absolute URL of the preview image */
  image: string
  /** what the preview image shows */
  imageAlt: string
  /** pixel size of the preview image, when known (Facebook and LinkedIn need it to show the image on the first share) */
  imageWidth?: number
  imageHeight?: number
  /** Open Graph object type */
  type: 'website' | 'article'
  /** ask crawlers to leave the page out of the index (a missing theater, an unknown screening) */
  noindex?: boolean
  /** HTTP status the Worker should answer with */
  status: number
  /** the route needs a screening row from the database before the title is known */
  screeningId?: string
  /** the route is a film's page: its title needs the film's screenings from the database */
  filmSlug?: string
}

/** Everything the home page and the fallbacks say about the site. */
export const DEFAULT_DESCRIPTION =
  'Repertory, art-house and museum film showtimes around Washington, DC: 35mm prints, restorations and one-night-only shows, collected daily from each theater.'

/** Search engines cut descriptions at about this many characters. */
export const DESCRIPTION_MAX = 160

/** Site-wide preview image (the logo, 1200×630), under /public. */
export const OG_IMAGE_PATH = '/og.png'
export const OG_IMAGE_WIDTH = 1200
export const OG_IMAGE_HEIGHT = 630

export { DC_TIMEZONE }

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

const trimSlash = (s: string) => s.replace(/\/+$/, '')

/** Cut a description to about `max` characters at a word boundary. */
export function clip(text: string, max = DESCRIPTION_MAX): string {
  const t = text.replace(/\s+/g, ' ').trim()
  if (t.length <= max) return t
  const cut = t.slice(0, max - 1)
  const at = cut.lastIndexOf(' ')
  return `${(at > max / 2 ? cut.slice(0, at) : cut).replace(/[,;:.\s]+$/, '')}…`
}

/** "October 12, 2026" for a YYYY-MM-DD string (no timezone involved). */
function longDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number)
  return `${MONTHS[m - 1]} ${d}, ${y}`
}

function monthName(yyyymm: string): string {
  const [y, m] = yyyymm.split('-').map(Number)
  return `${MONTHS[m - 1]} ${y}`
}

const isIsoDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s
const isYearMonth = (s: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(s)

/** Metadata for a pathname. Screening pages need the row too: see `screeningMeta`. */
export function routeMeta(pathname: string, reg: SeoRegistry): PageMeta {
  const site = trimSlash(reg.site.url)
  const path = pathname.length > 1 ? trimSlash(pathname) : '/'
  const base: PageMeta = {
    title: `${reg.site.name}: Repertory & Art-House Movie Showtimes in Washington, DC`,
    description: DEFAULT_DESCRIPTION,
    canonical: `${site}${path === '/' ? '' : path}`,
    image: `${site}${OG_IMAGE_PATH}`,
    imageAlt: `${reg.site.name}: ${reg.site.tagline}`,
    imageWidth: OG_IMAGE_WIDTH,
    imageHeight: OG_IMAGE_HEIGHT,
    type: 'website',
    status: 200,
  }
  const titled = (title: string, description = DEFAULT_DESCRIPTION, extra: Partial<PageMeta> = {}): PageMeta =>
    ({ ...base, title: `${title} | ${reg.site.name}`, description: clip(description), ...extra })
  const missing = (what: string): PageMeta => titled('Not found', `No ${what} by that name.`, { noindex: true, status: 404 })

  const parts = path.split('/').filter(Boolean)
  const [head, arg] = parts
  if (parts.length === 0) return base
  if (parts.length > 2) return missing('page')

  switch (head) {
    case 'calendar':
      if (arg) return missing('page')
      return titled("This month's movies in DC: calendar", `Every repertory, art-house and museum screening around Washington, DC this month, one calendar cell per day, with each day's films and theaters.`)
    case 'month':
      if (!arg || !isYearMonth(arg)) return missing('page')
      return titled(`Movies in DC in ${monthName(arg)}`, `Every repertory, art-house and museum screening around Washington, DC in ${monthName(arg)}, one calendar cell per day, with showtimes and theaters.`)
    case 'week':
      if (!arg) return titled("This week's movies in DC", 'Repertory, art-house and museum screenings around Washington, DC this week, day by day, with showtimes and theaters, updated every morning.')
      if (!isIsoDate(arg)) return missing('page')
      return titled(`Movies in DC, week of ${longDate(arg)}`, `Repertory, art-house and museum screenings around Washington, DC for the week of ${longDate(arg)}, day by day with showtimes and theaters.`)
    case 'posters':
      if (!arg) return routeMeta('/', reg)   // /posters redirects to /, the poster wall
      if (!isIsoDate(arg)) return missing('page')
      return titled(`Films in DC, week of ${longDate(arg)}: posters`, `A poster for every film showing around Washington, DC in the week of ${longDate(arg)}, with each film's showtimes and theaters.`)
    case 'theaters':
      if (!arg) return titled('DC-area theaters: repertory, art house, museums', `The ${reg.theaters.length} DC-area repertory, art-house, museum and chain theaters whose listings feed ${reg.site.name}, grouped by part of town, each with its upcoming showtimes.`)
      return theaterMeta(arg, reg) ?? missing('theater')
    case 'areas':
      if (!arg) return titled('Movies by area', 'Repertory, art-house and museum screenings around Washington, DC, grouped by part of town, so you can see what is showing near you.')
      return areaMeta(arg, reg) ?? missing('area')
    case 'screening':
      if (!arg) return missing('page')
      return titled('Screening', DEFAULT_DESCRIPTION, { screeningId: arg, type: 'article' })
    case 'films':
      if (!arg || !isFilmSlug(arg)) return missing('film')
      return titled('Film showtimes', DEFAULT_DESCRIPTION, { filmSlug: arg })
    case 'map':
      if (arg) return missing('page')
      return titled('Theater map', `Every repertory, art-house, museum and chain theater covered by ${reg.site.name} on a map of Washington, DC and its suburbs, by neighborhood.`)
    case 'about':
      if (arg) return missing('page')
      return titled('About: a daily guide to DC repertory cinema', `How ${reg.site.name} collects repertory, art-house and museum showtimes around Washington, DC every morning, where each listing comes from, and how to add a theater.`)
    case 'newsletter':
      if (arg === 'thanks') return titled('Check your inbox', 'You signed up for the newsletter; a confirmation email is on its way.', { noindex: true })
      if (arg) return missing('page')
      return titled('The newsletter: DC repertory films by email', `Two short, free emails: the week ahead on Sunday evening and the weekend on Thursday, with the re-releases, repertory and special screenings around DC.`)
    case 'instagram':
      if (arg) return missing('page')
      return titled('Instagram posts', "The Instagram images and captions for today, tomorrow and the week, to download.", { noindex: true })
    default:
      return missing('page')
  }
}

function theaterMeta(slug: string, reg: SeoRegistry): PageMeta | null {
  const t = reg.theaters.find(x => x.slug === slug)
  if (!t) return null
  const m = routeMeta('/', reg)
  const about = theaterAbout(t)
  return {
    ...m,
    title: `${t.name}: showtimes and upcoming films | ${reg.site.name}`,
    description: clip(`Showtimes at ${t.name}, ${t.address}, updated daily.${about ? ` ${about.replace(/\.?$/, '.')}` : ''}`),
    canonical: `${trimSlash(reg.site.url)}/theaters/${t.slug}`,
  }
}

function areaMeta(slug: string, reg: SeoRegistry): PageMeta | null {
  const a = reg.areas.find(x => x.slug === slug)
  if (!a) return null
  const theaters = reg.theaters.filter(t => t.area === a.slug).map(t => t.short_name)
  const m = routeMeta('/', reg)
  return {
    ...m,
    title: `Movies in ${a.name} | ${reg.site.name}`,
    description: clip(`${a.blurb ? `${a.blurb.replace(/\.?$/, '.')} ` : ''}${theaters.length ? `Upcoming screenings at ${theaters.join(', ')}.` : 'No covered theater yet.'}`),
    canonical: `${trimSlash(reg.site.url)}/areas/${a.slug}`,
  }
}

export type SeoScreening = Pick<ScreeningRow, 'id' | 'title' | 'film_year' | 'director' | 'runtime_min' | 'format' | 'series' | 'description' | 'start_at' | 'theater' | 'cost_text' | 'poster_url' | 'tmdb_poster'>

/** "Fri, Oct 17, 7:30pm" in DC's timezone. */
export function whenInDC(iso: string): string {
  const d = new Date(iso)
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: DC_TIMEZONE, weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true }).formatToParts(d)
  const get = (type: string) => parts.find(p => p.type === type)?.value ?? ''
  const minute = get('minute')
  const time = `${get('hour')}${minute === '00' ? '' : `:${minute}`}${get('dayPeriod').toLowerCase()}`
  return `${get('weekday')}, ${get('month')} ${get('day')}, ${time}`
}

/** Metadata for one screening's page, once its row is known. */
export function screeningMeta(s: SeoScreening, reg: SeoRegistry): PageMeta {
  const theater = reg.theaters.find(t => t.slug === s.theater)
  const film = `${s.title}${s.film_year ? ` (${s.film_year})` : ''}`
  const where = theater?.short_name ?? s.theater
  const facts = [
    s.series ? s.series : null,
    s.director ? `directed by ${s.director}` : null,
    s.runtime_min ? `${s.runtime_min} min` : null,
    formatLabel(s.format),
    s.cost_text,
  ].filter(Boolean).join(' · ')
  const lead = `${film} at ${theater?.name ?? where} on ${whenInDC(s.start_at)}${facts ? ` (${facts})` : ''}.`
  return {
    title: `${film} at ${where}, ${whenInDC(s.start_at)} | ${reg.site.name}`,
    description: clip(`${lead} ${s.description ?? ''}`),
    canonical: `${trimSlash(reg.site.url)}/screening/${s.id}`,
    ...previewImage(s.tmdb_poster || s.poster_url, film, reg),
    type: 'article',
    status: 200,
  }
}

/** The poster when there is one (its size is not known here), else the logo. */
function previewImage(poster: string | null, film: string, reg: SeoRegistry): Pick<PageMeta, 'image' | 'imageAlt' | 'imageWidth' | 'imageHeight'> {
  return poster && /^https?:\/\//.test(poster)
    ? { image: poster, imageAlt: `Poster for ${film}` }
    : { image: `${trimSlash(reg.site.url)}${OG_IMAGE_PATH}`, imageAlt: `${reg.site.name}: ${reg.site.tagline}`, imageWidth: OG_IMAGE_WIDTH, imageHeight: OG_IMAGE_HEIGHT }
}

/** Metadata for a film's page, once its screenings are known. Out of the index while the film is not showing. */
export function filmMeta(film: Film<FilmDetails>, facts: FilmFacts<FilmDetails>, reg: SeoRegistry): PageMeta {
  const at = facts.theaters.slice(0, 3).map(t => reg.theaters.find(x => x.slug === t.slug)?.short_name ?? t.slug)
  const more = facts.theaters.length - at.length
  const where = at.length ? ` Playing at ${at.join(', ')}${more > 0 ? ` and ${more} more` : ''}.` : ''
  const run = filmRun(film, facts)
  return {
    title: `${facts.name} showtimes in Washington, DC | ${reg.site.name}`,
    description: clip(`${facts.name}${facts.director ? `, directed by ${facts.director}` : ''}: ${run.replace(/\.?$/, '.')}${where} ${facts.description ?? ''}`),
    canonical: `${trimSlash(reg.site.url)}/films/${film.slug}`,
    ...previewImage(facts.poster, facts.name, reg),
    type: 'website',
    status: 200,
    ...(facts.upcoming.length ? {} : { noindex: true }),
  }
}
