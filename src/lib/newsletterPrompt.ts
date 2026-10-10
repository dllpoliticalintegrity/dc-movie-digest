/**
 * When to show the newsletter signup prompt. The decision lives in
 * localStorage (per device): never again once someone has signed up, and not
 * for 60 days after a dismissal. Otherwise it appears 30 seconds into a
 * visit, counted from the first page (sessionStorage), so moving between
 * pages neither resets nor skips the wait. The header's Sign Up button opens
 * it at any time.
 */
const KEY = 'dcmd.newsletter'
const SINCE_KEY = 'dcmd.newsletter.since'
export const SNOOZE_DAYS = 60
export const PROMPT_DELAY_MS = 30_000
/** window event that opens the prompt right away (the Sign Up button) */
export const OPEN_EVENT = 'dcmd:newsletter-open'

type State = { subscribed?: boolean; dismissedAt?: string }

function read(): State {
  try {
    const raw = window.localStorage.getItem(KEY)
    return raw ? (JSON.parse(raw) as State) : {}
  } catch { return {} }
}

function write(state: State) {
  try { window.localStorage.setItem(KEY, JSON.stringify(state)) } catch { /* private mode etc. */ }
}

export function shouldPrompt(now: Date = new Date()): boolean {
  const s = read()
  if (s.subscribed) return false
  if (s.dismissedAt) {
    const since = (now.getTime() - new Date(s.dismissedAt).getTime()) / 86_400_000
    if (since < SNOOZE_DAYS) return false
  }
  return true
}

export function markDismissed(now: Date = new Date()) {
  write({ ...read(), dismissedAt: now.toISOString() })
}

export function markSubscribed() {
  write({ subscribed: true })
}

/** Milliseconds since the visit's first page (recorded on first call). */
export function visitElapsedMs(now: number = Date.now()): number {
  try {
    const raw = window.sessionStorage.getItem(SINCE_KEY)
    if (raw) return Math.max(0, now - Number(raw))
    window.sessionStorage.setItem(SINCE_KEY, String(now))
  } catch { /* fall through */ }
  return 0
}

/** Open the prompt now, from anywhere (the header's Sign Up button). */
export function openNewsletterPrompt() {
  window.dispatchEvent(new Event(OPEN_EVENT))
}
