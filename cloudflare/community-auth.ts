import { createRemoteJWKSet, jwtVerify } from 'jose';
import { cookies } from './cookies';
import { callSubmissionScript } from '../src/lib/submission-service';
import { assert, hash, id, json, statement, type CommunityEnv, type User } from './community-db';
import type { AccountProfile } from '../src/types/account';

const GOOGLE_KEYS = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));
const SESSION = '__Host-tamed-reader';
const NONCE = '__Host-tamed-google-nonce';
const options = { httpOnly: true, secure: true, sameSite: 'lax', path: '/' };
export type Bridge = { registered: boolean; registrationId?: string; name?: string; token?: string; profile?: AccountProfile };
export async function bridge(env: CommunityEnv, email: string, legacyToken?: string | null): Promise<Bridge> {
 assert(env.TAMED_BRIDGE_SECRET && env.GOOGLE_SCRIPT_URL, 'BCWO account linking is being set up.', 503);
 const timestamp = Date.now(), nonce = id();
 const payload = JSON.stringify([email, timestamp, nonce]);
 const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(env.TAMED_BRIDGE_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
 const signature = [...new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload)))].map(byte => byte.toString(16).padStart(2, '0')).join('');
 const result = await callSubmissionScript(env.GOOGLE_SCRIPT_URL, { action: 'accountGoogleBridge', email, timestamp, nonce, signature, legacyToken }, 25000) as unknown as Bridge & { success: boolean; accountProtocol: number };
 assert(result.success && result.accountProtocol === 1, 'BCWO account linking is temporarily unavailable.', 503);
 return result;
}
export async function refreshLink(env: CommunityEnv, user: User): Promise<User> {
 const link = await bridge(env, user.email, user.legacy_token);
 await statement(env.DB!, 'UPDATE users SET registration_id=?, legacy_token=?, real_name=CASE WHEN ? THEN ? ELSE real_name END, linked_at=? WHERE id=?', link.registered ? link.registrationId : null, link.token ?? null, link.registered ? 1 : 0, link.name ?? user.real_name, Date.now(), user.id).run();
 return { ...user, registration_id: link.registered ? link.registrationId! : null, legacy_token: link.token ?? null, real_name: link.name ?? user.real_name, linked_at: Date.now() };
}
export async function currentUser(env: CommunityEnv, required = true): Promise<User | null> {
 const token = (await cookies()).get(SESSION)?.value;
 const user = token && /^[a-f0-9-]{72}$/i.test(token) ? await statement(env.DB!, 'SELECT u.* FROM users u JOIN sessions s ON s.user_id=u.id WHERE s.hash=? AND s.expires>?', await hash(token), Date.now()).first<User>() : null;
 if (required) assert(user, 'Please sign in with Google.', 401);
 return user || null;
}
export async function requireWriter(env: CommunityEnv): Promise<User> {
 const user = await currentUser(env); const linked = await refreshLink(env, user!);
 assert(linked.registration_id, 'Register with BCWO using this Google email to submit and review.', 403); return linked;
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
 const link = await bridge(env, email, user?.legacy_token);
 const name = (link.name || String(claims.name || 'Reader')).slice(0, 100);
 if (!user) {
  const userId = id();
  await statement(env.DB!, 'INSERT INTO users(id,google_sub,email,real_name,pen_name,registration_id,legacy_token,linked_at,created_at) VALUES(?,?,?,?,?,?,?,?,?)', userId, claims.sub, email, name, name, link.registered ? link.registrationId : null, link.token ?? null, Date.now(), Date.now()).run();
  user = (await statement(env.DB!, 'SELECT * FROM users WHERE id=?', userId).first<User>())!;
 } else {
  // A Google subject keeps its identity if a Workspace address changes. Eligibility is rechecked.
  await statement(env.DB!, 'UPDATE users SET email=?,registration_id=?,legacy_token=?,real_name=?,linked_at=? WHERE id=?', email, link.registered ? link.registrationId : null, link.token ?? null, link.registered ? name : user.real_name, Date.now(), user.id).run();
 }
 const token = id() + id();
 await statement(env.DB!, 'INSERT INTO sessions(hash,user_id,expires) VALUES(?,?,?)', await hash(token), user.id, Date.now() + 30 * 86400000).run();
 jar.set(SESSION, token, { ...options, maxAge: 30 * 86400 });
 // Preserve saved passages from the former email-code account on first Google use.
 if (link.token && !user.library_migrated) {
  for (let offset = 0; offset < 500; offset += 25) {
   const result = await callSubmissionScript(env.GOOGLE_SCRIPT_URL!, { action: 'accountLibrary', token: link.token, offset }, 25000) as unknown as { success: boolean; annotations: AccountProfile['annotations']; nextCursor: number | null };
   assert(result.success, 'Your saved library could not be restored. Please retry sign-in.', 503);
   if (result.annotations.length) await statement(env.DB!, `INSERT OR IGNORE INTO annotations(user_id,id,slug,data,updated_at) SELECT ?,json_extract(value,'$.id'),json_extract(value,'$.slug'),value,json_extract(value,'$.updatedAt') FROM json_each(?)`, user.id, JSON.stringify(result.annotations)).run();
   if (result.nextCursor == null) break;
  }
  await statement(env.DB!, 'UPDATE users SET library_migrated=1 WHERE id=?', user.id).run();
 }
 return json({ signedIn: true });
}
export async function logout(env: CommunityEnv) {
 const jar = await cookies(); const token = jar.get(SESSION)?.value;
 if (token) await statement(env.DB!, 'DELETE FROM sessions WHERE hash=?', await hash(token)).run();
 jar.delete(SESSION); jar.delete('tamed-account-session'); jar.delete('tamed-comment-session'); return json({ signedOut: true });
}
