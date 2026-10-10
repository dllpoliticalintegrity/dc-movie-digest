// @ts-expect-error — yaml plugin transforms the import to JSON at build time
import siteYaml from '../../scripts/site.yaml'

export type Site = {
  name: string
  tagline: string
  url: string
  /** the Substack publication, '' until it exists */
  substack_url: string
}

export const SITE: Site = siteYaml as Site

/** Substack publication URL without a trailing slash, or '' when there is none yet. */
export const SUBSTACK_URL: string = (SITE.substack_url ?? '').trim().replace(/\/+$/, '')

/** Substack's own signup form, meant to be shown in an iframe. */
export function substackEmbedUrl(): string {
  return `${SUBSTACK_URL}/embed`
}
