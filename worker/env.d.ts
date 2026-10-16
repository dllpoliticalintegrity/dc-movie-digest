// The little of the Workers runtime this Worker uses (the DOM lib covers
// Request/Response/URL/fetch). Regenerate a full set with `wrangler types`
// if it ever needs more.
interface Fetcher {
  fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>
}

interface ExecutionContext {
  waitUntil(promise: Promise<unknown>): void
  passThroughOnException(): void
}

interface Env {
  /** the Vite build in ./dist (wrangler.jsonc → assets.binding) */
  ASSETS: Fetcher
  /** Supabase project URL and anon key, set as Worker secrets by the deploy workflow */
  SUPABASE_URL?: string
  SUPABASE_ANON_KEY?: string
  /** Buttondown API key, for /api/subscribe */
  BUTTONDOWN_API_KEY?: string
  /** Cloudflare rate limiter for /api/subscribe (wrangler.jsonc → ratelimits) */
  SUBSCRIBE_LIMITER?: RateLimit
}

interface RateLimit {
  limit(options: { key: string }): Promise<{ success: boolean }>
}
