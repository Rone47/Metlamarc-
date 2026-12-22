import { LogoMark } from '@/components/brand/Logo'
import { site } from '@/content/site'

/**
 * Branding and copyright marks for Learning Hub documents.
 * Server-safe: no hooks beyond LogoMark's useId, no client state.
 */

export const learnCopyright = (year: number) => `© ${year} ${site.legalName}. All rights reserved.`

export const learnUsage =
  'You may read, print and share this document inside your own organisation. Do not republish, resell, or remove the Metlamarc branding without written permission.'

export const learnRef = (slug: string) => `MG-LH-${slug.split('-').map((p) => p[0]).join('').toUpperCase().slice(0, 8)}`

/** CSS string literal that cannot break out of its declaration or the style element. */
const cssString = (s: string) => `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/[\r\n]+/g, ' ').replace(/</g, '\\3C ')}"`

/** Page margin boxes (repeated on every printed page in Chromium browsers). */
export function PrintPageStyle({ title, url, year }: { title: string; url: string; year: number }) {
  const css = `@media print{@page{size:A4;margin:22mm 16mm 22mm 16mm;
@top-left{content:${cssString('METLAMARC GROUP · Learning Hub')};font:600 8pt system-ui,sans-serif;color:#1d63ea;letter-spacing:.08em}
@top-right{content:${cssString(title.length > 70 ? `${title.slice(0, 67)}...` : title)};font:8pt system-ui,sans-serif;color:#64748b}
@bottom-left{content:${cssString(`${learnCopyright(year)} ${url}`)};font:7.5pt system-ui,sans-serif;color:#64748b}
@bottom-right{content:"Page " counter(page) " of " counter(pages);font:7.5pt system-ui,sans-serif;color:#64748b}}}`
  return <style dangerouslySetInnerHTML={{ __html: css }} />
}

/** Diagonal watermark. Fixed, so print engines repeat it on every page. */
export function PrintWatermark() {
  return (
    <div className="learn-watermark" aria-hidden="true">
      <div className="learn-watermark-inner">
        <LogoMark className="learn-watermark-mark" />
        <span className="learn-watermark-word">METLAMARC</span>
        <span className="learn-watermark-sub">GROUP · LEARNING HUB</span>
      </div>
    </div>
  )
}

/** Letterhead that replaces the dark hero when printing. */
export function PrintLetterhead({ title, summary, meta, reference, url }: { title: string; summary: string; meta: string; reference: string; url: string }) {
  return (
    <div className="print-only learn-letterhead">
      <div className="learn-letterhead-top">
        <span className="learn-letterhead-brand">
          <LogoMark className="learn-letterhead-mark" />
          <span>
            <strong>METLAMARC</strong>
            <small>GROUP</small>
          </span>
        </span>
        <span className="learn-letterhead-ref">
          <strong>Learning Hub</strong>
          <span>Ref. {reference}</span>
          <span>{url.replace(/^https?:\/\//, '')}</span>
        </span>
      </div>
      <h1>{title}</h1>
      <p className="learn-letterhead-summary">{summary}</p>
      <p className="learn-letterhead-meta">{meta}</p>
    </div>
  )
}

/** Copyright and usage terms, shown on screen and in print. */
export function CopyrightNotice({ year, url, reference }: { year: number; url: string; reference: string }) {
  return (
    <div className="learn-copyright">
      <p className="learn-copyright-title">
        <LogoMark className="learn-copyright-mark" /> {learnCopyright(year)}
      </p>
      <p>{learnUsage}</p>
      <p>
        This resource is general guidance. Check the provider documentation for your exact setup, and test changes on a staging system first.
      </p>
      <p className="learn-copyright-src">
        Ref. {reference} · Original: {url}
      </p>
    </div>
  )
}
