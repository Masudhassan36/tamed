import {rememberIdentity} from './account-identities';
import {hasAccountAccess,assertAccountAccess,eligibleRegistration,SEASON_ONE_ACCESS_END} from './account-access';
import { isEditorId } from '../src/lib/editor-role';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { cookies } from './cookies';
import { callSubmissionScript } from '../src/lib/submission-service';
import { assert, hash, id, json, statement, type CommunityEnv, type User } from './community-db';
import type { AccountProfile } from '../src/types/account';

const GOOGLE_KEYS = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));
const SESSION = '__Host-tamed-reader';
const NONCE = '__Host-tamed-google-nonce';
const options = { httpOnly: true, secure: true, sameSite: 'lax', path: '/' };
export type Bridge = { registered: boolean; registrationId?: string; name?: string; token?: string; profile?: AccountProfile; requiresRegistrationId?: boolean };
export async function bridge(env: CommunityEnv, email: string, legacyToken?: string | null, registrationId?: string | null): Promise<Bridge> {
 assert(env.TAMED_BRIDGE_SECRET && env.GOOGLE_SCRIPT_URL, 'BCWO account linking is being set up.', 503);
 const requestedId = registrationId?.trim().toLowerCase() || '';
 const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(env.TAMED_BRIDGE_SECRET.trim()), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
 async function send(version: number) {
  const timestamp = Date.now(), nonce = id();
  const payload = JSON.stringify(version === 2 ? [email, timestamp, nonce, requestedId] : [email, timestamp, nonce]);
  const signature = [...new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload)))].map(byte => byte.toString(16).padStart(2, '0')).join('');
  return await callSubmissionScript(env.GOOGLE_SCRIPT_URL!, { action: 'accountGoogleBridge', bridgeVersion: version, registrationId: requestedId, email, timestamp, nonce, signature, legacyToken }, 25000) as unknown as Bridge & { success: boolean; accountProtocol: number; code?: string };
 }
 let result = await send(2);
 // Earlier account deployments sign email-only assertions. Never fall back to the
 // insecure public verification endpoint, and always compare the returned ID.
 if (result.accountProtocol === 1 && !result.success && !result.code) result = await send(1);
 if (!result.success || result.accountProtocol !== 1) {
  console.warn('TAMED registration connection', { code: result.accountProtocol !== 1 ? 'ACCOUNT_BACKEND_VERSION' : ['ACCOUNT_BRIDGE_CONFIG','ACCOUNT_BRIDGE_SIGNATURE','ACCOUNT_BRIDGE_REQUEST','ACCOUNT_UNAVAILABLE'].includes(result.code || '') ? result.code : 'ACCOUNT_BACKEND_REJECTED' });
 }
 assert(result.success && result.accountProtocol === 1, 'The registration connection is temporarily unavailable. Google reader sign-in is still available.', 503);
 assert(!result.registered || (typeof result.registrationId === 'string' && typeof result.token === 'string'), 'The registration could not be confirmed.', 503);
 assert(!result.registered || !requestedId || result.registrationId!.trim().toLowerCase() === requestedId, 'Those details do not match an active registration.', 401);
 return result;
}
export async function refreshLink(env: CommunityEnv, user: User, registrationId = user.registration_id, requireMatch = false): Promise<User> {
 const link = await bridge(env, user.email, user.legacy_token, registrationId);
 if (requireMatch) assert(link.registered, 'That registration does not match your account email.', 401);
 if(requireMatch&&Date.now()>=SEASON_ONE_ACCESS_END)assert(await eligibleRegistration(env,link.registrationId),'This registration no longer grants TAMED access. Your account is preserved.',403);
 if(requireMatch){await rememberIdentity(env,user.id,{registered:!!user.registration_id,registrationId:user.registration_id||undefined,token:user.legacy_token||undefined,name:user.real_name});await rememberIdentity(env,user.id,link);}
 const linkedAt = link.requiresRegistrationId ? -Date.now() : Date.now();
 await statement(env.DB!, 'UPDATE users SET registration_id=?, legacy_token=?, real_name=CASE WHEN ? THEN ? ELSE real_name END, linked_at=? WHERE id=?', link.registered ? link.registrationId : null, link.token ?? null, link.registered ? 1 : 0, link.name ?? user.real_name, linkedAt, user.id).run();
 const editorLink=await statement(env.DB!,'SELECT registration_id,legacy_token FROM editor_links WHERE user_id=?',user.id).first<{registration_id:string;legacy_token:string}>();
 let editor=user.editor||0;
 if(editorLink){const checked=await bridge(env,user.email,editorLink.legacy_token,editorLink.registration_id);editor=checked.registered&&isEditorId(checked.registrationId)?1:0;await statement(env.DB!,'UPDATE editor_links SET active=?,legacy_token=?,linked_at=? WHERE user_id=?',editor,checked.token||editorLink.legacy_token,Date.now(),user.id).run();}
 return { ...user, editor, registration_id: link.registered ? link.registrationId! : null, legacy_token: link.token ?? null, real_name: link.name ?? user.real_name, linked_at: linkedAt };
}
export async function currentUser(env: CommunityEnv, required = true, recovery = false): Promise<User | null> {
 const token = (await cookies()).get(SESSION)?.value;
 const user = token && /^[a-f0-9-]{72}$/i.test(token) ? await statement(env.DB!, 'SELECT u.*,COALESCE((SELECT active FROM editor_links e WHERE e.user_id=u.id),0) AS editor FROM users u JOIN sessions s ON s.user_id=u.id WHERE s.hash=? AND s.expires>?', await hash(token), Date.now()).first<User>() : null;
 if (required) assert(user, 'Please sign in to your TAMED account.', 401);
 if(user&&!recovery&&!(await hasAccountAccess(env,user))){if(!required)return null;await assertAccountAccess(env,user);}
 return user || null;
}
export async function requireWriter(env: CommunityEnv): Promise<User> {
 const user = await currentUser(env); const linked = await refreshLink(env, user!);
 assert(linked.registration_id, 'Sign in with an eligible BCWO registration to submit and review.', 403);await assertAccountAccess(env,linked);return linked;
}
export async function googleConfig(env: CommunityEnv) {
 assert(env.GOOGLE_CLIENT_ID, 'Google sign-in is being set up.', 503);
 const nonce = id() + id();
 await statement(env.DB!, 'INSERT INTO login_nonces(hash,expires) VALUES(?,?)', await hash(nonce), Date.now() + 10 * 60000).run();
 (await cookies()).set(NONCE, nonce, { ...options, maxAge: 600 });
 return json({ clientId: env.GOOGLE_CLIENT_ID, nonce });
}
export async function googleLogin(env: CommunityEnv, data: Record<string, unknown>) {
 assert(env.GOOGLE_CLIENT_ID && typeof data.credential === 'string' && data.credential.length < 12000, 'Invalid Google sign-in.');
 const jar = await cookies(), nonce = jar.get(NONCE)?.value;
 assert(nonce, 'Reload sign-in and try again.', 401);
 let claims;
 try { claims = (await jwtVerify(data.credential, GOOGLE_KEYS, { issuer: ['https://accounts.google.com', 'accounts.google.com'], audience: env.GOOGLE_CLIENT_ID, algorithms: ['RS256'], requiredClaims: ['exp', 'iat', 'sub', 'email', 'email_verified', 'nonce'] })).payload; }
 catch { assert(false, 'Google sign-in could not be verified. Please try again.', 401); }
 assert(claims.nonce === nonce && claims.email_verified === true && typeof claims.email === 'string' && typeof claims.sub === 'string', 'Google sign-in could not be verified.', 401);
 // Only Gmail/Workspace can automatically claim BCWO email ownership.
 const email = claims.email.trim().toLowerCase();
 assert(email.endsWith('@gmail.com') || typeof claims.hd === 'string', 'Please use a Gmail or Google Workspace account.', 403);
 const used = await statement(env.DB!, 'DELETE FROM login_nonces WHERE hash=? AND expires>?', await hash(nonce), Date.now()).run();
 assert(used.meta.changes === 1, 'This sign-in expired. Reload and try again.', 401); jar.delete(NONCE);
 let user = await statement(env.DB!, 'SELECT * FROM users WHERE google_sub=?', claims.sub).first<User>();
 if (!user) {
  const byEmail = await statement(env.DB!, 'SELECT * FROM users WHERE email=?', email).first<User & { google_sub: string }>();
  assert(!byEmail || byEmail.google_sub.startsWith('registration:'), 'This email is already linked to another Google identity. Please contact TAMED.', 409);
  user = byEmail;
 }
 let link: Bridge, linkPending = false;
 try { link = await bridge(env, email, user?.legacy_token, user?.registration_id); }
 catch { linkPending = true; link = { registered: !!user?.registration_id, registrationId: user?.registration_id || undefined, token: user?.legacy_token || undefined, name: user?.real_name }; }
 return finishLogin(env, claims.sub, email, String(claims.name || 'Reader'), link, user, linkPending || !!link.requiresRegistrationId);
}
async function finishLogin(env: CommunityEnv, subject: string, email: string, displayName: string, link: Bridge, user: User | null, linkPending = false) {
 const name = (link.name || displayName).slice(0, 100);
 const jar = await cookies();
 const linkedAt = linkPending ? -Date.now() : Date.now();
 if (link.registered) {
  const owner = await statement(env.DB!, 'SELECT id FROM users WHERE registration_id=? COLLATE NOCASE', link.registrationId).first<{ id: string }>();
  assert(!owner || owner.id === user?.id, 'This registration is already linked to another account. Please contact TAMED.', 409);
 }
 if (!user) {
  const userId = id();
  await statement(env.DB!, 'INSERT INTO users(id,google_sub,email,real_name,pen_name,registration_id,legacy_token,linked_at,created_at) VALUES(?,?,?,?,?,?,?,?,?)', userId, subject, email, name, name, link.registered ? link.registrationId : null, link.token ?? null, linkedAt, Date.now()).run();
  user = (await statement(env.DB!, 'SELECT * FROM users WHERE id=?', userId).first<User>())!;
 } else {
  // A Google subject keeps its identity if a Workspace address changes. Eligibility is rechecked.
  // Google may claim an ID-first account only after verifying the same email.
  await statement(env.DB!, "UPDATE users SET google_sub=CASE WHEN google_sub LIKE 'registration:%' THEN ? ELSE google_sub END,email=?,registration_id=?,legacy_token=?,real_name=?,linked_at=? WHERE id=?", subject, email, link.registered ? link.registrationId : null, link.token ?? null, link.registered ? name : user.real_name, linkedAt, user.id).run();
 }
 const token = id() + id();
 await statement(env.DB!, 'INSERT INTO sessions(hash,user_id,expires) VALUES(?,?,?)', await hash(token), user.id, Date.now() + 30 * 86400000).run();
 jar.set(SESSION, token, { ...options, maxAge: 30 * 86400 });
 // Preserve saved passages from the former email-code account on first Google use.
 if (link.token && !linkPending && !user.library_migrated) {
  try {
  for (let offset = 0; offset < 500; offset += 25) {
   const result = await callSubmissionScript(env.GOOGLE_SCRIPT_URL!, { action: 'accountLibrary', token: link.token, offset }, 25000) as unknown as { success: boolean; annotations: AccountProfile['annotations']; nextCursor: number | null };
   assert(result.success, 'Your saved library could not be restored. Please retry sign-in.', 503);
   if (result.annotations.length) await statement(env.DB!, `INSERT OR IGNORE INTO annotations(user_id,id,slug,data,updated_at) SELECT ?,json_extract(value,'$.id'),json_extract(value,'$.slug'),value,json_extract(value,'$.updatedAt') FROM json_each(?)`, user.id, JSON.stringify(result.annotations)).run();
   if (result.nextCursor == null) break;
  }
  await statement(env.DB!, 'UPDATE users SET library_migrated=1 WHERE id=?', user.id).run();
  } catch { console.warn('TAMED saved library restoration pending'); }
 }
 return json({ signedIn: true, linkPending });
}
export async function registrationLogin(request: Request, env: CommunityEnv, data: Record<string, unknown>) {
 const registrationId = typeof data.registrationId === 'string' ? data.registrationId.trim() : '';
 const email = typeof data.email === 'string' ? data.email.trim().toLowerCase() : '';
 assert(registrationId.length > 0 && registrationId.length <= 120 && email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email), 'Enter your registration ID and the email used to register.');
 const bucket = Math.floor(Date.now() / 3600000), expires = Date.now() + 3600000;
 const ip = request.headers.get('CF-Connecting-IP') || 'local';
 const limits = [{ key: await hash(ip), maximum: 60 }, { key: await hash(registrationId.toLowerCase() + ':' + email), maximum: 6 }];
 for (const limit of limits) {
  const prefix = `login-limit:${bucket}:${limit.key}:`;
  const used = await statement(env.DB!, 'INSERT INTO login_nonces(hash,expires) SELECT ?,? WHERE (SELECT COUNT(*) FROM login_nonces WHERE hash>=? AND hash<? AND expires>?)<?', prefix + id(), expires, prefix, prefix + '~', Date.now(), limit.maximum).run();
  assert(used.meta.changes === 1, 'Too many sign-in attempts. Please try again later.', 429);
 }
 const link = await bridge(env, email, null, registrationId);
 assert(link.registered && link.registrationId?.trim().toLowerCase() === registrationId.toLowerCase(), 'Those details do not match an active registration.', 401);
 const user = await statement(env.DB!, 'SELECT * FROM users WHERE email=?', email).first<User & { google_sub: string }>();
 if(Date.now()>=SEASON_ONE_ACCESS_END)assert(await eligibleRegistration(env,link.registrationId),'This ID no longer grants TAMED access. Your existing account is preserved; use an eligible ID with the same email.',403);
 if(user){await rememberIdentity(env,user.id,{registered:!!user.registration_id,registrationId:user.registration_id||undefined,token:user.legacy_token||undefined,name:user.real_name});await rememberIdentity(env,user.id,link);}
 if(user?.registration_id && user.registration_id.toLowerCase()!==link.registrationId.toLowerCase() && isEditorId(link.registrationId)){
  // Keep the writer registration/session so private manuscripts stay accessible.
  const primary=await bridge(env,email,user.legacy_token,user.registration_id);
  if(primary.registered){await statement(env.DB!,`INSERT INTO editor_links(user_id,registration_id,legacy_token,active,linked_at) VALUES(?,?,?,1,?) ON CONFLICT(user_id) DO UPDATE SET registration_id=excluded.registration_id,legacy_token=excluded.legacy_token,active=1,linked_at=excluded.linked_at`,user.id,link.registrationId,link.token,Date.now()).run();return finishLogin(env,user.google_sub,email,link.name||user.real_name,primary,user);}
  return finishLogin(env,user.google_sub,email,link.name||user.real_name,link,user);
 }

 return finishLogin(env, user?.google_sub || 'registration:' + registrationId.toLowerCase(), email, link.name || 'Writer', link, user);
}
export async function logout(env: CommunityEnv) {
 const jar = await cookies(); const token = jar.get(SESSION)?.value;
 if (token) await statement(env.DB!, 'DELETE FROM sessions WHERE hash=?', await hash(token)).run();
 jar.delete(SESSION); jar.delete('tamed-account-session'); jar.delete('tamed-comment-session'); return json({ signedOut: true });
}
