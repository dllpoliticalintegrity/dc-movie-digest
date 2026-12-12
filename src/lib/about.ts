/**
 * The About page's text, shared by the page itself and by the Worker, which
 * writes the same words into the HTML it serves (worker/body.ts), so the two
 * cannot drift apart. Plain strings: the page adds the links.
 */

/** First paragraph. */
export function aboutLead(siteName: string, theaterCount: number): string {
  return `${siteName} is a daily-updated guide to repertory, art-house, museum and special film screenings ` +
    `around Washington, DC: the old prints, the restorations, the one-night-only shows that never make it ` +
    `onto the multiplex apps. It covers ${theaterCount} theaters, from the Mall's free museum auditoriums to AFI Silver.`
}

/** Second paragraph, after "It is modeled on Los Angeles's Revival Houses." */
export const ABOUT_METHOD =
  "Showtimes are collected every morning straight from each theater's own listings and shown without " +
  'editing, so a cancelled or sold-out show may still appear: always confirm with the box office.'

export const ABOUT_REVIVAL_HOUSES_URL = 'https://www.revivalhouses.com/'

export const ABOUT_ADD_THEATER =
  'Adding a venue is one scraper and one entry in the theater registry; see the README in the repository.'
