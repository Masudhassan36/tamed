/** Versioned text format: existing plain manuscripts keep their exact rendering. */
export const DOCUMENT_PREFIX = 'TAMED-DOCUMENT/1\n';
export function writingSource(text: string) { return text.startsWith(DOCUMENT_PREFIX) ? text.slice(DOCUMENT_PREFIX.length) : text; }
export function formattedWriting(text: string) { return DOCUMENT_PREFIX + writingSource(text); }
export function imageLink(value: string) {
 try { const url = new URL(value); return url.protocol === 'https:' && !url.username && !url.password ? url.href : null; } catch { return null; }
}
