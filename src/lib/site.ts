import siteYaml from '../../scripts/site.yaml'

export type Site = {
  name: string
  tagline: string
  url: string
  /** Facebook App ID for the fb:app_id tag; '' leaves it out */
  facebook_app_id?: string
  newsletter?: {
    /** Buttondown username, '' until the newsletter exists */
    username?: string
    /** public archive, defaults to buttondown.com/<username> */
    archive_url?: string
  }
}

export const SITE: Site = siteYaml as Site

const trim = (s: string | undefined) => (s ?? '').trim().replace(/\/+$/, '')

/** Buttondown username, '' when the newsletter is not set up yet. */
export const NEWSLETTER_USERNAME: string = trim(SITE.newsletter?.username)
export const NEWSLETTER_ENABLED: boolean = NEWSLETTER_USERNAME !== ''
/** The site's own signup endpoint (the Worker creates the subscriber through Buttondown's API). */
export const NEWSLETTER_SUBSCRIBE_ACTION = '/api/subscribe'
/** The newsletter's public page and archive. */
export const NEWSLETTER_ARCHIVE_URL: string = trim(SITE.newsletter?.archive_url) || `https://buttondown.com/${NEWSLETTER_USERNAME}`
