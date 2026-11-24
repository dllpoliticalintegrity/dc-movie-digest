import { useEffect, useState } from 'react'
import { Page } from '@/components/layout/Page'
import { downloadUrl, fetchLatestPost, imageUrl, longDay, todayEastern, type InstagramPost } from '@/lib/instagram'

type State = { status: 'loading' } | { status: 'none' } | { status: 'ready'; post: InstagramPost }

/** The day's Instagram images and caption, to download and post by hand. */
export function InstagramPage() {
  const [state, setState] = useState<State>({ status: 'loading' })
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    let live = true
    fetchLatestPost()
      .then(post => { if (live) setState(post ? { status: 'ready', post } : { status: 'none' }) })
      .catch(() => { if (live) setState({ status: 'none' }) })
    return () => { live = false }
  }, [])

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setCopied(false)
    }
  }

  return (
    <Page>
      <h1 className="font-serif text-3xl font-bold text-cream">Today's Instagram post</h1>
      {state.status === 'loading' && <p className="font-mono text-xs text-muted mt-4">Loading…</p>}
      {state.status === 'none' && (
        <p role="status" className="font-serif text-base mt-3 leading-relaxed text-cream/90">
          No post has been generated yet. The images are built every morning after the showtimes update.
        </p>
      )}
      {state.status === 'ready' && (
        <>
          <p className="font-mono text-xs text-muted mt-2 uppercase tracking-widest">
            {longDay(state.post.date)}{state.post.pick ? ` · Pick: ${state.post.pick}` : ''}
          </p>
          {state.post.date !== todayEastern() && (
            <p role="alert" className="font-mono text-xs mt-3 p-2 border border-reel text-cream">
              This is the post for {longDay(state.post.date)}. Today's has not been generated, so these showtimes are out of date.
            </p>
          )}
          <p className="font-serif text-base mt-3 leading-relaxed text-cream/90">
            Download the images, add them to one Instagram post in this order, and paste the caption.
          </p>
          <ol className="mt-4 grid grid-cols-2 sm:grid-cols-3 gap-4 list-none p-0">
            {state.post.images.map((path, i) => (
              <li key={path}>
                <a href={imageUrl(path)} target="_blank" rel="noreferrer">
                  <img src={imageUrl(path)} alt={`Image ${i + 1} of ${state.post.images.length}`} width={1080} height={1350}
                    className="w-full h-auto border border-line" />
                </a>
                <a href={downloadUrl(path)} className="mt-2 block text-center font-mono text-xs uppercase tracking-widest bg-marquee text-screen px-2 py-2 hover:bg-cream">
                  Download {i + 1}
                </a>
              </li>
            ))}
          </ol>
          <div className="mt-8 flex items-baseline justify-between">
            <h2 className="font-serif text-xl font-semibold text-cream">Caption</h2>
            <button type="button" onClick={() => copy(state.post.caption)}
              className="font-mono text-xs uppercase tracking-widest border border-marquee text-marquee px-3 py-2 hover:bg-marquee hover:text-screen">
              {copied ? 'Copied' : 'Copy caption'}
            </button>
          </div>
          <pre className="mt-2 p-3 bg-card border border-line font-mono text-xs text-cream/90 whitespace-pre-wrap break-words">{state.post.caption}</pre>
        </>
      )}
    </Page>
  )
}
