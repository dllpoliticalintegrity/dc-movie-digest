/** One set of images with its caption: the day's post, the next day's, or the weekend's or week's highlights. */
export type PostSet = {
  key: 'today' | 'tomorrow' | 'weekend' | 'week'
  /** the day the set is for (the first day, for the week), YYYY-MM-DD in Eastern time */
  date: string
  /** last day of the weekend or week set */
  end?: string
  /** image paths inside the bucket, in carousel order: 4:5, for Instagram */
  images: string[]
  /** the same images at 9:16, for TikTok (absent before they existed) */
  tiktok?: string[]
  caption: string
  pick?: string | null
}

/** What scripts/instagram/export.py publishes to Supabase Storage as latest.json. */
export type InstagramPost = {
  date: string
  sets: PostSet[]
  generated_at?: string
}

const BUCKET = 'instagram'

export function storageBase(): string {
  return `${String(import.meta.env.VITE_SUPABASE_URL ?? '').replace(/\/+$/, '')}/storage/v1/object/public/${BUCKET}`
}

export function imageUrl(path: string): string {
  return `${storageBase()}/${path}`
}

export function fileName(path: string): string {
  return `damovies-${path.replaceAll('/', '-')}`
}

/** A link that saves the image under a readable name instead of opening it. */
export function downloadUrl(path: string): string {
  return `${imageUrl(path)}?download=${encodeURIComponent(fileName(path))}`
}

const isSet = (s: unknown): s is PostSet => {
  const x = s as PostSet
  return !!x && typeof x.date === 'string' && typeof x.caption === 'string' && Array.isArray(x.images) && x.images.length > 0
}

/** The latest post, or null when none has been published. The query string keeps a cached copy from hiding today's. */
export async function fetchLatestPost(now: Date = new Date()): Promise<InstagramPost | null> {
  const res = await fetch(`${storageBase()}/latest.json?t=${Math.floor(now.getTime() / 300_000)}`)
  if (!res.ok) return null
  const raw = await res.json()
  if (!raw || typeof raw.date !== 'string') return null
  // a latest.json from before the sets existed holds just the day's post
  const sets: PostSet[] = Array.isArray(raw.sets) ? raw.sets.filter(isSet) : [{ key: 'today', ...raw }].filter(isSet)
  return sets.length > 0 ? { date: raw.date, sets, generated_at: raw.generated_at } : null
}

/** Today's date in Washington, YYYY-MM-DD. */
export function todayEastern(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(now)
}

const at = (iso: string) => new Date(`${iso}T12:00:00Z`)

/** "Tuesday, November 24" */
export function longDay(iso: string): string {
  return at(iso).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' })
}

/** "November 24 – 30", or "November 28 – December 4" */
export function dayRange(start: string, end: string): string {
  const month = (iso: string) => at(iso).toLocaleDateString('en-US', { month: 'long', timeZone: 'UTC' })
  const day = (iso: string) => at(iso).getUTCDate()
  if (start === end) return `${month(start)} ${day(start)}`
  return month(start) === month(end) ? `${month(start)} ${day(start)} – ${day(end)}` : `${month(start)} ${day(start)} – ${month(end)} ${day(end)}`
}

/** The images as files the phone's share sheet can take ("Save Image", or straight to Instagram). */
export async function fetchImageFiles(paths: string[]): Promise<File[]> {
  return Promise.all(paths.map(async path => {
    const res = await fetch(imageUrl(path))
    if (!res.ok) throw new Error(`could not load ${path}`)
    return new File([await res.blob()], fileName(path), { type: 'image/jpeg' })
  }))
}

/** Whether this browser can hand image files to the share sheet (phones, mostly). */
export function canShareFiles(): boolean {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function' || typeof navigator.canShare !== 'function') return false
  try {
    return navigator.canShare({ files: [new File([''], 'x.jpg', { type: 'image/jpeg' })] })
  } catch {
    return false
  }
}

/**
 * iPhone or iPad. There a download link puts the file in the Files app, and
 * the share sheet's "Save Image" is the way into Photos; on Android a
 * downloaded image shows up in the gallery by itself.
 */
export function isIOS(): boolean {
  if (typeof navigator === 'undefined') return false
  return /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)
}

export type Format = 'instagram' | 'tiktok'

/** The images of a set in the chosen format, with their size; Instagram's when the set has no TikTok copies. */
export function imagesFor(set: PostSet, format: Format): { paths: string[]; width: number; height: number } {
  return format === 'tiktok' && set.tiktok?.length
    ? { paths: set.tiktok, width: 1080, height: 1920 }
    : { paths: set.images, width: 1080, height: 1350 }
}

const FORMAT_KEY = 'damovies.instagram.format'

/** The format this browser chose last time (Instagram until one is chosen). */
export function savedFormat(): Format {
  try {
    return localStorage.getItem(FORMAT_KEY) === 'tiktok' ? 'tiktok' : 'instagram'
  } catch {
    return 'instagram'
  }
}

export function saveFormat(format: Format): void {
  try {
    localStorage.setItem(FORMAT_KEY, format)
  } catch {
    // private mode or blocked storage: the choice lasts for this visit only
  }
}
