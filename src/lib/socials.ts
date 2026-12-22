// Social and personal links: used by the footer (company accounts, Settings) and
// by leadership profiles (Team). Every link must be https.

export const SOCIAL_TYPES = [
  { key: 'website', label: 'Website', placeholder: 'https://example.com' },
  { key: 'linkedin', label: 'LinkedIn', placeholder: 'https://www.linkedin.com/in/…' },
  { key: 'x', label: 'X (Twitter)', placeholder: 'https://x.com/…' },
  { key: 'facebook', label: 'Facebook', placeholder: 'https://www.facebook.com/…' },
  { key: 'instagram', label: 'Instagram', placeholder: 'https://www.instagram.com/…' },
  { key: 'youtube', label: 'YouTube', placeholder: 'https://www.youtube.com/@…' },
  { key: 'tiktok', label: 'TikTok', placeholder: 'https://www.tiktok.com/@…' },
  { key: 'github', label: 'GitHub', placeholder: 'https://github.com/…' },
  { key: 'whatsapp', label: 'WhatsApp', placeholder: 'https://wa.me/254…' },
  { key: 'threads', label: 'Threads', placeholder: 'https://www.threads.net/@…' },
  { key: 'other', label: 'Other link', placeholder: 'https://' },
] as const

export type SocialType = (typeof SOCIAL_TYPES)[number]['key']
export type SocialLink = { type: SocialType; url: string }

export const socialLabel = (type: string) => SOCIAL_TYPES.find((t) => t.key === type)?.label ?? 'Link'

const isHttps = (v: unknown): v is string => typeof v === 'string' && /^https:\/\/[^\s<>"']+$/i.test(v.trim()) && v.length <= 500

/** Keeps known types with https URLs, at most 12, no exact duplicates. */
export function sanitizeSocialLinks(input: unknown): SocialLink[] {
  if (!Array.isArray(input)) return []
  const seen = new Set<string>()
  const out: SocialLink[] = []
  for (const item of input) {
    if (!item || typeof item !== 'object') continue
    const { type, url } = item as Record<string, unknown>
    if (!SOCIAL_TYPES.some((t) => t.key === type) || !isHttps(url)) continue
    const clean = url.trim()
    if (seen.has(clean)) continue
    seen.add(clean)
    out.push({ type: type as SocialType, url: clean })
    if (out.length >= 12) break
  }
  return out
}
