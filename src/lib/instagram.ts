/** The day's Instagram post, as scripts/instagram/export.py publishes it to Supabase Storage. */
export type InstagramPost = {
  /** the day the post is for, YYYY-MM-DD (Eastern time) */
  date: string
  /** image paths inside the bucket, in carousel order */
  images: string[]
  caption: string
  pick?: string | null
  generated_at?: string
}

const BUCKET = 'instagram'

export function storageBase(): string {
  return `${String(import.meta.env.VITE_SUPABASE_URL ?? '').replace(/\/+$/, '')}/storage/v1/object/public/${BUCKET}`
}

export function imageUrl(path: string): string {
  return `${storageBase()}/${path}`
}

/** A link that saves the image under a readable name instead of opening it. */
export function downloadUrl(path: string): string {
  return `${imageUrl(path)}?download=${encodeURIComponent(`damovies-${path.replace('/', '-')}`)}`
}

/** The latest post, or null when none has been published. The query string keeps a cached copy from hiding today's. */
export async function fetchLatestPost(now: Date = new Date()): Promise<InstagramPost | null> {
  const res = await fetch(`${storageBase()}/latest.json?t=${Math.floor(now.getTime() / 300_000)}`)
  if (!res.ok) return null
  const post = (await res.json()) as InstagramPost
  return post && Array.isArray(post.images) && post.images.length > 0 && typeof post.date === 'string' ? post : null
}

/** Today's date in Washington, YYYY-MM-DD. */
export function todayEastern(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(now)
}

/** "Tuesday, November 24" */
export function longDay(iso: string): string {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' })
}

/** The images as files the phone's share sheet can take ("Save Images", or straight to Instagram). */
export async function fetchImageFiles(post: InstagramPost): Promise<File[]> {
  return Promise.all(post.images.map(async path => {
    const res = await fetch(imageUrl(path))
    if (!res.ok) throw new Error(`could not load ${path}`)
    return new File([await res.blob()], `damovies-${path.replace('/', '-')}`, { type: 'image/jpeg' })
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
