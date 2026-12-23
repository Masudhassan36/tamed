import type { AccountProfile, Annotation } from '@/types/account';
export function accountSignedOut() {
  window.dispatchEvent(new Event('tamed-account-signed-out'));
  try { localStorage.setItem('tamed-account-signout', String(Date.now())); } catch { /* Same-tab sign-out still works. */ }
}
export async function accountRequest<T = AccountProfile>(action?: string, data: object = {}, slug?: string, offset = 0, fast=false): Promise<T> {
  const response = await fetch(`/api/account${slug ? `?article=${encodeURIComponent(slug)}&offset=${offset}` : fast?'?fast=1':''}`, action
    ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action, ...data }), cache: 'no-store', signal: AbortSignal.timeout(30_000) }
    : { cache: 'no-store', signal: AbortSignal.timeout(30_000) });
  const result = await response.json().catch(() => null);
  if (!response.ok) throw new Error(result?.error || 'Your account could not be reached. Please try again.');
  return result as T;
}
export function validAnnotation(value: unknown): value is Annotation {
  if (!value || typeof value !== 'object') return false;
  const item = value as Annotation;
  const point = (position: Annotation['start']) => position && typeof position.block === 'string' && position.block.length <= 160 && Number.isSafeInteger(position.offset) && position.offset >= 0 && position.offset <= 1_000_000;
  return typeof item.id === 'string' && /^[a-z0-9-]{8,80}$/i.test(item.id) && typeof item.slug === 'string' && item.slug.length <= 200
    && ['bookmark', 'highlight', 'note'].includes(item.kind) && point(item.start) && point(item.end)
    && ['yellow', 'green', 'blue', 'pink'].includes(item.color) && typeof item.quote === 'string' && item.quote.length <= 4000 && typeof item.note === 'string' && item.note.length <= 2000;
}
