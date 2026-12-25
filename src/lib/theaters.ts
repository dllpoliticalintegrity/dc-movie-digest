import { abbrev } from './abbrev'
import { specialsOrFilter } from './specials'
import theatersYaml from '../../scripts/theaters.yaml'
import areasYaml from '../../scripts/areas.yaml'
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
  /** first-run theater (AMC, Regal, LOOK, Angelika): by default only its special screenings are listed */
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

/**
 * Every theater but the first-run chains: the filter panel's "no chains" preset.
 * Visitors see every theater by default; the chains contribute only their
 * special screenings unless asked for every showtime.
 */
export const NO_CHAIN_SLUGS: string[] = THEATERS.filter(t => !t.multiplex).map(t => t.slug)

export function isNoChainSelection(list: string[] | null): boolean {
  if (list === null || list.length !== NO_CHAIN_SLUGS.length) return false
  const set = new Set(list)
  return NO_CHAIN_SLUGS.every(s => set.has(s))
}

/** The first-run chains on the site, by the first word of their theaters' names: AMC, Regal, LOOK, Angelika. */
export const MULTIPLEX_CHAINS: string[] = [...new Set(THEATERS.filter(t => t.multiplex).map(t => t.short_name.split(' ')[0]))]

/** "AMC, Regal, LOOK and Angelika" */
export function chainList(chains: string[] = MULTIPLEX_CHAINS): string {
  return chains.length <= 1 ? chains.join('') : `${chains.slice(0, -1).join(', ')} and ${chains[chains.length - 1]}`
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
 * The multiplex-specials filter for a query over `theaters` (undefined = every
 * theater); null when the query covers no multiplex, so nothing is added.
 */
export function multiplexSpecialsFilter(theaters: string[] | undefined, now: Date = new Date()): string | null {
  const inScope = theaters ? MULTIPLEX_SLUGS.filter(s => theaters.includes(s)) : MULTIPLEX_SLUGS
  return specialsOrFilter(inScope, now)
}

export function areaBySlug(slug: string): Area | undefined {
  return AREAS.find(a => a.slug === slug)
}

export function theatersInArea(areaSlug: string): Theater[] {
  return THEATERS.filter(t => t.area === areaSlug)
}

/** A map search for the theater: phones open it in their maps app. */
export function directionsUrl(t: Pick<Theater, 'name' | 'address'>): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${t.name}, ${t.address}`)}`
}
