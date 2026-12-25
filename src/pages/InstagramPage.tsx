import { useEffect, useRef, useState } from 'react'
import { Page } from '@/components/layout/Page'
import {
  canShareFiles, dayRange, downloadUrl, fetchImageFiles, fetchLatestPost, imageUrl, imagesFor, isIOS, longDay, saveFormat, savedFormat,
  todayEastern, type Format, type InstagramPost, type PostSet,
} from '@/lib/instagram'

type State = { status: 'loading' } | { status: 'none' } | { status: 'ready'; post: InstagramPost }

const HEADINGS: Record<PostSet['key'], string> = { today: 'Today', tomorrow: 'Tomorrow', weekend: 'This weekend in DC', week: 'This week in DC' }
const FAILED = 'That did not work here. Press and hold the image and choose Save to Photos.'

/** One set: its images with a way to save each, and its caption with a copy button. */
function SetSection({ set, format, shareable, ios }: { set: PostSet; format: Format; shareable: boolean; ios: boolean }) {
  const { paths, width, height } = imagesFor(set, format)
  const [copied, setCopied] = useState<'no' | 'yes' | 'failed'>('no')
  const [note, setNote] = useState('')
  const files = useRef<Promise<File[]> | null>(null)
  const captionRef = useRef<HTMLPreElement>(null)

  // Load the images ahead of the tap: the share sheet only opens straight after one.
  useEffect(() => {
    if (shareable) {
      files.current = fetchImageFiles(paths)
      files.current.catch(() => {})
    }
  }, [paths, shareable])

  /** Hand all the images, or one of them, to the share sheet. */
  const share = async (index?: number) => {
    setNote('')
    try {
      files.current ??= fetchImageFiles(paths)
      const all = await files.current
      await navigator.share({ files: index === undefined ? all : [all[index]] })
    } catch (e) {
      if ((e as Error)?.name === 'AbortError') return   // the share sheet was closed
      files.current = null
      setNote(FAILED)
    }
  }

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(set.caption)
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

  const n = paths.length
  const when = set.end ? dayRange(set.date, set.end) : longDay(set.date)
  const solid = 'bg-marquee text-screen hover:bg-cream'
  const outline = 'border border-marquee text-marquee hover:bg-marquee hover:text-screen'
  return (
    <section aria-labelledby={`set-${set.key}`} className="mt-10 pt-6 border-t border-line first:mt-6">
      <h2 id={`set-${set.key}`} className="font-serif text-2xl font-bold text-cream">{HEADINGS[set.key]}</h2>
      <p className="font-mono text-xs text-muted mt-1 uppercase tracking-widest">
        {when}{set.pick ? ` · Pick: ${set.pick}` : ''}
      </p>
      {set.key === 'today' && set.date !== todayEastern() && (
        <p role="alert" className="font-mono text-xs mt-3 p-2 border border-reel text-cream">
          This is the post for {longDay(set.date)}. Today's has not been generated, so these showtimes are out of date.
        </p>
      )}
      {set.key === 'tomorrow' && (
        <p className="font-mono text-[11px] text-muted mt-2">
          Built from today's listings. It is rebuilt tomorrow morning, when theaters may have changed a showtime.
        </p>
      )}
      {shareable && (
        <div className="mt-4">
          <button type="button" onClick={() => share()}
            className={`w-full min-h-12 font-mono text-sm uppercase tracking-widest px-4 py-3 ${solid}`}>
            {ios ? `Save all ${n} to Photos` : `Save or share all ${n} images`}
          </button>
          <p className="font-mono text-[11px] text-muted mt-2">
            {ios
              ? `Opens the share menu: tap "Save ${n} Images" and they go to Photos. Or share straight to Instagram.`
              : 'Opens your phone\'s share menu. The Download buttons save each image to your gallery.'}
          </p>
        </div>
      )}
      {note && <p role="alert" className="font-mono text-xs mt-2 p-2 border border-reel text-cream">{note}</p>}
      <ol className="mt-4 grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4 list-none p-0">
        {paths.map((path, i) => (
          <li key={path}>
            <a href={imageUrl(path)} target="_blank" rel="noreferrer">
              <img src={imageUrl(path)} alt={`${HEADINGS[set.key]}, image ${i + 1} of ${n}`} width={width} height={height} loading="lazy"
                className="w-full h-auto border border-line" />
            </a>
            {ios && shareable ? (
              <button type="button" onClick={() => share(i)}
                className={`mt-2 w-full min-h-11 font-mono text-xs uppercase tracking-widest px-2 py-2 ${outline}`}>
                Save {i + 1} to Photos
              </button>
            ) : (
              <a href={downloadUrl(path)}
                className={`mt-2 flex items-center justify-center min-h-11 font-mono text-xs uppercase tracking-widest px-2 py-2 ${shareable ? outline : solid}`}>
                Download {i + 1}
              </a>
            )}
          </li>
        ))}
      </ol>
      <div className="mt-6 flex items-center justify-between gap-3">
        <h3 className="font-serif text-lg font-semibold text-cream">Caption</h3>
        <button type="button" onClick={copy}
          className={`min-h-11 font-mono text-xs uppercase tracking-widest px-4 py-2 ${outline}`}>
          {copied === 'yes' ? 'Copied' : 'Copy caption'}
        </button>
      </div>
      {copied === 'failed' && (
        <p role="alert" className="font-mono text-xs mt-2 text-cream">The caption is selected below: tap Copy on it.</p>
      )}
      <pre ref={captionRef} className="mt-2 p-3 bg-card border border-line font-mono text-xs leading-relaxed text-cream/90 whitespace-pre-wrap break-words select-all">{set.caption}</pre>
    </section>
  )
}

/** The Instagram images and captions (today, tomorrow, this weekend, this week), to save and post by hand. */
export function InstagramPage() {
  const [state, setState] = useState<State>({ status: 'loading' })
  const [shareable] = useState(canShareFiles)
  const [ios] = useState(isIOS)
  const [format, setFormat] = useState<Format>(savedFormat)
  const choose = (f: Format) => { setFormat(f); saveFormat(f) }

  useEffect(() => {
    let live = true
    fetchLatestPost()
      .then(post => { if (live) setState(post ? { status: 'ready', post } : { status: 'none' }) })
      .catch(() => { if (live) setState({ status: 'none' }) })
    return () => { live = false }
  }, [])

  return (
    <Page>
      <h1 className="font-serif text-3xl font-bold text-cream max-sm:font-display max-sm:font-normal max-sm:leading-tight max-sm:tracking-wide">Instagram posts</h1>
      {state.status === 'loading' && <p className="font-mono text-xs text-muted mt-4">Loading…</p>}
      {state.status === 'none' && (
        <p role="status" className="font-serif text-base mt-3 leading-relaxed text-cream/90">
          No post has been generated yet. The images are built every morning after the showtimes update.
        </p>
      )}
      {state.status === 'ready' && (
        <>
          <p className="font-serif text-base mt-3 leading-relaxed text-cream/90">
            Save a set's images, add them to one Instagram post in order, and paste its caption.
          </p>
          {state.post.sets.length > 1 && (
            <nav aria-label="Sets" className="mt-3 flex flex-wrap gap-2">
              {state.post.sets.map(s => (
                <a key={s.key} href={`#set-${s.key}`}
                  className="min-h-11 inline-flex items-center font-mono text-xs uppercase tracking-widest border border-line text-cream px-3 hover:border-marquee hover:text-marquee">
                  {HEADINGS[s.key]}
                </a>
              ))}
            </nav>
          )}
          {state.post.sets.some(s => s.tiktok?.length) && (
            <div role="radiogroup" aria-label="Image format" className="mt-4 grid grid-cols-2 border border-marquee">
              {([['instagram', 'Instagram', '4:5'], ['tiktok', 'TikTok', '9:16']] as const).map(([value, label, ratio]) => (
                <button key={value} type="button" role="radio" aria-checked={format === value} onClick={() => choose(value)}
                  className={`min-h-12 font-mono text-xs uppercase tracking-widest px-3 py-2 ${format === value ? 'bg-marquee text-screen' : 'text-marquee hover:bg-marquee/10'}`}>
                  {label} <span className="opacity-70">{ratio}</span>
                </button>
              ))}
            </div>
          )}
          {state.post.sets.map(s => <SetSection key={`${s.key}-${format}`} set={s} format={format} shareable={shareable} ios={ios} />)}
        </>
      )}
    </Page>
  )
}
