import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { generateKeyPair, exportJWK, SignJWT } from 'jose';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const createBackend = require('./submission-backend-fixture.cjs');
const database = new DatabaseSync(':memory:');
database.exec(fs.readFileSync('cloudflare/migrations/0001_roundtable.sql', 'utf8'));
class Query {
 constructor(sql, values = []) { this.sql = sql; this.values = values; }
 bind(...values) { return new Query(this.sql, values.map(value => value ?? null)); }
 async first(column) { const value = database.prepare(this.sql).get(...this.values); return value ? column ? value[column] : value : null; }
 async all() { return { results: database.prepare(this.sql).all(...this.values) }; }
 execute() { const result = database.prepare(this.sql).run(...this.values); return { meta: { changes: Number(result.changes) } }; }
 async run() { return this.execute(); }
}
const DB = { prepare: sql => new Query(sql), async batch(statements) { database.exec('BEGIN IMMEDIATE'); try { const results = statements.map(query => query.execute()); database.exec('COMMIT'); return results; } catch (error) { database.exec('ROLLBACK'); throw error; } } };
const { default: worker } = await import('../.cloudflare/worker.mjs');
const env = { COMMUNITY_ENABLED: 'true', DB, GOOGLE_CLIENT_ID: 'fixture-client.apps.googleusercontent.com', TAMED_BRIDGE_SECRET: 'fixture-secret-not-a-real-credential', GOOGLE_SCRIPT_URL: 'https://script.google.com/macros/s/LOCAL_ONLY/exec' };
const { publicKey, privateKey } = await generateKeyPair('RS256');
const key = await exportJWK(publicKey); key.kid = 'fixture-key'; key.alg = 'RS256';
let bridgeCalls = 0;
let uploadBackend;
let bridgeFailure = false;
let legacyBridge = false;
const extraRegistrations = new Map([['id-first@gmail.com', { registration_id: 'ID-FIRST', real_name: 'ID First Writer', legacy_token: 'id-first-legacy-token' }]]);
globalThis.fetch = async (url, options) => {
 if (String(url) === 'https://www.googleapis.com/oauth2/v3/certs') return Response.json({ keys: [key] });
 assert.equal(String(url), env.GOOGLE_SCRIPT_URL, 'Tests cannot contact real services');
 const data = JSON.parse(options.body);
 if (data.action === 'accountGoogleBridge') {
  bridgeCalls++;
  assert.equal(data.signature, crypto.createHmac('sha256', env.TAMED_BRIDGE_SECRET).update(JSON.stringify(data.bridgeVersion === 2 ? [data.email, data.timestamp, data.nonce, data.registrationId || ''] : [data.email, data.timestamp, data.nonce])).digest('hex'));
  if (bridgeFailure) return Response.json({ success: false, code: 'INVALID_REQUEST' });
  if (legacyBridge && data.bridgeVersion === 2) return Response.json({ success: false, accountProtocol: 1 });
  const user = extraRegistrations.get(data.email) || database.prepare('SELECT * FROM users WHERE email=?').get(data.email);
  const registered = !!user?.registration_id && (legacyBridge || !data.registrationId || user.registration_id.toLowerCase() === data.registrationId.toLowerCase());
  return Response.json({ success: true, accountProtocol: 1, registered, ...(registered ? { registrationId: user.registration_id, name: user.real_name, token: user.legacy_token } : {}) });
 }
 if (data.action === 'accountProfile') return Response.json({ success: true, profile: { name: 'Fixture', works: [{ id: 'NEW-SUBMISSION', title: 'Original' }], activity: [], likes: [], annotations: [], ranks: [] } });
 if (data.action === 'accountLibrary') return Response.json({ success: true, annotations: [], nextCursor: null });
 if (uploadBackend && ['beginUpload', 'uploadPart', 'finishUpload'].includes(data.action)) return Response.json(uploadBackend.post(data));
 throw new Error('Unexpected outbound action: ' + data.action);
};
async function request(path, data, cookie = '', origin = 'https://tamed.test') {
 const response = await worker.fetch(new Request('https://tamed.test' + path, data ? { method: 'POST', headers: { origin, 'content-type': 'application/json', cookie }, body: JSON.stringify(data) } : { headers: { cookie } }), env);
 const body = await response.json(); return { response, body };
}
const get = (sql, ...values) => database.prepare(sql).get(...values);
const execute = (sql, ...values) => database.prepare(sql).run(...values);
function user(index, registered = true) {
 const token = crypto.randomUUID() + crypto.randomUUID(), userId = 'user-' + index;
 execute('INSERT INTO users(id,google_sub,email,real_name,pen_name,registration_id,legacy_token,linked_at,library_migrated,created_at) VALUES(?,?,?,?,?,?,?,?,1,?)', userId, 'sub-' + index, `fixture${index}@gmail.com`, `Real Name ${index}`, `Pen Name ${index}`, registered ? 'BCWO-' + index : null, registered ? 'legacy-token-' + index : null, Date.now(), Date.now());
 execute('INSERT INTO sessions(hash,user_id,expires) VALUES(?,?,?)', crypto.createHash('sha256').update(token).digest('hex'), userId, Date.now() + 600000);
 return { id: userId, email: `fixture${index}@gmail.com`, cookie: '__Host-tamed-reader=' + token };
}
const author = user(0), reviewers = Array.from({ length: 24 }, (_, index) => user(index + 1)), reader = user(100, false);
const now = Date.now();
execute('INSERT INTO issues(id,title,starts_at,ends_at,snapshot_ready) VALUES(?,?,?,?,1)', 'round-1', 'Round one', now, now + 604800000);
function piece(pieceId, ownerId = author.id, moderation = 'approved') {
 execute('INSERT INTO pieces(id,issue_id,owner_id,submission_id,review_title,review_text,public_title,public_text,language,genre,consent_at,moderation,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)', pieceId, 'round-1', ownerId, 'SUB-' + pieceId, 'Anonymous title ' + pieceId, 'Anonymous manuscript body without identity.', 'Public title ' + pieceId, 'Publishable manuscript body.', 'English', 'fiction', now, moderation, now);
}
piece('first-piece');
for (const [index, reviewer] of reviewers.entries()) execute('INSERT INTO assignments(id,issue_id,piece_id,reviewer_id,weight,created_at) VALUES(?,?,?,?,?,?)', 'assignment-' + index, 'round-1', 'first-piece', reviewer.id, index === 0 ? 2 : 1, now);
execute('INSERT INTO writer_rankings(writer_key,name,user_id,legacy_points,legacy_total,legacy_count,points) VALUES(?,?,?,0,0,0,0)', 'author', 'Author', author.id);

assert.equal((await request('/api/community/review?id=assignment-0')).response.status, 401);
assert.equal((await request('/api/community/review?id=assignment-0', null, reviewers[1].cookie)).response.status, 404);
assert.equal((await request('/api/community/review?id=assignment-0', null, reader.cookie)).response.status, 403);
const reviewCopy = await request('/api/community/review?id=assignment-0', null, reviewers[0].cookie);
assert.equal(reviewCopy.response.status, 200);
for (const forbidden of ['owner_id', 'registration', 'byline', 'score', 'cover', 'real_name', 'pen_name', 'user-0', 'BCWO-0', 'fixture0', 'SUB-']) assert(!JSON.stringify(reviewCopy.body).includes(forbidden), 'Private identity leaked: ' + forbidden);
assert.equal((await request('/api/community/public?id=first-piece')).response.status, 404);
assert.equal((await request('/api/community/review', { assignmentId: 'assignment-0', rating: 11, feedback: 'Thoughtful constructive feedback for this piece.' }, reviewers[0].cookie)).response.status, 400);
assert.equal((await request('/api/community/review', { assignmentId: 'assignment-0', rating: 3, feedback: 'Thoughtful constructive feedback for this piece.' }, reviewers[0].cookie, 'https://attacker.test')).response.status, 403);
for (let index = 0; index < 19; index++) {
 const saved = await request('/api/community/review', { assignmentId: 'assignment-' + index, rating: index === 0 ? 10 : 1, feedback: 'Thoughtful constructive feedback for this piece.', publicConsent: true }, reviewers[index].cookie);
 assert.equal(saved.response.status, 200, JSON.stringify(saved.body));
}
assert.equal(get('SELECT review_count,status FROM pieces WHERE id=?', 'first-piece').review_count, 19);
assert.equal(get('SELECT status FROM pieces WHERE id=?', 'first-piece').status, 'pending', 'Nineteen people must not publish, even with double weighting');
const repeated = await request('/api/community/review', { assignmentId: 'assignment-0', rating: 2, feedback: 'A revised and constructive anonymous response.', publicConsent: true }, reviewers[0].cookie);
assert.equal(repeated.response.status, 200);
assert.equal(get('SELECT review_count FROM pieces WHERE id=?', 'first-piece').review_count, 19, 'Amending a vote cannot increase count');
assert.equal((await request('/api/community/review', { assignmentId: 'assignment-19', rating: 1, feedback: 'Thoughtful constructive feedback for this piece.' }, reviewers[19].cookie)).response.status, 200);
const published = get('SELECT * FROM pieces WHERE id=?', 'first-piece');
assert.equal(published.status, 'accepted'); assert.equal(published.review_count, 20); assert.equal(published.score, 23 / 21, 'Low scores must publish too; double weight affects mean only');
assert.equal(get("SELECT COUNT(*) AS count FROM activity WHERE id='published:first-piece'").count, 1);
assert.equal((await request('/api/community/public?id=first-piece')).response.status, 200);
assert.equal((await request('/api/community/rate', { pieceId: 'first-piece', rating: 10 }, author.cookie)).response.status, 403);
assert.equal((await request('/api/community/rate', { pieceId: 'first-piece', rating: 10 }, reader.cookie)).response.status, 403);
assert.equal((await request('/api/community/rate', { pieceId: 'first-piece', rating: 10 }, reviewers[20].cookie)).response.status, 200);
assert.equal(get('SELECT review_count FROM pieces WHERE id=?', 'first-piece').review_count, 21);
assert.equal((await request('/api/community/rate', { pieceId: 'first-piece', rating: 10 }, reviewers[0].cookie)).response.status, 200);
assert.equal(get('SELECT review_count FROM pieces WHERE id=?', 'first-piece').review_count, 21);
const stats = await request('/api/community/stats?id=first-piece', null, author.cookie);
assert.equal(stats.body.distribution.reduce((sum, bin) => sum + bin.count, 0), 21);
assert.equal((await request('/api/community/stats?id=first-piece', null, reviewers[0].cookie)).response.status, 404);
assert(!JSON.stringify(stats.body).includes('user-1'), 'Author feedback cannot reveal reviewer identity');
execute('UPDATE reviews SET public_approved=1 WHERE piece_id=? AND user_id=?', 'first-piece', reviewers[0].id);
assert.equal((await request('/api/community/public?id=first-piece')).body.reviews.length, 1);

// Reader engagements, names, private libraries and cooldown use the real API.
assert.equal((await request('/api/comments', { article: 'first-piece', text: 'A reader can join the conversation.' }, reader.cookie)).response.status, 201);
assert.equal((await request('/api/likes', { article: 'first-piece', liked: true }, reader.cookie)).body.likes, 1);
assert.equal((await request('/api/likes', { article: 'first-piece', liked: true }, reader.cookie)).body.likes, 1);
assert.equal((await request('/api/account', { action: 'penName', penName: 'A New Pen Name' }, reader.cookie)).response.status, 200);
assert.equal(get('SELECT real_name FROM users WHERE id=?', reader.id).real_name, 'Real Name 100');
assert.equal((await request('/api/account', { action: 'penName', penName: 'Too Soon' }, reader.cookie)).response.status, 409);
const annotation = { id: 'annotation-fixture-1', slug: 'first-piece', kind: 'highlight', color: 'green', quote: 'A passage', note: 'Private note', start: { block: 'passage-0', offset: 0 }, end: { block: 'passage-0', offset: 5 }, updatedAt: new Date().toISOString() };
assert.equal((await request('/api/account', { action: 'save', annotation }, reader.cookie)).response.status, 200);
assert.equal((await request('/api/account?library=1', null, reader.cookie)).body.annotations.length, 1);
assert.equal((await request('/api/account?library=1', null, author.cookie)).body.annotations.length, 0);
assert.equal((await request('/api/account', { action: 'delete', id: annotation.id }, author.cookie)).response.status, 200);
assert.equal((await request('/api/account?library=1', null, reader.cookie)).body.annotations.length, 1);

// Assignment quota, self/conflict exclusions, and unsupported formats.
for (let index = 0; index < 9; index++) piece('candidate-' + index);
const fresh = reviewers[23];
const firstDesk = await request('/api/community/desk', null, fresh.cookie);
assert.equal(firstDesk.response.status, 200); assert.equal(firstDesk.body.assignments.length, 5);
assert.equal((await request('/api/community/desk', null, fresh.cookie)).body.assignments.length, 5);
assert.equal((await request('/api/community/more', {}, fresh.cookie)).response.status, 403);
const currentRound = get('SELECT issue_id FROM assignments WHERE reviewer_id=? AND piece_id!=?', fresh.id, 'first-piece').issue_id;
assert.notEqual(currentRound, 'round-1', 'Older pending pieces must receive assignments in the new weekly round');
execute('UPDATE issue_members SET weight=2 WHERE issue_id=? AND user_id=?', currentRound, fresh.id);
for (const assignment of firstDesk.body.assignments) assert.equal((await request('/api/community/review', { assignmentId: assignment.id, rating: 7, feedback: 'Specific constructive feedback on this manuscript.' }, fresh.cookie)).response.status, 200);
const extraResults = await Promise.all([request('/api/community/more', {}, fresh.cookie), request('/api/community/more', {}, fresh.cookie)]);
assert(extraResults.some(result => result.response.status === 200));
assert.equal(get('SELECT COUNT(*) AS count FROM assignments a LEFT JOIN reviews r ON r.assignment_id=a.id WHERE a.reviewer_id=? AND a.extra=1 AND r.user_id IS NULL', fresh.id).count, 1, 'Concurrent Review more clicks must not hoard assignments');
const frozen = get('SELECT weight FROM issue_members WHERE issue_id=? AND user_id=?', currentRound, fresh.id).weight;
execute('UPDATE users SET untamed=0 WHERE id=?', fresh.id);
assert.equal(get('SELECT weight FROM issue_members WHERE issue_id=? AND user_id=?', currentRound, fresh.id).weight, frozen);
const authorDesk = await request('/api/community/desk', null, author.cookie);
assert.equal(authorDesk.body.assignments.length, 0, 'An author cannot receive their own submissions');
const upload = new FormData(); upload.set('action', 'beginUpload'); upload.set('bcwoId', 'BCWO-0'); upload.set('verificationEmail', author.email); upload.set('manuscript', JSON.stringify({ name: 'bad.pdf' }));
const refused = await worker.fetch(new Request('https://tamed.test/api/submissions', { method: 'POST', headers: { origin: 'https://tamed.test', cookie: author.cookie }, body: upload }), env);
assert.equal(refused.status, 400); assert((await refused.json()).error.includes('TXT or DOCX'));
const submission = { submissionId: 'NEW-SUBMISSION', title: 'An anonymous title', text: 'An original manuscript with enough text for anonymous peer review.', cover: 'data:image/jpeg;base64,/9j/AA==', language: 'English', genre: 'fiction', consent: true };
assert.equal((await request('/api/community/submit', { ...submission, text: 'Real Name 0 wrote this manuscript with enough words.' }, author.cookie)).response.status, 400);
assert.equal((await request('/api/community/submit', submission, reader.cookie)).response.status, 403);
const queued = await request('/api/community/submit', submission, author.cookie);
assert.equal(queued.response.status, 200, JSON.stringify(queued.body));
assert.equal((await request('/api/community/submit', submission, author.cookie)).body.id, queued.body.id, 'Retry must not create a second review copy');

// Google token verification: real RSA signatures, audience, expiry, nonce, single-use and sessions.
async function credential(nonce, options = {}) { return new SignJWT({ email: 'google-reader@gmail.com', email_verified: true, name: 'Google Reader', nonce, ...options.claims }).setProtectedHeader({ alg: 'RS256', kid: 'fixture-key' }).setIssuer('https://accounts.google.com').setSubject(options.subject || 'google-reader-subject').setAudience(options.audience || env.GOOGLE_CLIENT_ID).setIssuedAt().setExpirationTime(options.expiry || '5m').sign(privateKey); }
function cookieOf(response, name) { return response.headers.getSetCookie().find(value => value.startsWith(name + '='))?.split(';')[0] || ''; }
const config = await request('/api/auth/google'); const nonceCookie = cookieOf(config.response, '__Host-tamed-google-nonce');
assert(nonceCookie); assert.equal(config.body.clientId, env.GOOGLE_CLIENT_ID);
assert.equal((await request('/api/auth/google', { credential: await credential(config.body.nonce, { audience: 'wrong-client' }) }, nonceCookie)).response.status, 401);
assert.equal((await request('/api/auth/google', { credential: await credential('wrong-nonce') }, nonceCookie)).response.status, 401);
assert.equal((await request('/api/auth/google', { credential: await credential(config.body.nonce, { expiry: Math.floor(Date.now() / 1000) - 60 }) }, nonceCookie)).response.status, 401);
const signIn = await request('/api/auth/google', { credential: await credential(config.body.nonce), email: author.email, registrationId: 'BCWO-0' }, nonceCookie);
assert.equal(signIn.response.status, 200, JSON.stringify(signIn.body));
const sessionCookie = cookieOf(signIn.response, '__Host-tamed-reader'); assert(sessionCookie);
assert(signIn.response.headers.getSetCookie().some(value => value.includes('HttpOnly') && value.includes('Secure') && value.includes('SameSite=lax')));
assert.equal((await request('/api/auth/google', { credential: await credential(config.body.nonce) }, nonceCookie)).response.status, 401);
assert.equal((await request('/api/account', null, sessionCookie)).body.registered, false);
assert.equal((await request('/api/account', { action: 'logout' }, sessionCookie)).response.status, 200);
assert.equal((await request('/api/account', null, sessionCookie)).response.status, 401);
const writerConfig = await request('/api/auth/google');
const writerLogin = await request('/api/auth/google', { credential: await credential(writerConfig.body.nonce, { subject: 'sub-0', claims: { email: author.email } }) }, cookieOf(writerConfig.response, '__Host-tamed-google-nonce'));
assert.equal(writerLogin.response.status, 200);
assert.equal((await request('/api/account', null, cookieOf(writerLogin.response, '__Host-tamed-reader'))).body.registered, true, 'Verified Google email must automatically match BCWO eligibility');
// ID + registration email: exact active matching, no codes, shared identity with Google.
const idLogin = await request('/api/auth/registration', { registrationId: 'bcwo-0', email: author.email.toUpperCase() });
assert.equal(idLogin.response.status, 200, JSON.stringify(idLogin.body));
assert.equal((await request('/api/account', null, cookieOf(idLogin.response, '__Host-tamed-reader'))).body.registered, true);
assert.equal((await request('/api/auth/registration', { registrationId: 'wrong-id', email: author.email })).response.status, 401);
assert.equal((await request('/api/auth/registration', { registrationId: 'BCWO-0', email: 'someone-else@gmail.com' })).response.status, 401);
assert.equal((await request('/api/auth/registration', { registrationId: 'BCWO-0', email: author.email }, '', 'https://attacker.test')).response.status, 403);
const idFirst = await request('/api/auth/registration', { registrationId: 'ID-FIRST', email: 'id-first@gmail.com' });
assert.equal(idFirst.response.status, 200, JSON.stringify(idFirst.body));
const idFirstUser = get('SELECT id FROM users WHERE email=?', 'id-first@gmail.com').id;
const idFirstNonce = await request('/api/auth/google');
assert.equal((await request('/api/auth/google', { credential: await credential(idFirstNonce.body.nonce, { subject: 'verified-id-first-google', claims: { email: 'id-first@gmail.com' } }) }, cookieOf(idFirstNonce.response, '__Host-tamed-google-nonce'))).response.status, 200);
assert.equal(get('SELECT id FROM users WHERE email=?', 'id-first@gmail.com').id, idFirstUser, 'Google and ID login must share the same user/library');
assert.equal(get('SELECT google_sub FROM users WHERE id=?', idFirstUser).google_sub, 'verified-id-first-google');
const googleFirstId = get('SELECT id FROM users WHERE email=?', 'google-reader@gmail.com').id;
extraRegistrations.set('google-reader@gmail.com', { registration_id: 'GOOGLE-FIRST-REG', real_name: 'Google First Writer', legacy_token: 'google-first-legacy' });
const googleFirstIdLogin = await request('/api/auth/registration', { registrationId: 'GOOGLE-FIRST-REG', email: 'google-reader@gmail.com' });
assert.equal(googleFirstIdLogin.response.status, 200);
assert.equal(get('SELECT id FROM users WHERE email=?', 'google-reader@gmail.com').id, googleFirstId);
assert.equal(get('SELECT google_sub FROM users WHERE id=?', googleFirstId).google_sub, 'google-reader-subject', 'ID access cannot replace a verified Google subject');
legacyBridge = true;
assert.equal((await request('/api/auth/registration', { registrationId: 'BCWO-0', email: author.email })).response.status, 200, 'Existing account backend remains compatible');
assert.equal((await request('/api/auth/registration', { registrationId: 'wrong-id', email: author.email })).response.status, 401, 'Legacy email-only bridge cannot ignore a mismatching ID');
legacyBridge = false;
for (let attempt = 0; attempt < 6; attempt++) assert.equal((await request('/api/auth/registration', { registrationId: 'missing-limited-id', email: 'limited-attempt@gmail.com' })).response.status, 401);
assert.equal((await request('/api/auth/registration', { registrationId: 'missing-limited-id', email: 'limited-attempt@gmail.com' })).response.status, 429);
bridgeFailure = true;
assert.equal((await request('/api/auth/registration', { registrationId: 'BCWO-0', email: author.email })).response.status, 503, 'ID login cannot succeed during registration outage');
const offlineConfig = await request('/api/auth/google');
const offlineLogin = await request('/api/auth/google', { credential: await credential(offlineConfig.body.nonce, { subject: 'offline-reader', claims: { email: 'offline-reader@gmail.com' } }) }, cookieOf(offlineConfig.response, '__Host-tamed-google-nonce'));
assert.equal(offlineLogin.response.status, 200); assert.equal(offlineLogin.body.linkPending, true);
const offlineCookie = cookieOf(offlineLogin.response, '__Host-tamed-reader');
const offlineProfile = await request('/api/account', null, offlineCookie);
assert.equal(offlineProfile.response.status, 200); assert.equal(offlineProfile.body.registered, false); assert.equal(offlineProfile.body.linkPending, true);
assert.equal((await request('/api/comments', { article: 'first-piece', text: 'A Google reader can still respond during a registration outage.' }, offlineCookie)).response.status, 201);
assert.equal((await request('/api/likes', { article: 'first-piece', liked: true }, offlineCookie)).response.status, 200);
assert.equal((await request('/api/community/desk', null, offlineCookie)).response.status, 503, 'Reader fallback must not grant private review access');
bridgeFailure = false;

// Authenticated Google session -> unchanged upload route -> actual Apps Script.
uploadBackend = createBackend({ accounts: true });
uploadBackend.writers.rows[1][0] = 'BCWO-0'; uploadBackend.writers.rows[1][3] = 'Real Name 0'; uploadBackend.writers.rows[1][4] = author.email;
const oldEndpoint = process.env.GOOGLE_SCRIPT_URL; process.env.GOOGLE_SCRIPT_URL = env.GOOGLE_SCRIPT_URL;
const manuscript = Buffer.from('A complete original manuscript for the authenticated upload.'), coverBytes = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), uploadId = crypto.randomUUID();
function uploadForm(action) { const form = new FormData(); for (const [key, value] of Object.entries({ action, uploadId, bcwoId: 'BCWO-0', verificationEmail: author.email })) form.set(key, value); return form; }
async function sendUpload(form, cookie = author.cookie) { const response = await worker.fetch(new Request('https://tamed.test/api/submissions', { method: 'POST', headers: { origin: 'https://tamed.test', cookie }, body: form }), env); return { response, body: await response.json() }; }
const begin = uploadForm('beginUpload');
for (const [key, value] of Object.entries({ title: 'Original upload title', email: author.email, writerName: 'Spoofed Name', penName: 'Spoofed Pen', publishPreference: 'pen-name', categories: 'fiction', language: 'English', originalWork: 'on', submissionPolicy: 'on', contactConsent: 'on', manuscript: JSON.stringify({ name: 'story.txt', size: manuscript.length, type: 'text/plain' }), coverImage: JSON.stringify({ name: 'cover.png', size: coverBytes.length, type: 'image/png' }) })) begin.set(key, value);
const began = await sendUpload(begin); assert.equal(began.response.status, 200, JSON.stringify(began.body));
for (const [kind, bytes] of [['manuscript', manuscript], ['coverImage', coverBytes]]) { const part = uploadForm('uploadPart'); part.set('kind', kind); part.set('index', '0'); part.set('part', new File([bytes], 'part')); const result = await sendUpload(part); assert.equal(result.response.status, 200, JSON.stringify(result.body)); }
const finished = await sendUpload(uploadForm('finishUpload')); assert.equal(finished.response.status, 200, JSON.stringify(finished.body)); assert(finished.body.submissionId);
assert.equal(uploadBackend.submissions.rows.length, 2); assert.equal(uploadBackend.submissions.rows[1][2], 'Real Name 0', 'Typed names cannot replace the authenticated registered name');
assert.equal((await sendUpload(uploadForm('finishUpload'))).body.submissionId, finished.body.submissionId);
assert.equal(uploadBackend.submissions.rows.length, 2);
process.env.GOOGLE_SCRIPT_URL = oldEndpoint;

// Execute the actual Apps Script bridge with local-only Google fixtures.
const backend = createBackend({ accounts: true });
backend.context.PropertiesService.getScriptProperties().setProperty('TAMED_BRIDGE_SECRET', env.TAMED_BRIDGE_SECRET);
const assertion = { action: 'accountGoogleBridge', email: backend.credentials.verificationEmail, timestamp: Date.now(), nonce: crypto.randomUUID() };
assertion.signature = crypto.createHmac('sha256', env.TAMED_BRIDGE_SECRET).update(JSON.stringify([assertion.email, assertion.timestamp, assertion.nonce])).digest('hex');
assert.equal(backend.post({ ...assertion, signature: '0'.repeat(64) }).success, false);
const linked = backend.post(assertion); assert.equal(linked.registered, true); assert(linked.token);
assert.equal(backend.post(assertion).success, false, 'Bridge assertions must be single-use');
assert.equal(backend.sent.length, 0, 'Google sign-in must send no email');
assert.equal(backend.post({ action: 'accountStart', registrationId: backend.credentials.bcwoId, email: assertion.email }).success, false, 'Obsolete email-code login must be disabled once Google bridge is configured');
const anotherRegistration = [...backend.writers.rows[1]]; anotherRegistration[0] = 'BCWO-SECOND'; backend.writers.rows.push(anotherRegistration);
function bridgeAssertion(registrationId = '') {
 const data = { action: 'accountGoogleBridge', bridgeVersion: 2, email: assertion.email, timestamp: Date.now(), nonce: crypto.randomUUID(), registrationId };
 data.signature = crypto.createHmac('sha256', env.TAMED_BRIDGE_SECRET).update(JSON.stringify([data.email, data.timestamp, data.nonce, registrationId.toLowerCase()])).digest('hex'); return data;
}
assert.equal(backend.post(bridgeAssertion()).requiresRegistrationId, true, 'Shared registration emails should open a reader account and request an exact ID');
assert.equal(backend.post(bridgeAssertion('bcwo-second')).registrationId, 'BCWO-SECOND');
const boundId = bridgeAssertion('bcwo-second'); assert.equal(backend.post({ ...boundId, registrationId: backend.credentials.bcwoId }).success, false, 'Version-two signatures bind the registration ID');
assert(bridgeCalls > 0);
execute("UPDATE pieces SET moderation='held' WHERE id='first-piece'");
await worker.scheduled({}, env);
assert.equal((await request('/api/community/public?id=first-piece')).response.status, 404);
assert.equal(get('SELECT average FROM writer_rankings WHERE user_id=?', author.id).average, null, 'Held writing must not affect public writer averages');
execute("UPDATE pieces SET moderation='approved' WHERE id='first-piece'");
await worker.scheduled({}, env);
assert.equal((await request('/api/community/public?id=first-piece')).response.status, 200);
assert.equal(get("SELECT COUNT(*) AS count FROM activity WHERE id='published:first-piece'").count, 1, 'Maintenance retries must not duplicate publication');
console.log('PASS: Google signatures/audience/expiry/nonce/replay; authenticated email linking; private review identities and libraries; 1–10 validation; 20 distinct voters; low-score publication; weighted live amendments; author-only histograms; reader engagement; pen-name cooldown; five-assignment quota; upload format restriction; retry-safe review copies. No tabs, emails, real accounts or remote writes.');
