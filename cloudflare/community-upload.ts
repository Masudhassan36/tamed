import { currentUser, refreshLink } from './community-auth';
import { assert, json, Problem, type CommunityEnv } from './community-db';
/** Bind legacy upload transport to the authenticated participant without changing its bytes. */
export async function authenticatedUpload(request: Request, env: CommunityEnv): Promise<Request | Response> {
 if (env.COMMUNITY_ENABLED !== 'true' || !env.DB) return request;
 try {
  assert(request.headers.get('origin') === new URL(request.url).origin && request.headers.get('sec-fetch-site') !== 'cross-site', 'Open TAMED directly and try again.', 403);
  let user = (await currentUser(env))!;
  if (Date.now() - user.linked_at > 15 * 60000) user = await refreshLink(env, user);
  assert(user.registration_id, 'Register with BCWO using this Google email before submitting.', 403);
  if (new URL(request.url).pathname.endsWith('/part')) {
   assert(decodeURIComponent(request.headers.get('X-Tamed-Writer-Id') || '') === user.registration_id && decodeURIComponent(request.headers.get('X-Tamed-Writer-Email') || '').toLowerCase() === user.email, 'Use your own registered writing desk.', 403);
   return request;
  }
  assert(Number(request.headers.get('content-length')) <= 3250000, 'Upload this file in smaller parts.', 413);
  const form = await request.formData();
  assert(form.get('bcwoId') === user.registration_id && String(form.get('verificationEmail')).toLowerCase() === user.email, 'Use your own registered writing desk.', 403);
  if (form.get('action') === 'beginUpload') {
   const manuscript = JSON.parse(String(form.get('manuscript')));
   assert(typeof manuscript.name === 'string' && /\.(txt|docx)$/i.test(manuscript.name), 'Upload a TXT or DOCX manuscript. PDF and DOC are not accepted.');
   form.set('writerName', user.real_name); form.set('penName', user.pen_name); form.set('email', user.email);
  }
  const headers = new Headers(request.headers); headers.delete('content-type'); headers.delete('content-length');
  return new Request(request.url, { method: 'POST', headers, body: form });
 } catch (error) { return json({ kind: 'submission-error', error: error instanceof Problem ? error.message : 'Your submission could not be read.' }, error instanceof Problem ? error.status : 400); }
}
