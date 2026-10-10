import { SUBSTACK_URL, substackEmbedUrl } from '@/lib/site'

/**
 * Substack's hosted signup form. It is an iframe, so it keeps Substack's own
 * look; a plain link covers browsers that block third-party frames.
 */
export function SubstackEmbed({ compact = false }: { compact?: boolean }) {
  if (!SUBSTACK_URL) return null
  return (
    <div>
      <iframe
        src={substackEmbedUrl()}
        title="Subscribe to the newsletter"
        width="100%"
        height={compact ? 150 : 320}
        style={{ border: '1px solid #2e2a24', background: 'white' }}
        frameBorder="0"
        scrolling="no"
      />
      <div className="font-mono text-[10px] text-muted mt-2">
        Form not loading?{' '}
        <a href={`${SUBSTACK_URL}/subscribe`} target="_blank" rel="noreferrer" className="underline hover:text-marquee">Sign up on Substack</a>
      </div>
    </div>
  )
}
