import { cookies } from 'next/headers';
import { callSubmissionScript, type ScriptResult } from '@/lib/submission-service';
import { getPublishedSummary, getPrivateRating } from '@/lib/writer-catalog';
import { getArticleBySlug } from '@/lib/articles';
import { validAnnotation } from '@/lib/account-client';
import type { AccountProfile, OwnedWork, WriterRank, WriterActivity } from '@/types/account';

const COOKIE = 'tamed-account-session';
const fail = (error: string, status = 400) => Response.json({ error }, { status, headers: { 'Cache-Control': 'private, no-store' } });
const reply = (data: unknown) => Response.json(data, { headers: { 'Cache-Control': 'private, no-store' } });
type Result = ScriptResult & { accountProtocol?: number; token?: string; challengeId?: string; profile?: AccountProfile; annotations?: AccountProfile['annotations']; activity?: WriterActivity[]; nextCursor?: number | null };
async function backend(data: object): Promise<Result> {
  const endpoint = process.env.GOOGLE_SCRIPT_URL?.trim();
  if (!endpoint) throw new Error('setup');
  const result = await callSubmissionScript(endpoint, data, 25_000) as Result;
  if (result.accountProtocol !== 1) throw new Error('setup');
  return result;
}
function rejected(result: Result) {
  if (result.code === 'ACCOUNT_SESSION_EXPIRED') return fail('Please sign in to your writer account.', 401);
  if (result.code === 'ACCOUNT_RATE_LIMIT') return fail('Too many attempts. Please wait before trying again.', 429);
  if (result.code === 'ACCOUNT_CODE_INVALID') return fail('That code is invalid or has expired. Request a new code.');
  if (result.code === 'ACCOUNT_LIBRARY_FULL') return fail('Your library has 500 saved passages. Remove a passage before saving another.');
  return fail('Your account could not be updated. Please try again.', 503);
}
export async function GET(request: Request) {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return fail('Please sign in to your writer account.', 401);
  try {
    const query = new URL(request.url).searchParams;
    const slug = query.get('article');
    const offset = Number(query.get('offset') ?? 0);
    if (!Number.isSafeInteger(offset) || offset < 0 || offset > 100000) return fail('Invalid account page.');
    const library = query.has('library'), activity = query.has('activity');
    if (slug && !getArticleBySlug(slug)) return fail('Writing not found.', 404);
    const result = await backend({ action: slug ? 'accountReading' : library ? 'accountLibrary' : activity ? 'accountActivity' : 'accountProfile', token, slug, offset });
    if (!result.success) return rejected(result);
    if (slug || library) return reply({ annotations: result.annotations ?? [], nextCursor: result.nextCursor ?? null, signedIn: true });
    if (activity) return reply({ activity: (result.activity ?? []).flatMap(item => { const piece = getPublishedSummary(item.articleId); return piece ? [{ ...item, slug: piece.slug, title: piece.title }] : []; }), nextCursor: result.nextCursor ?? null });
    if (!result.profile) return fail('Your profile is temporarily unavailable.', 503);
    const profile = result.profile;
    const ranks = new Map<string, WriterRank>();
    profile.works = (profile.works ?? []).map((work: OwnedWork) => {
      const published = getPublishedSummary(work.id);
      if (published?.rank) ranks.set(published.rank.name, published.rank);
      return { ...work, ...(published ? { slug: published.slug, title: published.title, byline: published.byline, status: 'Published' } : {}), rating: published?.rating ?? work.rating ?? getPrivateRating(work.id) };
    });
    profile.ranks = [...ranks.values()];
    profile.activity = (profile.activity ?? []).flatMap(item => {
      const piece = getPublishedSummary(item.articleId);
      return piece ? [{ ...item, slug: piece.slug, title: piece.title }] : [];
    });
    profile.likes = (profile.likes ?? []).flatMap(item => {
      const piece = getPublishedSummary(item.articleId);
      return piece ? [{ ...item, slug: piece.slug, title: piece.title }] : [];
    });
    return reply(profile);
  } catch { return fail('Writer accounts are being set up or are temporarily unavailable. Your writing is still safe. Please try again later.', 503); }
}
export async function POST(request: Request) {
  const origin = request.headers.get('origin');
  if (request.headers.get('sec-fetch-site') === 'cross-site' || (origin && origin !== new URL(request.url).origin)) return fail('Open TAMED directly and try again.', 403);
  if (!request.headers.get('content-type')?.startsWith('application/json') || Number(request.headers.get('content-length')) > 24_000) return fail('Invalid account request.');
  let data: Record<string, unknown>;
  try { const text = await request.text(); if (text.length > 24_000) return fail('Account request is too large.', 413); data = JSON.parse(text); } catch { return fail('Invalid account request.'); }
  if (!data || typeof data !== 'object') return fail('Invalid account request.');
  const jar = await cookies();
  try {
    if (data.action === 'start') {
      if (typeof data.registrationId !== 'string' || !data.registrationId.trim() || data.registrationId.length > 120 || typeof data.email !== 'string' || data.email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) return fail('Enter your registration ID and registered email.');
      const result = await backend({ action: 'accountStart', registrationId: data.registrationId.trim(), email: data.email.trim() });
      return result.success ? reply({ challengeId: result.challengeId, message: 'If these details match an active registration, a sign-in code has been sent to that email.' }) : rejected(result);
    }
    if (data.action === 'verify') {
      if (typeof data.challengeId !== 'string' || !/^[a-f0-9-]{30,80}$/i.test(data.challengeId) || typeof data.code !== 'string' || !/^\d{6}$/.test(data.code)) return fail('Enter the six-digit code from your email.');
      const result = await backend({ action: 'accountVerify', challengeId: data.challengeId, code: data.code });
      if (!result.success || !result.token) return rejected(result);
      jar.set(COOKIE, result.token, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: 30 * 24 * 60 * 60 });
      if (result.commentSession) jar.set('tamed-comment-session', result.commentSession, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: 30 * 24 * 60 * 60 });
      return reply({ signedIn: true });
    }
    const token = jar.get(COOKIE)?.value;
    if (!token) return fail('Please sign in to your writer account.', 401);
    if (data.action === 'logout') {
      jar.delete(COOKIE);
      jar.delete('tamed-comment-session');
      try { await backend({ action: 'accountLogout', token }); } catch { /* Clear the browser session even during an outage. */ }
      return reply({ signedOut: true });
    }
    if (data.action === 'save') {
      if (!validAnnotation(data.annotation) || !getArticleBySlug(data.annotation.slug)) return fail('That reading note could not be saved.');
      const result = await backend({ action: 'accountSaveReading', token, annotation: data.annotation });
      return result.success ? reply({ saved: true }) : rejected(result);
    }
    if (data.action === 'delete') {
      if (typeof data.id !== 'string' || !/^[a-z0-9-]{8,80}$/i.test(data.id)) return fail('Invalid saved passage.');
      const result = await backend({ action: 'accountDeleteReading', token, id: data.id });
      return result.success ? reply({ deleted: true }) : rejected(result);
    }
    if (data.action === 'readNotifications') {
      const result = await backend({ action: 'accountReadActivity', token });
      return result.success ? reply({ read: true }) : rejected(result);
    }
    return fail('Unknown account action.');
  } catch { return fail('Writer accounts are being set up or are temporarily unavailable. Please try again later.', 503); }
}
