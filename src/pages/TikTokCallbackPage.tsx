import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Page } from '@/components/layout/Page'

/**
 * Where TikTok sends the browser after the one-time login for the daily
 * drafts (scripts/tiktok/connect.py). It only shows the code TikTok passed,
 * to be pasted into the tiktok-connect workflow; it keeps nothing.
 */
export function TikTokCallbackPage() {
  const [params] = useSearchParams()
  const code = params.get('code') ?? ''
  const error = params.get('error_description') || params.get('error')
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }
  return (
    <Page>
      <h1 className="font-serif text-3xl font-bold text-cream">Connect TikTok</h1>
      {error ? (
        <p role="alert" className="font-mono text-xs mt-4 p-2 border border-reel text-cream">TikTok did not connect: {error}</p>
      ) : code ? (
        <>
          <p className="font-serif text-base mt-3 leading-relaxed text-cream/90">
            Copy this code and paste it into the <strong>tiktok-connect</strong> workflow (GitHub → Actions → tiktok-connect → Run workflow) within a few minutes.
          </p>
          <pre className="mt-4 p-3 bg-card border border-line font-mono text-xs text-cream break-all whitespace-pre-wrap select-all">{code}</pre>
          <button type="button" onClick={copy}
            className="mt-3 min-h-11 font-mono text-xs uppercase tracking-widest border border-marquee text-marquee px-4 py-2 hover:bg-marquee hover:text-screen">
            {copied ? 'Copied' : 'Copy code'}
          </button>
        </>
      ) : (
        <p role="status" className="font-serif text-base mt-3 leading-relaxed text-cream/90">
          No code here. This page is where TikTok returns after you log in from the link the tiktok-connect workflow prints.
        </p>
      )}
    </Page>
  )
}
