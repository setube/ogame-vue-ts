import DOMPurify from 'dompurify'
import { marked } from 'marked'

/** Remote release notes are untrusted HTML, even when fetched from GitHub. */
export const renderSafeMarkdown = (markdown: string): string => {
  // Never pass unsanitized markup through on an unsupported DOM implementation.
  if (!markdown || !DOMPurify.isSupported) return ''

  const rendered = marked.parse(markdown, { async: false })
  return DOMPurify.sanitize(rendered, {
    USE_PROFILES: { html: true },
    FORBID_TAGS: ['style'],
    FORBID_ATTR: ['style'],
    RETURN_TRUSTED_TYPE: false
  })
}
