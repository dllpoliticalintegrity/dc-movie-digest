/**
 * When to show the newsletter signup prompt. The decision lives in
 * localStorage (per device): never again once someone says they subscribed,
 * and not for 60 days after a dismissal. First-time visitors see it after a
 * short delay, or at once on their second page view of the session.
 */
const KEY = 'dcmd.newsletter'
const VIEWS_KEY = 'dcmd.newsletter.views'
export const SNOOZE_DAYS = 60
export const PROMPT_DELAY_MS = 20_000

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

/** Count this page view in the session; returns the new count (1 on the first page). */
export function countPageView(): number {
  try {
    const n = Number(window.sessionStorage.getItem(VIEWS_KEY) ?? '0') + 1
    window.sessionStorage.setItem(VIEWS_KEY, String(n))
    return n
  } catch { return 1 }
}
