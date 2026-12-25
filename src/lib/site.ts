import siteYaml from '../../scripts/site.yaml'

export type Site = {
  name: string
  tagline: string
  url: string
  /** other names the site goes by, for search engines */
  alternate_names?: string[]
  /** the site's pages elsewhere (Instagram, the newsletter), for search engines */
  profiles?: string[]
  /** Facebook App ID for the fb:app_id tag; '' leaves it out */
  facebook_app_id?: string
  /** Cloudflare Web Analytics site token, used by the Worker; '' leaves the beacon out */
  cloudflare_analytics_token?: string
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
/** Buttondown's embeddable signup form (it carries Buttondown's spam check and sends the confirmation email). */
export const NEWSLETTER_EMBED_URL: string = `https://buttondown.com/${NEWSLETTER_USERNAME}?as_embed=true`
/** Buttondown's origin, for the message the thank-you page posts back to the embedding page. */
export const SITE_ORIGIN: string = trim(SITE.url)
/** window message the thank-you page sends its parent once someone has signed up through the embedded form */
export const SUBSCRIBED_MESSAGE = 'dcmd:subscribed'
/** The newsletter's public page and archive. */
export const NEWSLETTER_ARCHIVE_URL: string = trim(SITE.newsletter?.archive_url) || `https://buttondown.com/${NEWSLETTER_USERNAME}`
