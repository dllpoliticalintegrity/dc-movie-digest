import { abbrev } from './abbrev'
// @ts-expect-error — yaml plugin transforms the import to JSON at build time
import theatersYaml from '../../scripts/theaters.yaml'
// @ts-expect-error — yaml plugin transforms the import to JSON at build time
import areasYaml from '../../scripts/areas.yaml'
// @ts-expect-error — yaml plugin transforms the import to JSON at build time
import sourcesYaml from '../../scripts/sources.yaml'

export type Theater = {
  slug: string
  name: string
  short_name: string
  /** very short label for calendar cells, e.g. "AFI", "AlamoCC" */
  code?: string
  address: string
  /** WGS84 coordinates, filled by scripts/geocode_theaters.py */
  lat?: number
  lng?: number
  neighborhood: string
  area: string
  url: string
  kind: 'indoor' | 'outdoor'
  /** chain multiplex (AMC, Regal): by default only its special screenings are listed */
  multiplex?: boolean
  /** Fandango's theater id, for the multiplex scrapers */
  fandango_id?: string
  source: string | null
  enabled: boolean
  notes?: string
}

export type Area = {
  slug: string
  name: string
  blurb?: string
}

export type SourceMeta = {
  key: string
  name: string
  url: string
  schedule: string
  module: string
  enabled: boolean
}

export const AREAS: Area[] = areasYaml as Area[]
export const SOURCES: SourceMeta[] = (sourcesYaml as SourceMeta[]).filter(s => s.enabled)

const enabledSources = new Set(SOURCES.map(s => s.key))

/** Theaters shown on the site: flagged enabled and backed by an enabled scraper. */
export const THEATERS: Theater[] = (theatersYaml as Theater[])
  .filter(t => t.enabled && t.source && enabledSources.has(t.source))
  .sort((a, b) => a.short_name.localeCompare(b.short_name))

/** Every theater in the registry, including ones without a scraper yet. */
export const ALL_THEATERS: Theater[] = theatersYaml as Theater[]

const bySlug = new Map(ALL_THEATERS.map(t => [t.slug, t]))

export function theaterBySlug(slug: string): Theater | undefined {
  return bySlug.get(slug)
}

export function theaterName(slug: string, short = true): string {
  const t = bySlug.get(slug)
  if (!t) return slug
  return short ? t.short_name : t.name
}

/** Shortest label for a theater, for calendar cells: the registry code, else an abbreviation of the short name. */
export function theaterCode(slug: string): string {
  const t = bySlug.get(slug)
  if (!t) return slug
  return t.code ?? abbrev(t.short_name)
}

/** Slugs of the multiplexes on the site. */
export const MULTIPLEX_SLUGS: string[] = THEATERS.filter(t => t.multiplex).map(t => t.slug)

/** What a visitor sees until they pick theaters themselves: everything but the chain multiplexes. */
export const DEFAULT_THEATER_SLUGS: string[] = THEATERS.filter(t => !t.multiplex).map(t => t.slug)

export function isDefaultSelection(list: string[] | null): boolean {
  if (list === null || list.length !== DEFAULT_THEATER_SLUGS.length) return false
  const set = new Set(list)
  return DEFAULT_THEATER_SLUGS.every(s => set.has(s))
}

export function isMultiplex(slug: string): boolean {
  return bySlug.get(slug)?.multiplex === true
}

/** How much of a multiplex's schedule to list: only its special screenings, or every showtime. */
export type MultiplexMode = 'specials' | 'all'

export function isMultiplexMode(s: string | null | undefined): s is MultiplexMode {
  return s === 'specials' || s === 'all'
}

/**
 * PostgREST `or` filter that keeps every non-multiplex screening and, at a
 * multiplex, only the special ones: a series (Fathom Events, re-releases,
 * repertory bookings), a film print, or a film at least two years old.
 * Returns null when the query covers no multiplex, so nothing is added.
 */
export function multiplexSpecialsFilter(theaters: string[] | undefined, now: Date = new Date()): string | null {
  const inScope = theaters ? MULTIPLEX_SLUGS.filter(s => theaters.includes(s)) : MULTIPLEX_SLUGS
  if (inScope.length === 0) return null
  return [
    `theater.not.in.(${inScope.join(',')})`,
    'series.not.is.null',
    'format.in.(35mm,70mm,16mm,imax70)',
    `film_year.lte.${now.getFullYear() - 2}`,
  ].join(',')
}

export function areaBySlug(slug: string): Area | undefined {
  return AREAS.find(a => a.slug === slug)
}

export function theatersInArea(areaSlug: string): Theater[] {
  return THEATERS.filter(t => t.area === areaSlug)
}
