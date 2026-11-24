import { useEffect, useRef, useState } from 'react'
import { Page } from '@/components/layout/Page'
import { canShareFiles, downloadUrl, fetchImageFiles, fetchLatestPost, imageUrl, longDay, todayEastern, type InstagramPost } from '@/lib/instagram'

type State = { status: 'loading' } | { status: 'none' } | { status: 'ready'; post: InstagramPost }

/** The day's Instagram images and caption, to download and post by hand. */
export function InstagramPage() {
  const [state, setState] = useState<State>({ status: 'loading' })
  const [copied, setCopied] = useState<'no' | 'yes' | 'failed'>('no')
  const [shareable] = useState(canShareFiles)
  const [shareNote, setShareNote] = useState('')
  const files = useRef<Promise<File[]> | null>(null)
  const captionRef = useRef<HTMLPreElement>(null)

  useEffect(() => {
    let live = true
    fetchLatestPost()
      .then(post => { if (live) setState(post ? { status: 'ready', post } : { status: 'none' }) })
      .catch(() => { if (live) setState({ status: 'none' }) })
    return () => { live = false }
  }, [])

  // On a phone, load the images ahead of the tap: the share sheet only opens straight after one.
  const post = state.status === 'ready' ? state.post : null
  useEffect(() => {
    if (post && shareable) {
      files.current = fetchImageFiles(post)
      files.current.catch(() => {})
    }
  }, [post, shareable])

  const share = async (p: InstagramPost) => {
    setShareNote('')
    try {
      files.current ??= fetchImageFiles(p)
      await navigator.share({ files: await files.current })
    } catch (e) {
      if ((e as Error)?.name === 'AbortError') return   // the share sheet was closed
      files.current = null
      setShareNote('That did not work here. Press and hold each image to save it, or use the Download buttons.')
    }
  }

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied('yes')
      setTimeout(() => setCopied('no'), 2000)
    } catch {
      // no clipboard access: select the caption so the phone's own Copy is one tap away
      const el = captionRef.current
      if (el) {
        const range = document.createRange()
        range.selectNodeContents(el)
        const sel = window.getSelection()
        sel?.removeAllRanges()
        sel?.addRange(range)
      }
      setCopied('failed')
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
            Save the images, add them to one Instagram post in this order, and paste the caption.
          </p>
          {shareable && (
            <div className="mt-4">
              <button type="button" onClick={() => share(state.post)}
                className="w-full min-h-12 font-mono text-sm uppercase tracking-widest bg-marquee text-screen px-4 py-3 hover:bg-cream">
                Save or share all {state.post.images.length} images
              </button>
              <p className="font-mono text-[11px] text-muted mt-2">
                Opens your phone's share menu: choose Save Images, or Instagram. You can also press and hold an image.
              </p>
              {shareNote && <p role="alert" className="font-mono text-xs mt-2 p-2 border border-reel text-cream">{shareNote}</p>}
            </div>
          )}
          <ol className="mt-4 grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4 list-none p-0">
            {state.post.images.map((path, i) => (
              <li key={path}>
                <a href={imageUrl(path)} target="_blank" rel="noreferrer">
                  <img src={imageUrl(path)} alt={`Image ${i + 1} of ${state.post.images.length}`} width={1080} height={1350}
                    className="w-full h-auto border border-line" />
                </a>
                <a href={downloadUrl(path)} className={`mt-2 flex items-center justify-center min-h-11 font-mono text-xs uppercase tracking-widest px-2 py-2 ${shareable ? 'border border-marquee text-marquee hover:bg-marquee hover:text-screen' : 'bg-marquee text-screen hover:bg-cream'}`}>
                  Download {i + 1}
                </a>
              </li>
            ))}
          </ol>
          <div className="mt-8 flex items-center justify-between gap-3">
            <h2 className="font-serif text-xl font-semibold text-cream">Caption</h2>
            <button type="button" onClick={() => copy(state.post.caption)}
              className="min-h-11 font-mono text-xs uppercase tracking-widest border border-marquee text-marquee px-4 py-2 hover:bg-marquee hover:text-screen">
              {copied === 'yes' ? 'Copied' : 'Copy caption'}
            </button>
          </div>
          {copied === 'failed' && (
            <p role="alert" className="font-mono text-xs mt-2 text-cream">The caption is selected below: tap Copy on it.</p>
          )}
          <pre ref={captionRef} className="mt-2 p-3 bg-card border border-line font-mono text-xs leading-relaxed text-cream/90 whitespace-pre-wrap break-words select-all">{state.post.caption}</pre>
        </>
      )}
    </Page>
  )
}
