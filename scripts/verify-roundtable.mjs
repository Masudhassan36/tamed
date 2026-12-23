import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { generateKeyPair, exportJWK, SignJWT } from 'jose';
import { createRequire } from 'node:module';
import { isEditorId } from '../src/lib/editor-role.ts';
assert(isEditorId('eD-048289'));for(const id of ['ED-12345','ED-1234567','xED-123456','ED-12345x','BCWO-01-123456'])assert(!isEditorId(id));
import { historicalRating } from '../src/lib/historical-rating.ts';
assert.deepEqual(['3','3+','4','4+','5','5+'].map(historicalRating),[5,6,7,8,9,10]);
assert.equal(historicalRating(null),null);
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
process.env.GOOGLE_SCRIPT_URL=env.GOOGLE_SCRIPT_URL;
const { publicKey, privateKey } = await generateKeyPair('RS256');
const key = await exportJWK(publicKey); key.kid = 'fixture-key'; key.alg = 'RS256';
let bridgeCalls = 0;
let syncBackend;
let editorBackend,editorBackendToken;
const ownedWorks=new Map();
let uploadBackend;
let bridgeFailure = false;
let legacyBridge = false;
const editorAliases=new Map();
const extraRegistrations = new Map([['id-first@gmail.com', { registration_id: 'ID-FIRST', real_name: 'ID First Writer', legacy_token: 'id-first-legacy-token' }]]);
globalThis.fetch = async (url, options) => {
 if (String(url) === 'https://www.googleapis.com/oauth2/v3/certs') return Response.json({ keys: [key] });
 assert.equal(String(url), env.GOOGLE_SCRIPT_URL, 'Tests cannot contact real services');
 const data = JSON.parse(options.body);
 if(data.action.startsWith('accountEditor'))return Response.json(editorBackend?editorBackend.post({...data,token:editorBackendToken}):{success:false});
 if(data.action==='accountCommunitySync')return Response.json(syncBackend?syncBackend.post(data):{success:false});
 if (data.action === 'accountGoogleBridge') {
  bridgeCalls++;
  assert.equal(data.signature, crypto.createHmac('sha256', env.TAMED_BRIDGE_SECRET).update(JSON.stringify(data.bridgeVersion === 2 ? [data.email, data.timestamp, data.nonce, data.registrationId || ''] : [data.email, data.timestamp, data.nonce])).digest('hex'));
  if (bridgeFailure) return Response.json({ success: false, code: 'INVALID_REQUEST' });
  if (legacyBridge && data.bridgeVersion === 2) return Response.json({ success: false, accountProtocol: 1 });
  const user = editorAliases.get(data.email+':'+String(data.registrationId||'').toLowerCase()) || extraRegistrations.get(data.email) || database.prepare('SELECT * FROM users WHERE email=?').get(data.email);
  const registered = !!user?.registration_id && (legacyBridge || !data.registrationId || user.registration_id.toLowerCase() === data.registrationId.toLowerCase());
  return Response.json({ success: true, accountProtocol: 1, registered, ...(registered ? { registrationId: user.registration_id, name: user.real_name, token: user.legacy_token } : {}) });
 }
 if (data.action === 'accountProfile') return Response.json({ success: true, profile: { name: 'Fixture', works: ownedWorks.get(data.token)||[{ id: data.token==='legacy-token-300'?'EDITOR-SUBMISSION':'NEW-SUBMISSION', title: 'Original' }], activity: [], likes: [], annotations: [], ranks: [] } });
 if(data.action==='accountDownload'){const owned=(ownedWorks.get(data.token)||[]).some(work=>work.id===data.id);return Response.json({success:owned,accountProtocol:1,...(owned?{data:Buffer.from('Original manuscript: '+data.id).toString('base64'),name:data.id+'.txt',type:'text/plain'}:{code:'ACCOUNT_NOT_FOUND'})});}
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
// Account drafts: actual authenticated Worker and SQLite, including two-device races.
assert.equal((await request('/api/community/drafts')).response.status,401);
assert.equal((await request('/api/community/drafts',null,reader.cookie)).response.status,403);
const draftId=crypto.randomUUID(),draftBody={action:'save',id:draftId,revision:0,saveId:crypto.randomUUID(),title:'Unfinished chapter',text:'TAMED-DOCUMENT/1\n# A chapter\n\n**Words** and বাংলা লেখার খসড়া।',language:'Bengali',genre:'fiction'};
const firstDraft=await request('/api/community/drafts',draftBody,author.cookie);assert.equal(firstDraft.response.status,200,JSON.stringify(firstDraft.body));assert.equal(firstDraft.body.draft.revision,1);
assert.equal((await request('/api/community/drafts',draftBody,author.cookie)).body.draft.revision,1,'Lost response retry must not create another version');
const secondDevice=await request('/api/community/drafts?id='+draftId,null,author.cookie);assert.equal(secondDevice.body.draft.text,draftBody.text);
assert.equal((await request('/api/community/drafts?id='+draftId,null,reviewers[0].cookie)).response.status,404);
assert.equal((await request('/api/community/drafts',{...draftBody,revision:1,saveId:crypto.randomUUID(),text:'Attempted overwrite by another account'},reviewers[0].cookie)).response.status,409);
assert.equal((await request('/api/community/drafts?id='+draftId,null,author.cookie)).body.draft.text,draftBody.text);
const newVersion={...draftBody,revision:1,saveId:crypto.randomUUID(),text:draftBody.text+'\n\nNew paragraph from the first device.'};assert.equal((await request('/api/community/drafts',newVersion,author.cookie)).body.draft.revision,2);
const stale=await request('/api/community/drafts',{...draftBody,revision:1,saveId:crypto.randomUUID(),text:'The second device still has an old version.'},author.cookie);assert.equal(stale.response.status,409);
assert.equal((await request('/api/community/drafts?id='+draftId,null,author.cookie)).body.draft.text,newVersion.text);
assert.equal((await request('/api/community/drafts',{action:'delete',id:draftId,revision:1},author.cookie)).response.status,409,'Stale delete cannot remove a newer draft');
const [raceA,raceB]=await Promise.all(['A','B'].map(suffix=>request('/api/community/drafts',{...newVersion,revision:2,saveId:crypto.randomUUID(),title:'Concurrent '+suffix},author.cookie)));assert.deepEqual([raceA.response.status,raceB.response.status].sort(),[200,409]);
const copyId=crypto.randomUUID();assert.equal((await request('/api/community/drafts',{...draftBody,id:copyId,saveId:crypto.randomUUID(),title:'Separate copy'},author.cookie)).response.status,200);
const summaries=(await request('/api/community/drafts',null,author.cookie)).body.drafts;assert(summaries.some(item=>item.id===copyId)&&summaries.some(item=>item.id===draftId));assert(summaries.every(item=>!('text' in item)));
assert.equal((await request('/api/community/drafts',{...draftBody,id:crypto.randomUUID(),saveId:crypto.randomUUID(),text:'ক'.repeat(149970)},author.cookie)).response.status,200,'Large Bengali drafts fit the request body limit');
assert.equal((await request('/api/community/drafts',{...draftBody,id:crypto.randomUUID(),saveId:crypto.randomUUID(),text:'x'.repeat(150001)},author.cookie)).response.status,400);
assert.equal((await request('/api/community/drafts',{...draftBody,id:crypto.randomUUID(),saveId:crypto.randomUUID()},author.cookie,'https://evil.test')).response.status,403);
assert.equal((await request('/api/community/drafts',{action:'delete',id:draftId,revision:3},author.cookie)).response.status,200);
assert.equal((await request('/api/community/drafts?id='+draftId,null,author.cookie)).response.status,404);
assert.equal((await request('/api/community/drafts',{...newVersion,revision:3,saveId:crypto.randomUUID()},author.cookie)).response.status,409,'Autosave from an old device cannot resurrect a deleted draft');
for(let index=0;index<55;index++)execute('INSERT INTO writing_drafts(owner_id,id,title,text,language,genre,revision,last_save_id,updated_at) VALUES(?,?,?,?,?,?,1,?,?)',author.id,crypto.randomUUID(),'Draft '+index,'Private writing','English','poetry',crypto.randomUUID(),Date.now()+index);
const draftPage=(await request('/api/community/drafts',null,author.cookie)).body;assert.equal(draftPage.drafts.length,50);assert.equal(draftPage.nextOffset,50);assert((await request('/api/community/drafts?offset=50',null,author.cookie)).body.drafts.length>=5);
console.log('PASS: multiple private account drafts; cross-device reopen; retry-safe saves; stale and concurrent write protection; separate copies; no reviewer access; large Bengali documents; CSRF; revision-safe deletion and pagination.');

const now = Date.now();
const releaseTime=Math.floor((now-21600000)/(7*86400000))*(7*86400000)+21600000+7*86400000;
execute('INSERT INTO issues(id,title,starts_at,ends_at,snapshot_ready) VALUES(?,?,?,?,1)', 'round-1', 'Round one', now, now + 604800000);
function piece(pieceId, ownerId = author.id, moderation = 'approved') {
 execute('INSERT INTO pieces(id,issue_id,owner_id,submission_id,review_title,review_text,public_title,public_text,cover_url,language,genre,consent_at,moderation,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)', pieceId, 'round-1', ownerId, 'SUB-' + pieceId, 'Anonymous title ' + pieceId, 'Anonymous manuscript body without identity.', 'Public title ' + pieceId, 'A complete publishable manuscript body for the journal.', 'data:image/png;base64,iVBORw0KGgo=', 'English', 'fiction', now, moderation, now);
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
execute('UPDATE users SET untamed=1 WHERE id=?', reviewers[0].id);
for (let index = 0; index < 4; index++) {
 const saved = await request('/api/community/review', { assignmentId: 'assignment-' + index, rating: index === 0 ? 10 : 1, feedback: 'Thoughtful constructive feedback for this piece.', publicConsent: true }, reviewers[index].cookie);
 assert.equal(saved.response.status, 200, JSON.stringify(saved.body));
}
assert.equal(get('SELECT review_count,status FROM pieces WHERE id=?', 'first-piece').review_count, 4);
assert.equal(get('SELECT status FROM pieces WHERE id=?', 'first-piece').status, 'pending', 'Four people must not publish, even with double weighting');
const repeated = await request('/api/community/review', { assignmentId: 'assignment-0', rating: 2, feedback: 'A revised and constructive anonymous response.', publicConsent: true }, reviewers[0].cookie);
assert.equal(repeated.response.status, 409);
assert.equal(get('SELECT review_count FROM pieces WHERE id=?', 'first-piece').review_count, 4, 'A second vote cannot increase count');
assert.equal((await request('/api/community/review', { assignmentId: 'assignment-4', rating: 1, feedback: 'Thoughtful constructive feedback for this piece.' }, reviewers[4].cookie)).response.status, 200);
assert.equal(get("SELECT status FROM pieces WHERE id='first-piece'").status,'pending','The fifth writer qualifies work but does not publish it immediately');
await worker.scheduled({scheduledTime:releaseTime},env);assert.equal(get("SELECT status FROM pieces WHERE id='first-piece'").status,'pending','Five ratings alone never publish without an editor decision');
execute("INSERT INTO editor_decisions(piece_id,actor,decision,note,decided_at) VALUES('first-piece','editor-fixture','schedule','',?)",now);
await worker.scheduled({scheduledTime:releaseTime-1},env);assert.equal(get("SELECT status FROM pieces WHERE id='first-piece'").status,'pending','No publication before Thursday noon');
await worker.scheduled({scheduledTime:releaseTime},env);
const published = get('SELECT * FROM pieces WHERE id=?', 'first-piece');
assert.equal(published.status, 'accepted'); assert.equal(published.review_count, 5); assert.equal(published.score, 24 / 6, 'Low scores must publish too; double weight affects mean only');
assert.equal(get("SELECT COUNT(*) AS count FROM activity WHERE id='published:first-piece'").count, 1);
assert.equal((await request('/api/community/public?id=first-piece')).response.status, 200);
assert.equal((await request('/api/community/rate', { pieceId: 'first-piece', rating: 10 }, author.cookie)).response.status, 403);
assert.equal((await request('/api/community/rate', { pieceId: 'first-piece', rating: 10 }, reader.cookie)).response.status, 403);
assert.equal((await request('/api/community/rate', { pieceId: 'first-piece', rating: 10 }, reviewers[20].cookie)).response.status, 200);
assert.equal(get('SELECT review_count FROM pieces WHERE id=?', 'first-piece').review_count, 6);
assert.equal((await request('/api/community/rate', { pieceId: 'first-piece', rating: 10 }, reviewers[0].cookie)).response.status, 200);
assert.equal(get('SELECT review_count FROM pieces WHERE id=?', 'first-piece').review_count, 6);
const stats = await request('/api/community/stats?id=first-piece', null, author.cookie);
assert.equal(stats.body.distribution.reduce((sum, bin) => sum + bin.count, 0), 6);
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
const firstSelection=new Set(firstDesk.body.assignments.map(item=>item.id));
const shuffled=await request('/api/community/more',{},fresh.cookie);
assert.equal(shuffled.response.status,200);assert.equal(shuffled.body.assignments.length,5);
assert(shuffled.body.assignments.some(item=>!firstSelection.has(item.id)),'Shuffle should mix in unseen work');
for (const assignment of firstDesk.body.assignments) assert.equal((await request('/api/community/review', { assignmentId: assignment.id, rating: 7, feedback: 'Specific constructive feedback on this manuscript.' }, fresh.cookie)).response.status, 200,'Rotating must not invalidate an open review');
const extraResults=await Promise.all([request('/api/community/more',{},fresh.cookie),request('/api/community/more',{},fresh.cookie)]);
assert(extraResults.every(result=>result.response.status===200));
assert(get("SELECT COUNT(*) AS count FROM assignments WHERE reviewer_id=? AND extra=0",fresh.id).count<=5,'Concurrent refresh cannot exceed five active pieces');
assert.equal((await request('/api/community/desk',null,fresh.cookie)).body.completedCount,5);
const raceAssignment=(await request('/api/community/desk',null,fresh.cookie)).body.assignments[0];
const race=await Promise.all([7,8].map(rating=>request('/api/community/review',{assignmentId:raceAssignment.id,rating,feedback:'Another thoughtful response to this manuscript.'},fresh.cookie)));
assert.deepEqual(race.map(result=>result.response.status).sort(),[200,409]);
assert.equal(get('SELECT COUNT(*) AS count FROM reviews WHERE user_id=?',fresh.id).count,6);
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

// Archive ratings are actual votes, immutable, weighted and never self-authored.
const catalogText=fs.readFileSync('.cloudflare/writer-catalog.ts','utf8');
const catalog=JSON.parse(catalogText.slice(catalogText.indexOf('new Map(')+8,catalogText.indexOf('); const ratings')));
const [archivedId,archived]=catalog.find(([,article])=>article.rank);
const archivedBaseline=historicalRating(archived.rating),authorBaseline=get('SELECT legacy_total FROM writer_rankings WHERE writer_key=?',archived.rank.name).legacy_total;
const historicalSummary=(await request('/api/community/archive-ratings?slug='+archived.slug)).body;
assert.equal(historicalSummary.editorialCount,1);assert.equal(historicalSummary.editorialScore,archivedBaseline);assert.equal(historicalSummary.score,null);
assert.equal(get('SELECT COUNT(*) AS count FROM archive_ratings').count,0,'Preserving history must not invent reviewers');
assert.equal((await request('/api/community/archive-ratings?slug='+archived.slug)).body.count,0);
assert.equal((await request('/api/community/rate-archive',{slug:archived.slug,rating:7},reader.cookie)).response.status,403);
execute('INSERT INTO article_owners(article_id,user_id) VALUES(?,?)',archivedId,author.id);
assert.equal((await request('/api/community/rate-archive',{slug:archived.slug,rating:7},author.cookie)).response.status,403);
execute('UPDATE users SET untamed=1 WHERE id=?',reviewers[1].id);
assert.equal((await request('/api/community/rate-archive',{slug:archived.slug,rating:7},reviewers[1].cookie)).response.status,200);
assert.equal((await request('/api/community/rate-archive',{slug:archived.slug,rating:7},reviewers[1].cookie)).response.status,200);
assert.equal((await request('/api/community/rate-archive',{slug:archived.slug,rating:8},reviewers[1].cookie)).response.status,409);
assert.equal((await request('/api/community/rate-archive',{slug:archived.slug,rating:9},reviewers[2].cookie)).response.status,200);
const archivedScore=(await request('/api/community/archive-ratings?slug='+archived.slug,null,reviewers[1].cookie)).body;
assert.equal(archivedScore.count,2);assert.equal(archivedScore.rating,7);assert.equal(archivedScore.score,23/3);assert.equal(archivedScore.editorialScore,archivedBaseline);
assert.equal(get('SELECT points FROM writer_rankings WHERE writer_key=?',archived.rank.name).points,authorBaseline+23);
// Total points determine rank even when another writer has a higher average.
for(let index=0;index<12;index++){
 const key='ranking-fixture-'+index;
 execute('INSERT INTO writer_rankings(writer_key,name,legacy_points,legacy_total,legacy_count,points,average) VALUES(?,?,99999,99999,500,99999,10)',key,key);
 execute('INSERT INTO archive_ratings(article_id,user_id,writer_key,slug,title,rating,weight,created_at) VALUES(?,?,?,?,?,?,1,?)','rank-vote-'+index,reviewers[3].id,key,'rank-vote-'+index,'Local fixture',10,Date.now());
}
for(let index=0;index<10;index++)execute('INSERT INTO archive_ratings(article_id,user_id,writer_key,slug,title,rating,weight,created_at) VALUES(?,?,?,?,?,?,1,?)','more-rank-vote-'+index,reviewers[3].id,'ranking-fixture-0','more-rank-vote-'+index,'Local fixture',5,Date.now());
execute('INSERT INTO writer_rankings(writer_key,name,legacy_points,legacy_total,legacy_count,points,average,rank,untamed) VALUES(?,?,999999,999999,500,999999,10,1,1)','legacy-only','Legacy only');
const rankedWriters=(await request('/api/community/rankings')).body.writers;
const totalLeader=rankedWriters.find(writer=>writer.id==='ranking-fixture-0'),higherAverage=rankedWriters.find(writer=>writer.id==='ranking-fixture-1');
assert.equal(totalLeader.points,60);assert.equal(totalLeader.average,60/11);assert(totalLeader.rank<higherAverage.rank,'Totals outrank a higher average');
assert.equal(get("SELECT rank FROM writer_rankings WHERE writer_key='legacy-only'").rank,null,'Unknown cached totals cannot replace actual preserved historical ratings');
assert.equal(rankedWriters.filter(writer=>writer.untamed).length,Math.ceil(rankedWriters.filter(writer=>writer.rank!==null).length/10));
assert((await request('/api/community/top-rated')).body.pieces.every(piece=>piece.points>0));
// Newly submitted work fills a previously empty desk, and never its author's desk.
const waiting=user(230);assert.equal((await request('/api/community/desk',null,waiting.cookie)).body.assignments.length,5);
execute(`INSERT INTO reviews(piece_id,user_id,weight,rating,feedback,created_at,updated_at) SELECT id,?,1,5,'Already read',?,? FROM pieces WHERE status='pending'`,waiting.id,now,now);
assert.equal((await request('/api/community/desk',null,waiting.cookie)).body.assignments.length,0);
piece('late-arrival');
assert.equal((await request('/api/community/desk',null,waiting.cookie)).body.assignments.length,1);
assert.equal((await request('/api/community/desk',null,waiting.cookie)).body.assignments[0].title,'Anonymous title late-arrival');
const unattended=user(231);
assert.equal((await request('/api/community/submit',submission,author.cookie)).response.status,200);
assert.equal(get('SELECT COUNT(*) AS count FROM assignments WHERE reviewer_id=? AND piece_id=? AND extra=0',unattended.id,queued.body.id).count,1,'New pieces fill free slots even before a writer opens their desk');
const conflicted=user(232);execute('INSERT INTO conflicts(reviewer_id,owner_id) VALUES(?,?)',conflicted.id,author.id);
assert.equal((await request('/api/community/desk',null,conflicted.cookie)).body.assignments.length,0,'Declared conflicts remain excluded');
const rotating=user(233),beforeRotation=(await request('/api/community/desk',null,rotating.cookie)).body.assignments;
execute('UPDATE assignments SET created_at=? WHERE reviewer_id=?',Date.now()-16*60000,rotating.id);
const afterRotation=(await request('/api/community/desk',null,rotating.cookie)).body.assignments;
assert(afterRotation.some(item=>!beforeRotation.some(previous=>previous.id===item.id)),'A desk rotates after fifteen minutes');
assert.equal(get('SELECT weight FROM archive_ratings WHERE article_id=? AND user_id=?',archivedId,reviewers[1].id).weight,2,'Later badge changes never rewrite a saved ballot');
// Both season formats receive the same authenticated writer privileges.
for(const [email,registrationId] of [['s1fixture@gmail.com','BCWO-01-abCd1'],['s2fixture@gmail.com','BCWO-S2-202610010001']]){
 extraRegistrations.set(email,{registration_id:registrationId,real_name:'Season Fixture',legacy_token:'season-fixture-token'});
 const login=await request('/api/auth/registration',{registrationId:registrationId.toLowerCase(),email});assert.equal(login.response.status,200,JSON.stringify(login.body));
 const cookie=login.response.headers.getSetCookie().find(value=>value.startsWith('__Host-tamed-reader='))?.split(';')[0];
 assert.equal((await request('/api/community/desk',null,cookie)).response.status,200);
 assert.equal((await request('/api/auth/registration',{registrationId,email:'wrong-season-fixture@gmail.com'})).response.status,401);
}

// Authorized ED-###### accounts can write and cast editorial votes, never community votes.
const editors=[user(300),user(301)];
execute('UPDATE users SET registration_id=? WHERE id=?','Ed-048289',editors[0].id);execute('UPDATE users SET registration_id=? WHERE id=?','ED-123456',editors[1].id);
execute('UPDATE users SET untamed=1 WHERE id=?',editors[0].id);
const editorSubmitted=await request('/api/community/submit',{...submission,submissionId:'EDITOR-SUBMISSION'},editors[0].cookie);assert.equal(editorSubmitted.response.status,200,JSON.stringify(editorSubmitted.body));
const editorProfile=await request('/api/account',null,editors[0].cookie);assert.equal(editorProfile.body.editor,true);assert.equal(editorProfile.body.registered,true);
const editorialLogin=await request('/api/auth/registration',{registrationId:'ed-048289',email:editors[0].email});assert.equal(editorialLogin.response.status,200);
assert.equal((await request('/api/auth/registration',{registrationId:'ED-999999',email:'unauthorized-editor@gmail.com'})).response.status,401);
for(const key of ['editor-six','editor-one','editor-low','editor-late']){piece(key);for(const [index,editor] of editors.entries())execute('INSERT INTO assignments(id,issue_id,piece_id,reviewer_id,weight,created_at) VALUES(?,?,?,?,1,?)',key+'-'+index,'round-1',key,editor.id,now);}
async function editorialVote(key,index,rating){return request('/api/community/review',{assignmentId:key+'-'+index,rating,feedback:'A constructive editorial assessment of this piece.'},editors[index].cookie);}
assert.equal((await editorialVote('editor-six',0,6)).response.status,200);assert.equal((await editorialVote('editor-six',1,6)).response.status,200);
assert.equal((await editorialVote('editor-six',0,7)).response.status,409);
assert.equal(get("SELECT status FROM pieces WHERE id='editor-six'").status,'pending');assert.equal(get("SELECT review_count FROM pieces WHERE id='editor-six'").review_count,0);
assert.equal((await editorialVote('editor-one',0,10)).response.status,200);
assert.equal((await editorialVote('editor-low',0,5)).response.status,200);assert.equal((await editorialVote('editor-low',1,10)).response.status,200);
assert.equal((await editorialVote('editor-late',0,8)).response.status,200);assert.equal((await editorialVote('editor-late',1,8)).response.status,200);
execute("UPDATE reviews SET created_at=? WHERE piece_id='editor-late'",releaseTime+60000);
execute("INSERT INTO editor_decisions(piece_id,actor,decision,note,decided_at) VALUES('editor-six',?,'schedule','',?)",editors[0].id,now);
execute("UPDATE editor_decisions SET decided_at=? WHERE piece_id='editor-late'",releaseTime+60000);execute("UPDATE editor_releases SET release_at=?,scheduled_at=? WHERE piece_id='editor-late'",releaseTime+7*86400000,releaseTime+60000);
await worker.scheduled({scheduledTime:releaseTime},env);
const editorPublished=await request('/api/community/public?id=editor-six');assert.equal(editorPublished.response.status,200);assert.equal(editorPublished.body.editorialScore,6);assert.equal(editorPublished.body.editorialCount,2);assert.equal(editorPublished.body.count,0);assert.equal(editorPublished.body.score,null);assert.equal(get("SELECT weight FROM reviews WHERE piece_id='editor-six' AND user_id=?",editors[0].id).weight,1);
const editorComment=await request('/api/comments',{article:'editor-six',text:'An editorial comment.'},editors[0].cookie);assert.equal(editorComment.body.comment.editor,true);
assert(!JSON.stringify(editorComment.body).includes('048289'),'Badges must not expose editor credentials');
for(const key of ['editor-one','editor-low'])assert.equal(get('SELECT status FROM pieces WHERE id=?',key).status,'accepted',key+' publishes after one editor awards above 6');assert.equal(get("SELECT status FROM pieces WHERE id='editor-late'").status,'pending','After-cutoff approval waits');
await worker.scheduled({scheduledTime:releaseTime+3600000},env);assert.equal(get("SELECT status FROM pieces WHERE id='editor-late'").status,'pending','After-cutoff votes wait for the next Thursday');
await worker.scheduled({scheduledTime:releaseTime+7*86400000},env);assert.equal(get("SELECT status FROM pieces WHERE id='editor-late'").status,'accepted');
const editorArchive=await request('/api/community/rate-archive',{slug:archived.slug,rating:8},editors[0].cookie);assert.equal(editorArchive.response.status,200,JSON.stringify(editorArchive.body));
const separateScores=(await request('/api/community/archive-ratings?slug='+archived.slug)).body;assert.equal(separateScores.count,2);assert.equal(separateScores.score,23/3);assert.equal(separateScores.editorialCount,2);assert.equal(separateScores.editorialScore,(archivedBaseline+8)/2);
// Existing writers can link an editor ID without replacing their private writer identity.
const promoted=user(310);assert.equal((await request('/api/account',{action:'save',annotation:{...annotation,id:'promotion-note'}},promoted.cookie)).response.status,200);
const aliasKey=promoted.email+':ed-000001';editorAliases.set(aliasKey,{registration_id:'ED-000001',real_name:'Promoted Editor',legacy_token:'linked-editor-token'});
const promotedLogin=await request('/api/auth/registration',{registrationId:'ED-000001',email:promoted.email});assert.equal(promotedLogin.response.status,200,JSON.stringify(promotedLogin.body));
assert.equal(get('SELECT registration_id FROM users WHERE id=?',promoted.id).registration_id,'BCWO-310');
const promotedProfile=(await request('/api/account',null,promoted.cookie)).body;assert.equal(promotedProfile.editor,true);assert.equal(promotedProfile.annotations.length,1);
assert.equal((await request('/api/community/rate',{pieceId:'editor-six',rating:7},promoted.cookie)).response.status,200);
assert.equal(get("SELECT editor FROM ballot_roles WHERE kind='piece' AND article_id='editor-six' AND user_id=?",promoted.id).editor,1);
editorAliases.delete(aliasKey);assert.equal((await request('/api/community/desk',null,promoted.cookie)).response.status,200);
assert.equal((await request('/api/account',null,promoted.cookie)).body.editor,false);assert.equal(get("SELECT editor FROM ballot_roles WHERE kind='piece' AND article_id='editor-six' AND user_id=?",promoted.id).editor,1,'Revoking editor access does not relabel a past ballot');
// All qualifying work is released together, without the old five-piece batch cap.
for(let index=0;index<8;index++){const key='weekly-bulk-'+index;piece(key);execute("INSERT INTO editor_decisions(piece_id,actor,decision,note,decided_at) VALUES(?,?,'schedule','',?)",key,editors[0].id,now);for(const reviewer of reviewers.slice(8,13))execute('INSERT INTO reviews(piece_id,user_id,weight,rating,feedback,created_at,updated_at) VALUES(?,?,1,1,?,?,?)',key,reviewer.id,'Local weekly vote',now,now);}
await worker.scheduled({scheduledTime:releaseTime},env);assert.equal(get("SELECT COUNT(*) AS count FROM pieces WHERE id LIKE 'weekly-bulk-%' AND status='accepted'").count,8);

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
// Real Apps Script matches both seasons even with blank legacy season/type columns.
for(const [registrationId,season] of [['BCWO-01-AbCd1',''],['BCWO-S2-202610010001','2'],['ED-048289','']]){
 const row=[...backend.writers.rows[1]];row[0]=registrationId;row[1]=season;row[2]='';row[4]='season-only-'+season+'@example.invalid';backend.writers.rows.push(row);
 const data={action:'accountGoogleBridge',bridgeVersion:2,email:row[4],registrationId:registrationId.toLowerCase(),timestamp:Date.now(),nonce:crypto.randomUUID()};
 data.signature=crypto.createHmac('sha256',env.TAMED_BRIDGE_SECRET).update(JSON.stringify([data.email,data.timestamp,data.nonce,data.registrationId])).digest('hex');
 const result=backend.post(data);assert.equal(result.registered,true);assert.equal(result.registrationId,registrationId);
 const prof=backend.post({action:'accountProfile',token:result.token});assert.equal(prof.success,true);
}
const anotherRegistration = [...backend.writers.rows[1]]; anotherRegistration[0] = 'BCWO-SECOND'; backend.writers.rows.push(anotherRegistration);
function bridgeAssertion(registrationId = '') {
 const data = { action: 'accountGoogleBridge', bridgeVersion: 2, email: assertion.email, timestamp: Date.now(), nonce: crypto.randomUUID(), registrationId };
 data.signature = crypto.createHmac('sha256', env.TAMED_BRIDGE_SECRET).update(JSON.stringify([data.email, data.timestamp, data.nonce, registrationId.toLowerCase()])).digest('hex'); return data;
}
assert.equal(backend.post(bridgeAssertion()).requiresRegistrationId, true, 'Shared registration emails should open a reader account and request an exact ID');
assert.equal(backend.post(bridgeAssertion('bcwo-second')).registrationId, 'BCWO-SECOND');
const boundId = bridgeAssertion('bcwo-second'); assert.equal(backend.post({ ...boundId, registrationId: backend.credentials.bcwoId }).success, false, 'Version-two signatures bind the registration ID');
assert(bridgeCalls > 0);
piece('old-five-votes',reviewers[7].id);execute("INSERT INTO editor_decisions(piece_id,actor,decision,note,decided_at) VALUES('old-five-votes',?,'schedule','',?)",editors[0].id,now);
for(const reviewer of reviewers.slice(8,13))execute('INSERT INTO reviews(piece_id,user_id,weight,rating,feedback,created_at,updated_at) VALUES(?,?,1,1,?,?,?)','old-five-votes',reviewer.id,'Local old ballot',now,now);
execute("UPDATE pieces SET moderation='held' WHERE id='first-piece'");
await worker.scheduled({scheduledTime:releaseTime}, env);
assert.equal((await request('/api/community/public?id=old-five-votes')).response.status,200,'Maintenance publishes older pieces already at five distinct votes');
assert.equal((await request('/api/community/public?id=first-piece')).response.status, 404);
assert.equal(get('SELECT average FROM writer_rankings WHERE user_id=?',author.id).average,get("SELECT SUM(r.rating*r.weight)*1.0/SUM(r.weight) AS mean FROM reviews r JOIN pieces p ON p.id=r.piece_id WHERE p.owner_id=? AND p.status='accepted' AND p.moderation='approved'",author.id).mean,'Held writing must not affect public writer averages');
execute("UPDATE pieces SET moderation='approved' WHERE id='first-piece'");
await worker.scheduled({}, env);
assert.equal((await request('/api/community/public?id=first-piece')).response.status, 200);
assert.equal(get("SELECT COUNT(*) AS count FROM activity WHERE id='published:first-piece'").count, 1, 'Maintenance retries must not duplicate publication');

// Public feeds never expose unpublished work or another reader's interests.
assert.equal((await request('/api/community/feed')).body.signedIn,false);
assert.equal((await request('/api/community/feed',{interests:['fiction']})).response.status,401);
const feedSaved=await request('/api/community/feed',{interests:['fiction']},reader.cookie);
assert.equal(feedSaved.response.status,200,JSON.stringify(feedSaved.body));assert.equal(feedSaved.body.signedIn,true);assert.deepEqual(feedSaved.body.interests,['fiction']);assert.equal(feedSaved.body.pieces.length,12);
assert.equal(feedSaved.response.headers.get('cache-control'),'private, no-store');
assert.deepEqual((await request('/api/community/feed',null,author.cookie)).body.interests,[]);
assert.equal((await request('/api/community/feed',{interests:['secret-genre']},reader.cookie)).response.status,400);
assert.equal((await request('/api/community/reading',{article:'candidate-0'},reader.cookie)).response.status,404);
assert.equal((await request('/api/community/reading',{article:archived.slug},reader.cookie)).response.status,200);
assert.equal((await request('/api/community/reading',{article:archived.slug},reader.cookie)).response.status,200);
assert.equal(get('SELECT COUNT(*) AS n FROM reading_history WHERE user_id=? AND article_id=?',reader.id,archivedId).n,1);
for(const card of feedSaved.body.pieces){assert(!('public_text' in card));assert(!('feedback' in card));assert(!('email' in card));}
assert.equal((await request('/api/community/archive-ratings?slug='+archived.slug)).body.blueCount,1,'A historical baseline does not invent a named editor');
assert.equal((await request('/api/community/archive-ratings?slug='+archived.slug)).body.untamedCount,1,'A double-weight ballot is still one badge');
const priorPrivate=await request('/api/comments?article=first-piece');assert.equal(priorPrivate.body.feedback.length,1,'Only the previously approved public review may remain visible');assert.equal(priorPrivate.body.feedback[0].firstName,'Pen Name 1');
piece('public-feedback-piece');execute("UPDATE pieces SET status='accepted',cover_url=? WHERE id='public-feedback-piece'",'data:image/png;base64,iVBORw0KGgo=');
for(const [i,voter] of [editors[0],reviewers[4],reviewers[5]].entries()){
 execute('UPDATE users SET untamed=? WHERE id=?',i===1?1:0,voter.id);
 const vote=await request('/api/community/rate',{pieceId:'public-feedback-piece',rating:8,feedback:'A constructive shared assessment of this writing.',publicConsent:true,shareFeedback:true},voter.cookie);assert.equal(vote.response.status,200,JSON.stringify(vote.body));
}
const shared=(await request('/api/comments?article=public-feedback-piece')).body.feedback;assert.equal(shared.length,3);assert.equal(shared[0].editor,1);assert.equal(shared[1].untamed,1);assert.equal(shared[2].untamed,0);assert(!JSON.stringify(shared).includes('@gmail.com'));
const privateArchiveUser=user(601),publicArchiveUser=user(602);
for(const [voter,share] of [[privateArchiveUser,false],[publicArchiveUser,true]])assert.equal((await request('/api/community/rate-archive',{slug:archived.slug,rating:8,feedback:'A thoughtful new response about this published piece.',shareFeedback:share},voter.cookie)).response.status,200);
assert.equal(get('SELECT approved FROM rating_feedback WHERE article_id=? AND user_id=?',archivedId,privateArchiveUser.id).approved,0);
assert.equal(get('SELECT approved FROM rating_feedback WHERE article_id=? AND user_id=?',archivedId,publicArchiveUser.id).approved,1);
const cover=await worker.fetch(new Request('https://tamed.test/api/community/cover?id=public-feedback-piece'),env);assert.equal(cover.status,200);assert.equal(cover.headers.get('content-type'),'image/png');assert.equal((await request('/api/community/cover?id=candidate-0')).response.status,404);
// Guest suggestions are public, escaped by React, rate limited, and cannot forge roles.
assert.equal((await request('/api/community/site-feedback',{name:'Reader',target:'TAMED',message:'Please make finding new poetry even easier.'},'', 'https://attacker.test')).response.status,403);
const suggestion=await request('/api/community/site-feedback',{name:'Guest Reader',target:'Both',message:'Please make finding new poetry even easier. <script>example</script>',editor:true});assert.equal(suggestion.response.status,401,'Guests cannot post feedback');
assert.equal((await request('/api/community/site-feedback',{name:'Spoofed Name',target:'BCWO',message:'Please publish more information about upcoming writing opportunities.'},author.cookie)).body.items.find(item=>item.target==='BCWO').name,get('SELECT pen_name FROM users WHERE id=?',author.id).pen_name);
for(let i=0;i<4;i++)assert.equal((await request('/api/community/site-feedback',{name:'Reader',target:'TAMED',message:'Another useful suggestion about the journal.'},author.cookie)).response.status,200);
assert.equal((await request('/api/community/site-feedback',{name:'Reader',target:'TAMED',message:'Another useful suggestion about the journal.'},author.cookie)).response.status,429);
assert.equal((await request('/api/community/site-feedback?offset=-1')).response.status,400);

// Editors see every source, but ordinary writers and readers cannot inspect the inbox.
assert.equal((await request('/api/community/editor')).response.status,401);
assert.equal((await request('/api/community/editor',null,author.cookie)).response.status,403);
assert.equal((await request('/api/community/editor-copy?id=first-piece',null,reader.cookie)).response.status,403);
editorBackend=createBackend({accounts:true});editorBackend.context.PropertiesService.getScriptProperties().setProperty('TAMED_BRIDGE_SECRET',env.TAMED_BRIDGE_SECRET);editorBackend.writers.rows[1][0]='ED-048289';
const editorAssertion={action:'accountGoogleBridge',bridgeVersion:2,email:editorBackend.credentials.verificationEmail,registrationId:'ed-048289',timestamp:Date.now(),nonce:crypto.randomUUID()};editorAssertion.signature=crypto.createHmac('sha256',env.TAMED_BRIDGE_SECRET).update(JSON.stringify([editorAssertion.email,editorAssertion.timestamp,editorAssertion.nonce,editorAssertion.registrationId])).digest('hex');editorBackendToken=editorBackend.post(editorAssertion).token;assert(editorBackendToken);
const originalFile=editorBackend.root.createFile('editor-source.txt','A complete original manuscript for an editor to assess and prepare.');
for(const sourceId of ['source-schedule','source-reject','source-now'])editorBackend.submissions.rows.push([sourceId,new Date().toISOString(),'Local Source Author','Private Pen','local-source@example.invalid','','','anonymous','fiction','Source title '+sourceId,'English',originalFile.getUrl(),'','Received']);
const inbox=await request('/api/community/editor',null,editors[0].cookie);assert.equal(inbox.response.status,200,JSON.stringify(inbox.body));assert.equal(inbox.body.total,3);assert.equal(inbox.body.submissions.length,3);
assert.equal((await request('/api/community/editor',{action:'file',id:'source-schedule'},author.cookie)).response.status,403);
const original=await request('/api/community/editor',{action:'file',id:'source-schedule'},editors[0].cookie);assert.equal(original.response.status,200);assert.equal(Buffer.from(original.body.data,'base64').toString(),'A complete original manuscript for an editor to assess and prepare.');
const prepared={text:'A checked publication text prepared from the source manuscript.',cover:'data:image/png;base64,iVBORw0KGgo='};
const scheduled=await request('/api/community/editor',{action:'schedule',id:'source-schedule',...prepared,note:'Approved after editorial reading.'},editors[0].cookie);assert.equal(scheduled.response.status,200,JSON.stringify(scheduled.body));const scheduledId=scheduled.body.id;assert.equal(get('SELECT review_count FROM pieces WHERE id=?',scheduledId).review_count,0);assert.equal((await request('/api/community/public?id='+scheduledId)).response.status,404);
await worker.scheduled({scheduledTime:releaseTime+7*86400000},env);const approvedPublic=await request('/api/community/public?id='+scheduledId);assert.equal(approvedPublic.response.status,200);assert.equal(approvedPublic.body.byline,'Anonymous');assert(!JSON.stringify(approvedPublic.body).includes('local-source@example.invalid'));
const rejected=await request('/api/community/editor',{action:'reject',id:'source-reject',note:'Please develop the ending.'},editors[0].cookie);assert.equal(rejected.response.status,200);assert.equal((await request('/api/community/public?id='+rejected.body.id)).response.status,404);assert.equal(get('SELECT status FROM pieces WHERE id=?',rejected.body.id).status,'rejected');
const immediate=await request('/api/community/editor',{action:'publish',id:'source-now',...prepared},editors[0].cookie);assert.equal(immediate.response.status,200,JSON.stringify(immediate.body));assert.equal((await request('/api/community/public?id='+immediate.body.id)).response.status,404,'Publish means Thursday scheduling, never immediate publication');assert.equal(immediate.body.issue.issueNumber,scheduled.body.issue.issueNumber);assert.equal((await request('/api/community/editor',{action:'schedule',id:'source-now',...prepared},editors[0].cookie)).response.status,409);await worker.scheduled({scheduledTime:immediate.body.issue.releaseAt},env);assert.equal((await request('/api/community/public?id='+immediate.body.id)).response.status,200);assert.equal(get('SELECT COUNT(*) AS n FROM audit WHERE actor=? AND action=?',editors[0].id,'editor:schedule').n,2);
ownedWorks.set('legacy-token-0',[{id:'source-schedule',title:'Claimed source'}]);const claimed=await request('/api/account',null,author.cookie);assert.equal(claimed.response.status,200);assert.equal(get('SELECT owner_id FROM pieces WHERE id=?',scheduledId).owner_id,author.id,'Private backend ownership proof claims an editor-prepared source');ownedWorks.delete('legacy-token-0');

// Pending-only inbox, optional assessments, numbered issues and private writer notices.
editorBackend.writers.rows.push(['BCWO-01-SOURCE','1','','Local Source Author','local-source@example.invalid','Active']);
for(const sourceId of ['source-hold','source-feedback-only','source-rating-only','source-skip','source-detail'])editorBackend.submissions.rows.push([sourceId,new Date().toISOString(),'Local Source Author','Private Pen','local-source@example.invalid','','','anonymous','fiction','Source title '+sourceId,'English',originalFile.getUrl(),'','Received']);
const pendingOnly=await request('/api/community/editor',null,editors[0].cookie);assert(!pendingOnly.body.submissions.some(item=>['source-schedule','source-reject','source-now'].includes(item.id)),'Decided submissions leave the inbox');assert(pendingOnly.body.submissions.every(item=>item.registrationIds.includes('BCWO-01-SOURCE')));
assert.equal((await request('/api/community/editor-copy?id=source-hold',null,author.cookie)).response.status,403);
const hold=await request('/api/community/editor',{action:'hold',id:'source-hold',rating:6,feedback:'A considered editorial response for the writer.',shareFeedback:true},editors[0].cookie);assert.equal(hold.response.status,200,JSON.stringify(hold.body));assert.equal((await request('/api/community/public?id='+hold.body.id)).response.status,404);assert.equal((await request('/api/community/editor',null,editors[0].cookie)).body.submissions.some(item=>item.id==='source-hold'),false);assert.equal((await request('/api/community/editor?held=1',null,editors[0].cookie)).body.submissions.some(item=>item.id==='source-hold'),true);
const heldDetail=(await request('/api/community/editor-copy?id=source-hold',null,editors[0].cookie)).body;assert.equal(heldDetail.summary.blueCount,1);assert.equal(heldDetail.summary.count,0);assert.equal(heldDetail.myRating,6);assert.equal(heldDetail.myFeedback,'A considered editorial response for the writer.');assert.equal(heldDetail.feedback[0].editor,1);
const feedbackOnly=await request('/api/community/editor',{action:'hold',id:'source-feedback-only',feedback:'This feedback is useful even without a numerical rating.'},editors[0].cookie);assert.equal(feedbackOnly.response.status,200);assert.equal(get('SELECT COUNT(*) AS n FROM reviews WHERE piece_id=?',feedbackOnly.body.id).n,0);
const ratingOnly=await request('/api/community/editor',{action:'hold',id:'source-rating-only',rating:8,...prepared},editors[0].cookie);assert.equal(ratingOnly.response.status,200);assert.equal(ratingOnly.body.decision,'schedule','An editor score above 6 schedules even if an old client requests a hold');assert.equal(get('SELECT COUNT(*) AS n FROM editor_feedback WHERE piece_id=?',ratingOnly.body.id).n,0);
const skip=await request('/api/community/editor',{action:'publish',id:'source-skip',...prepared},editors[0].cookie);assert.equal(skip.response.status,200);assert.equal(get('SELECT COUNT(*) AS n FROM reviews WHERE piece_id=?',skip.body.id).n,0);assert.equal(get('SELECT COUNT(*) AS n FROM editor_feedback WHERE piece_id=?',skip.body.id).n,0);assert.equal((await request('/api/community/public?id='+skip.body.id)).response.status,404);
assert(Number.isInteger(skip.body.issue.issueNumber)&&skip.body.issue.issueNumber>9);assert.equal(new Date(skip.body.issue.releaseAt).getUTCDay(),4);assert.equal(new Date(skip.body.issue.releaseAt).getUTCHours(),6);
execute("UPDATE editor_holds SET revisit_at=? WHERE piece_id=?",Date.now()-1,hold.body.id);assert((await request('/api/community/editor',null,editors[0].cookie)).body.submissions.some(item=>item.id==='source-hold'),'Deferred writing returns to ready inbox when its next issue starts');
const holdPublished=await request('/api/community/editor',{action:'publish',id:'source-hold',...prepared},editors[0].cookie);assert.equal(holdPublished.response.status,200);assert.equal(get('SELECT COUNT(*) AS n FROM reviews WHERE piece_id=?',hold.body.id).n,1,'Omitting a rating preserves an earlier immutable vote');
execute('INSERT INTO editor_leases(source_id,token,expires) VALUES(?,?,?)','source-detail','another-editors-save',Date.now()+60000);assert.equal((await request('/api/community/editor',{action:'hold',id:'source-detail'},editors[0].cookie)).response.status,409);execute('DELETE FROM editor_leases WHERE source_id=?','source-detail');
const detailDecision=await request('/api/community/editor',{action:'hold',id:'source-detail'},editors[0].cookie);assert.equal(detailDecision.response.status,200);for(const [voter,rating,weight] of [[reviewers[3],8,2],[reviewers[4],6,1]])execute("INSERT INTO reviews(piece_id,user_id,weight,rating,feedback,created_at,updated_at) VALUES(?,?,?,?,?,?,?)",detailDecision.body.id,voter.id,weight,rating,'A private peer response visible to authorised editors.',now,now);
const overview=(await request('/api/community/editor-copy?id=source-detail',null,editors[0].cookie)).body;assert.equal(overview.summary.count,2);assert.equal(overview.summary.untamedCount,1);assert.equal(overview.summary.score,22/3);assert(overview.ratings.every(item=>item.registrationId));assert(overview.ratings[0].feedback.includes('private peer response'));
ownedWorks.set('legacy-token-0',[{id:'source-skip',title:'Scheduled source'},{id:'source-hold',title:'Editor feedback source'},{id:'source-feedback-only',title:'Unscored source'},{id:archivedId,title:archived.title}]);const notifiedProfile=(await request('/api/account',null,author.cookie)).body;assert(notifiedProfile.activity.some(item=>item.type==='schedule'&&item.text.includes('issue '+skip.body.issue.issueNumber)&&item.text.includes('Source title source-skip')));assert(notifiedProfile.activity.some(item=>item.type==='feedback'&&item.text.includes('without a numerical rating')));
assert.equal((await request('/api/community/notifications')).response.status,401);assert(!(await request('/api/community/notifications',null,reviewers[4].cookie)).body.activity.some(item=>item.text.includes('without a numerical rating')));
await worker.scheduled({scheduledTime:skip.body.issue.releaseAt},env);assert.equal((await request('/api/community/public?id='+skip.body.id)).response.status,200);assert.equal((await request('/api/community/public?id='+feedbackOnly.body.id)).response.status,404,'Held work never publishes just because Thursday arrives');assert.equal((await request('/api/comments?article='+hold.body.id)).body.feedback.length,1,'Consented editor feedback appears after release');
piece('feedback-notice-piece');execute('INSERT INTO assignments(id,issue_id,piece_id,reviewer_id,weight,created_at) VALUES(?,?,?,?,1,?)','notice-assignment','round-1','feedback-notice-piece',reviewers[6].id,now);
assert.equal((await request('/api/community/review',{assignmentId:'notice-assignment',rating:7,feedback:'Private peer feedback should notify the author without revealing my ID.'},reviewers[6].cookie)).response.status,200);await request('/api/account',null,author.cookie);const notices=(await request('/api/community/notifications',null,author.cookie)).body.activity;assert(notices.some(item=>item.text.includes('Private peer feedback should notify')));assert(!JSON.stringify(notices).includes(reviewers[6].email));
const newFeedbackUser=user(951);assert.equal((await request('/api/community/rate-archive',{slug:archived.slug,rating:8,feedback:'A new archive response for the owner notifications.'},newFeedbackUser.cookie)).response.status,200);assert((await request('/api/community/notifications',null,author.cookie)).body.activity.some(item=>item.text.includes('new archive response')));
ownedWorks.delete('legacy-token-0');
console.log('PASS: pending-only inbox; writer IDs and private reviews; optional rating/feedback/neither; held work returns without automatic release; Thursday-only issue numbers; editor save leases; scheduled and peer/editor/archive feedback notifications; cross-account isolation.');

// Actual signed Apps Script integration: mirror ballots, totals and discussions.
syncBackend=createBackend({accounts:true});syncBackend.context.PropertiesService.getScriptProperties().setProperty('TAMED_BRIDGE_SECRET',env.TAMED_BRIDGE_SECRET);
assert.equal(syncBackend.post({action:'accountCommunitySync',events:[],timestamp:Date.now(),nonce:crypto.randomUUID(),signature:'0'.repeat(64)}).success,false);
for(let i=0;i<30;i++)assert.equal((await request('/api/community/editor',{action:'sync'},editors[0].cookie)).body.synced,true);
const ledger=syncBackend.sheets.get('TAMED Rating Ledger');assert(ledger.rows.length>1);assert(syncBackend.sheets.get('TAMED Rating Totals').rows.length>1);assert(ledger.rows.some(row=>row[7]==='Editor'));assert(ledger.rows.some(row=>row[7]==='Untamed'));const ledgerCount=ledger.rows.length;
const mirrored=syncBackend.sheets.get('TAMED Discussions'),discussionIndex=mirrored.rows.findIndex(row=>String(row[0]).startsWith('comment:')&&row[2]==='editor-six');assert(discussionIndex>0);const removedId=mirrored.rows[discussionIndex][0];mirrored.deleteRow(discussionIndex+1);
const suggestionIndex=mirrored.rows.findIndex(row=>String(row[0]).startsWith('suggestion:'));assert(suggestionIndex>0);const removedSuggestion=mirrored.rows[suggestionIndex][0];mirrored.deleteRow(suggestionIndex+1);
const feedbackIndex=mirrored.rows.findIndex(row=>String(row[0]).startsWith('feedback:piece:public-feedback-piece:'));assert(feedbackIndex>0);const removedFeedback=mirrored.rows[feedbackIndex][0];mirrored.deleteRow(feedbackIndex+1);
assert.equal((await request('/api/community/editor',{action:'sync'},editors[0].cookie)).body.synced,true);
assert.equal(get('SELECT COUNT(*) AS n FROM comments WHERE id=?',removedId.slice(8)).n,0);assert.equal(get('SELECT COUNT(*) AS n FROM site_feedback WHERE id=?',removedSuggestion.slice(11)).n,0);assert.equal(get('SELECT state FROM sheet_records WHERE id=?',removedFeedback).state,'deleted');assert.equal((await request('/api/comments?article=public-feedback-piece')).body.feedback.length,2);
assert.equal((await request('/api/community/editor',{action:'sync'},editors[0].cookie)).body.synced,true);assert(!mirrored.rows.some(row=>row[0]===removedId||row[0]===removedFeedback));assert.equal(ledger.rows.length,ledgerCount,'Retries never duplicate ratings');
const editorFeedbackKey='feedback:editor:'+hold.body.id+':'+editors[0].id;const editorFeedbackIndex=mirrored.rows.findIndex(row=>row[0]===editorFeedbackKey);assert(editorFeedbackIndex>0);mirrored.deleteRow(editorFeedbackIndex+1);assert.equal((await request('/api/community/editor',{action:'sync'},editors[0].cookie)).body.synced,true);assert.equal(get('SELECT COUNT(*) AS n FROM editor_feedback WHERE piece_id=?',hold.body.id).n,0);assert.equal(get('SELECT COUNT(*) AS n FROM reviews WHERE piece_id=?',hold.body.id).n,1,'Removing an editor feedback row preserves the rating');assert(!(await request('/api/community/notifications',null,author.cookie)).body.activity.some(item=>item.id===editorFeedbackKey));assert.equal((await request('/api/comments?article='+hold.body.id)).body.feedback.length,0);

// Writer artwork is private and current; certificates have a persistent verification record.
assert.equal((await request('/api/community/download?kind=poster&id='+scheduledId)).response.status,401);
assert.equal((await request('/api/community/download?kind=poster&id='+scheduledId,null,reviewers[4].cookie)).response.status,403);
const posterResponse=await worker.fetch(new Request('https://tamed.test/api/community/download?kind=poster&id='+scheduledId,{headers:{cookie:author.cookie}}),env);assert.equal(posterResponse.status,200);const poster=await posterResponse.text();assert(poster.includes('<svg'));assert(poster.includes('Source title source-schedule'));assert(poster.includes('Anonymous'));assert(!poster.includes(author.email));
assert.equal((await request('/api/community/download?kind=certificate',null,reader.cookie)).response.status,403);
const certificateUser=user(900);execute("UPDATE writer_rankings SET user_id=? WHERE writer_key='ranking-fixture-0'",certificateUser.id);for(let i=0;i<150;i++)execute('INSERT INTO archive_ratings(article_id,user_id,writer_key,slug,title,rating,weight,created_at) VALUES(?,?,?,?,?,10,1,?)','certificate-vote-'+i,reviewers[3].id,'ranking-fixture-0','certificate-vote-'+i,'Local certificate fixture',now);
env.ASSETS={fetch:async()=>new Response(fs.readFileSync('public/images/brand/founder-signature-fine.png'),{headers:{'content-type':'image/png'}})};
const certificateResponse=await worker.fetch(new Request('https://tamed.test/api/community/download?kind=certificate',{headers:{cookie:certificateUser.cookie}}),env);assert.equal(certificateResponse.status,200,await certificateResponse.clone().text());const certificate=await certificateResponse.text();assert(certificate.includes('MD. MAHEDI HASAN ONU'));assert(certificate.includes('Real Name 900'));assert(certificate.includes('data:image/png;base64,'),'Certificate embeds the supplied founder signature');assert(!certificate.includes('@gmail.com'));
const certificateId=get('SELECT id FROM certificate_issues WHERE user_id=?',certificateUser.id).id;const verified=(await request('/api/community/certificate?id='+certificateId)).body;assert.equal(verified.certificate.name,'Real Name 900');assert(!JSON.stringify(verified).includes(certificateUser.email));
// Several exact same-email identities retain one account, its drafts and one ballot per piece.
const multi=user(970);editorAliases.set(multi.email+':bcwo-970',{registration_id:'BCWO-970',real_name:'Real Name 970',legacy_token:'legacy-token-970'});const teamKey=multi.email+':team-shared-970',editorKey=multi.email+':ed-654321';editorAliases.set(teamKey,{registration_id:'TEAM-SHARED-970',real_name:'Shared team',legacy_token:'shared-team-token'});editorAliases.set(editorKey,{registration_id:'ED-654321',real_name:'Shared Editor',legacy_token:'shared-editor-token'});
const personalDraft=crypto.randomUUID();assert.equal((await request('/api/community/drafts',{...draftBody,id:personalDraft,revision:0,saveId:crypto.randomUUID(),title:'My account follows me'},multi.cookie)).response.status,200);
assert.equal((await request('/api/community/identities')).response.status,401);
assert.equal((await request('/api/community/identities',{action:'switch',registrationId:'TEAM-SHARED-970'},multi.cookie)).response.status,200);
assert.equal(get('SELECT registration_id FROM users WHERE id=?',multi.id).registration_id,'TEAM-SHARED-970');
assert.equal((await request('/api/community/drafts?id='+personalDraft,null,multi.cookie)).body.draft.title,'My account follows me');
assert.equal((await request('/api/community/rate',{pieceId:'public-feedback-piece',rating:7},multi.cookie)).response.status,200);
assert.equal((await request('/api/community/identities',{action:'switch',registrationId:'ED-654321'},multi.cookie)).response.status,200);
assert.equal((await request('/api/community/rate',{pieceId:'public-feedback-piece',rating:10},multi.cookie)).response.status,409,'Changing IDs cannot create another ballot for the same account');
const identities=(await request('/api/community/identities',null,multi.cookie)).body;assert.equal(identities.identities.length,3);assert(!JSON.stringify(identities).includes('legacy_token'));assert(!JSON.stringify(identities).includes('shared-editor-token'));
assert.equal((await request('/api/community/identities',{action:'switch',registrationId:'BCWO-1'},multi.cookie)).response.status,401,'An ID registered under another email cannot be linked');
const editorCertificateResponse=await worker.fetch(new Request('https://tamed.test/api/community/download?kind=editor-certificate',{headers:{cookie:multi.cookie}}),env);assert.equal(editorCertificateResponse.status,200,await editorCertificateResponse.clone().text());const editorCertificate=await editorCertificateResponse.text();assert(editorCertificate.includes('Certificate of Editorial Appointment'));assert(editorCertificate.includes('Shared Editor'));assert(editorCertificate.includes('#245e9b'));assert(editorCertificate.includes('founder')||editorCertificate.includes('Founder'));assert(!editorCertificate.includes('top 10%'));assert(!editorCertificate.includes(multi.email));
const editorCertificateId=get('SELECT id FROM editor_certificate_issues WHERE user_id=?',multi.id).id;const editorRecord=(await request('/api/community/certificate?id='+editorCertificateId)).body;assert.equal(editorRecord.certificate.kind,'editor');assert.equal(editorRecord.certificate.name,'Shared Editor');assert(!JSON.stringify(editorRecord).includes('ED-654321'));
assert.equal((await request('/api/community/download?kind=editor-certificate',null,reader.cookie)).response.status,403);
assert.equal((await request('/api/community/identities',{action:'switch',registrationId:'BCWO-970'},multi.cookie)).response.status,200);assert.equal(get('SELECT id FROM users WHERE email=?',multi.email).id,multi.id);
assert.equal((await request('/api/community/drafts?id='+personalDraft,null,multi.cookie)).response.status,200);
console.log('PASS: participant/team/editor ID switching requires the same verified email; one account keeps drafts and immutable votes; private founder-signed blue editor certificates have public verification without exposing registration IDs.');
console.log('PASS: editor-only complete inbox and originals; zero-vote Thursday scheduling with no immediate publication; rejection and audit; verified ownership claims; signed spreadsheet ledger and totals; sheet deletion tombstones; retry-safe sync; private posters and eligible verifiable certificates.');

console.log('PASS: private personalised feeds; interests and reading isolation; actual badge counts; explicit public feedback consent and role ordering; public covers; ID-only suggestions, CSRF and spam limits.');

// Long feedback and authenticated reply threads exercise the deployed Worker,
// real SQLite, notification routing, privacy and the existing Sheets removal flow.
const replyAuthor=user(8100),replyReviewer=user(8101),replyReader=user(8102,false),replyStranger=user(8103);
piece('reply-private',replyAuthor.id);
execute('INSERT INTO source_owners(source_id,user_id) VALUES(?,?)','SUB-reply-private',replyAuthor.id);
execute('INSERT INTO assignments(id,issue_id,piece_id,reviewer_id,weight,created_at) VALUES(?,?,?,?,1,?)','reply-assignment','round-1','reply-private',replyReviewer.id,now);
const longFeedback='বাংলা critique with paragraphs.\n'.repeat(1200).slice(0,40000);
assert(longFeedback.length>2000);
assert.equal((await request('/api/community/review',{assignmentId:'reply-assignment',rating:7,feedback:'x'.repeat(40001)},replyReviewer.cookie)).response.status,400);
assert.equal((await request('/api/community/review',{assignmentId:'reply-assignment',rating:7,feedback:longFeedback},replyReviewer.cookie)).response.status,200);
assert.equal(get('SELECT feedback FROM reviews WHERE piece_id=?','reply-private').feedback,longFeedback.trim());
const privateNotice=(await request('/api/community/notifications',null,replyAuthor.cookie)).body.activity.find(item=>item.type==='feedback');
assert(privateNotice.threadId);
const privateThread=privateNotice.threadId;
assert.equal((await request('/api/community/replies?id='+privateThread)).response.status,401);
assert.equal((await request('/api/community/replies?id='+privateThread,null,replyStranger.cookie)).response.status,403);
assert.equal((await request('/api/community/replies',{threadId:privateThread,text:'Forged reply'},replyReader.cookie)).response.status,403);
const authorReply=await request('/api/community/replies',{threadId:privateThread,text:'Thank you. Could you explain your suggestion?'},replyAuthor.cookie);
assert.equal(authorReply.response.status,201,JSON.stringify(authorReply.body));assert.equal(authorReply.body.private,true);
assert.equal((await request('/api/community/replies',{threadId:privateThread,text:'Too soon'},replyAuthor.cookie)).response.status,429);
const reviewerNotice=(await request('/api/community/notifications',null,replyReviewer.cookie)).body.activity.find(item=>item.type==='reply');
assert.equal(reviewerNotice.threadId,privateThread);
const reviewerReply=await request('/api/community/replies',{threadId:privateThread,parentId:authorReply.body.replies[0].id,text:'Here is the explanation.\n'+longFeedback},replyReviewer.cookie);
assert.equal(reviewerReply.response.status,201,JSON.stringify(reviewerReply.body));assert.equal(reviewerReply.body.replies[1].firstName,'Reviewer');
for(const secret of [replyAuthor.email,replyReviewer.email,'Pen Name 8100','Pen Name 8101','user-8101','BCWO-8101'])assert(!JSON.stringify(reviewerReply.body).includes(secret),'Private reply identity leaked: '+secret);
assert.equal((await request('/api/community/notifications',null,replyAuthor.cookie)).body.activity.filter(item=>item.type==='reply').length,1);
assert.equal((await request('/api/community/notifications',null,replyStranger.cookie)).body.activity.length,0);
execute("UPDATE pieces SET status='accepted' WHERE id='reply-private'");
assert.equal((await request('/api/community/replies?id='+privateThread)).response.status,401,'Publication does not expose unshared feedback or replies');
assert(!(await request('/api/comments?article=reply-private')).body.feedback.length);
// Even consented feedback can have a private conversation before publication.
// Publishing that feedback must not publish replies written in private.
execute('UPDATE reviews SET public_consent=1,public_approved=1 WHERE piece_id=?','reply-private');
assert.equal((await request('/api/community/replies?id='+privateThread)).body.replies.length,0);
const publishedPrivate=(await request('/api/community/replies?id='+privateThread,null,replyAuthor.cookie)).body;
assert.equal(publishedPrivate.replies.length,2);assert(publishedPrivate.replies.every(item=>item.private===1));assert.equal(publishedPrivate.replies[1].firstName,'Reviewer');
assert.equal((await request('/api/community/replies',{threadId:privateThread,parentId:authorReply.body.replies[0].id,text:'Guess a hidden reply'},replyStranger.cookie)).response.status,404);
execute('UPDATE reviews SET public_consent=0,public_approved=0 WHERE piece_id=?','reply-private');
const publicComment=await request('/api/comments',{article:'reply-private',text:'A comment long enough for a full critique.\n'+longFeedback},replyReader.cookie);
assert.equal(publicComment.response.status,201,JSON.stringify(publicComment.body));const publicThread=publicComment.body.comment.threadId;
assert(publicThread);assert.equal((await request('/api/community/replies?id='+publicThread)).body.private,false);
assert.equal((await request('/api/community/replies',{threadId:publicThread,text:'Guest reply'})).response.status,401);
assert.equal((await request('/api/community/replies',{threadId:publicThread,text:'Cross site'},replyStranger.cookie,'https://evil.test')).response.status,403);
assert.equal((await request('/api/community/replies',{threadId:publicThread,parentId:authorReply.body.replies[0].id,text:'Wrong thread'},replyStranger.cookie)).response.status,404);
assert.equal((await request('/api/community/replies',{threadId:publicThread,text:'x'.repeat(40001)},replyStranger.cookie)).response.status,400);
const readerReply=await request('/api/community/replies',{threadId:publicThread,text:'A reader can join this conversation.'},replyStranger.cookie);
assert.equal(readerReply.response.status,201,JSON.stringify(readerReply.body));assert.equal(readerReply.body.replies[0].firstName,'Pen Name 8103');
assert.equal((await request('/api/community/notifications',null,replyReader.cookie)).body.activity.filter(item=>item.type==='reply').length,1,'Commenters without BCWO registration receive reply notifications');
assert.equal((await request('/api/community/replies?id='+publicThread)).body.replies.length,1);
const publicFeedbackThread=(await request('/api/comments?article=public-feedback-piece')).body.feedback[0].threadId;assert(publicFeedbackThread);
assert.equal((await request('/api/community/replies?id='+publicFeedbackThread)).response.status,200,'Consented rating feedback has a reply thread');
const privateStats=(await request('/api/community/stats?id=reply-private',null,replyAuthor.cookie)).body;
assert.equal(privateStats.feedback[0].threadId,privateThread);assert(!JSON.stringify(privateStats).includes(replyReviewer.id));
// Rejecting a manuscript does not prevent its writer from replying privately.
execute("UPDATE pieces SET status='rejected',moderation='held' WHERE id='reply-private'");
assert.equal((await request('/api/community/replies?id='+privateThread,null,replyAuthor.cookie)).response.status,200);
assert.equal((await request('/api/community/replies?id='+publicThread)).response.status,401);
execute("UPDATE pieces SET status='accepted',moderation='approved' WHERE id='reply-private'");
for(let i=0;i<15;i++)await request('/api/community/editor',{action:'sync'},editors[0].cookie);
const replySheet=syncBackend.sheets.get('TAMED Discussions'),replySheetIndex=replySheet.rows.findIndex(row=>row[0]==='comment:reply:'+readerReply.body.replies[0].id);
assert(replySheetIndex>0,'Replies are available in the existing moderation worksheet');replySheet.deleteRow(replySheetIndex+1);
await request('/api/community/editor',{action:'sync'},editors[0].cookie);
assert.equal((await request('/api/community/replies?id='+publicThread)).body.replies.length,0,'Removing a reply from Sheets hides it');
assert(!(await request('/api/community/notifications',null,replyReader.cookie)).body.activity.some(item=>item.type==='reply'),'Removed replies lose their notifications');
execute("INSERT INTO sheet_records(id,kind,state,synced_at) VALUES(?,'feedback','deleted',?) ON CONFLICT(id) DO UPDATE SET state='deleted'",'feedback:piece:reply-private:'+replyReviewer.id,Date.now());
assert.equal((await request('/api/community/replies?id='+privateThread,null,replyAuthor.cookie)).response.status,404,'Removing root feedback also hides the private conversation');
assert(!(await request('/api/community/notifications',null,replyAuthor.cookie)).body.activity.some(item=>item.type==='reply'));
editorBackend.submissions.rows.push(['source-long-feedback',new Date().toISOString(),'Local Source Author','Private Pen','local-source@example.invalid','','','anonymous','fiction','Long critique source','English',originalFile.getUrl(),'','Received']);
const longEditor=await request('/api/community/editor',{action:'hold',id:'source-long-feedback',feedback:longFeedback},editors[0].cookie);
assert.equal(longEditor.response.status,200,JSON.stringify(longEditor.body));assert.equal(get('SELECT text FROM editor_feedback WHERE piece_id=?',longEditor.body.id).text,longFeedback.trim());
const longArchiveUser=user(8104);assert.equal((await request('/api/community/rate-archive',{slug:archived.slug,rating:8,feedback:longFeedback},longArchiveUser.cookie)).response.status,200);
console.log('PASS: long Unicode peer/editor/archive feedback and comments; public and private replies; replies to replies; anonymous identities; author/reviewer/reader notifications; cross-account and cross-thread isolation; CSRF and rate limits; publication privacy; replies after rejection; Sheets moderation and deletion propagation.');

piece('archived-source-conversation',replyAuthor.id);
execute('UPDATE pieces SET submission_id=? WHERE id=?',archivedId,'archived-source-conversation');
execute('INSERT INTO editor_feedback(piece_id,user_id,text,public_consent,created_at) VALUES(?,?,?,?,?)','archived-source-conversation',editors[0].id,'Consented feedback on a piece published into the archive.',1,Date.now());
const archivedFeedback=(await request('/api/community/published-feedback?slug='+archived.slug)).body.reviews.find(item=>item.text.includes('published into the archive'));
assert(archivedFeedback?.threadId);assert(!('root' in archivedFeedback));
assert.equal((await request('/api/community/replies?id='+archivedFeedback.threadId)).response.status,200,'Archived source feedback stays replyable even when the original review record is pending');
const archiveReplyReader=user(8110,false);
assert.equal((await request('/api/community/replies',{threadId:archivedFeedback.threadId,text:'A reply on the published archive feedback.'},archiveReplyReader.cookie)).response.status,201);
const roundtableFeedback=(await request('/api/community/public?id=public-feedback-piece')).body.reviews;
assert(roundtableFeedback.every(item=>item.threadId),'The published feedback view exposes reply controls');

// New publication rule: any one editor ballot above 6, independent of averages.
piece('automatic-seven');
for(const [index,voter] of [reviewers[0],editors[0],editors[1]].entries())execute('INSERT INTO assignments(id,issue_id,piece_id,reviewer_id,weight,created_at) VALUES(?,?,?,?,1,?)','auto-seven-'+index,'round-1','automatic-seven',voter.id,Date.now());
assert.equal((await request('/api/community/review',{assignmentId:'auto-seven-0',rating:10,feedback:'A community score must not make the editorial decision.'},reviewers[0].cookie)).response.status,200);
assert.equal(get('SELECT piece_id FROM editor_decisions WHERE piece_id=?','automatic-seven'),undefined);
assert.equal((await request('/api/community/review',{assignmentId:'auto-seven-1',rating:5,feedback:'A score below the editorial threshold does not schedule.'},editors[0].cookie)).response.status,200);
assert.equal(get('SELECT piece_id FROM editor_decisions WHERE piece_id=?','automatic-seven'),undefined);
const seven=await request('/api/community/review',{assignmentId:'auto-seven-2',rating:7,feedback:'This editor selects the manuscript for the upcoming issue.'},editors[1].cookie);
assert.equal(seven.response.status,200,JSON.stringify(seven.body));assert(Number.isInteger(seven.body.scheduledIssue));assert(seven.body.scheduledFor>Date.now());
const sevenRelease=get('SELECT * FROM editor_releases WHERE piece_id=?','automatic-seven');assert.equal(sevenRelease.release_at,seven.body.scheduledFor);assert.equal(get('SELECT status FROM pieces WHERE id=?','automatic-seven').status,'pending');
assert.equal(get('SELECT AVG(rating) AS average FROM reviews WHERE piece_id=? AND user_id IN (?,?)','automatic-seven',editors[0].id,editors[1].id).average,6,'A lower editorial average must not cancel an individual 7');
await request('/api/community/review',{assignmentId:'auto-seven-2',rating:7,feedback:'Retry after a lost response.'},editors[1].cookie);
assert.equal(get('SELECT release_at FROM editor_releases WHERE piece_id=?','automatic-seven').release_at,sevenRelease.release_at,'Retries do not postpone the release');
await worker.scheduled({scheduledTime:sevenRelease.release_at-1},env);assert.equal(get('SELECT status FROM pieces WHERE id=?','automatic-seven').status,'pending');
await worker.scheduled({scheduledTime:sevenRelease.release_at},env);assert.equal(get('SELECT status FROM pieces WHERE id=?','automatic-seven').status,'accepted');
const releasedSeven=(await request('/api/community/public?id=automatic-seven')).body;assert.equal(releasedSeven.issue,seven.body.scheduledIssue);assert.equal(releasedSeven.source,'SUB-automatic-seven');
for(const key of ['historical-seven','incomplete-seven','rejected-seven']){piece(key);execute('INSERT INTO reviews(piece_id,user_id,weight,rating,feedback,created_at,updated_at) VALUES(?,?,1,7,?,?,?)',key,editors[0].id,'An existing qualifying editorial vote.',Date.now(),Date.now());execute("INSERT INTO ballot_roles(kind,article_id,user_id,editor) VALUES('piece',?,?,1)",key,editors[0].id);}
execute("UPDATE pieces SET public_text='Awaiting editorial preparation.',cover_url='' WHERE id='incomplete-seven'");execute("UPDATE pieces SET status='rejected',moderation='held' WHERE id='rejected-seven'");
await worker.scheduled({scheduledTime:Date.now()},env);
assert(get('SELECT piece_id FROM editor_releases WHERE piece_id=?','historical-seven'),'Maintenance recovers previously unscheduled complete work with an editor 7');
for(const key of ['incomplete-seven','rejected-seven'])assert.equal(get('SELECT piece_id FROM editor_releases WHERE piece_id=?',key),undefined,'Do not publish incomplete or rejected manuscripts');
console.log('PASS: single-editor 7 schedules despite community or editorial averages; 6 and community votes do not qualify; numbered Thursday issue and no early release; immutable retry-safe schedule; historical recovery; rejected/incomplete work protected; journal publication source exposed.');
piece('withdrawn-live-copy');execute("UPDATE pieces SET submission_id='TMD-20261012-235316-6591',status='accepted' WHERE id='withdrawn-live-copy'");
assert(!(await request('/api/community/public')).body.pieces.some(item=>item.id==='withdrawn-live-copy'));
assert.equal((await request('/api/community/public?id=withdrawn-live-copy')).response.status,404);
assert.equal((await request('/api/comments?article=withdrawn-live-copy')).response.status,404);
assert.equal((await request('/api/community/cover?id=withdrawn-live-copy')).response.status,404);
execute("UPDATE pieces SET status='pending' WHERE id='withdrawn-live-copy'");execute('INSERT INTO reviews(piece_id,user_id,weight,rating,feedback,created_at,updated_at) VALUES(?,?,1,9,?,?,?)','withdrawn-live-copy',editors[0].id,'A positive score must not override withdrawal.',Date.now(),Date.now());execute("INSERT INTO ballot_roles(kind,article_id,user_id,editor) VALUES('piece','withdrawn-live-copy',?,1)",editors[0].id);
await worker.scheduled({scheduledTime:Date.now()},env);assert.equal(get("SELECT piece_id FROM editor_releases WHERE piece_id='withdrawn-live-copy'"),undefined);

// Broadcast notification visibility is independent of writing ownership and vote eligibility.
assert.equal((await request('/api/community/bulletin')).response.status,401);
assert.equal((await request('/api/community/bulletin',{action:'announce',title:'Unauthorised',body:'Must not be published.'},reader.cookie)).response.status,403);
assert.equal((await request('/api/community/bulletin',{action:'createPoll',question:'Unauthorised?',options:['Yes','No']},author.cookie)).response.status,403);
assert.equal((await request('/api/community/bulletin',{action:'announce',title:'Invalid announcement',body:''},editors[0].cookie)).response.status,400);
assert.equal(get('SELECT COUNT(*) AS count FROM writer_announcements').count,0);
const noticeBoard=await request('/api/community/bulletin',{action:'announce',title:'A journal-wide announcement',body:'This announcement is for every reader and writer.'},editors[0].cookie);
assert.equal(noticeBoard.response.status,200,JSON.stringify(noticeBoard.body));
const broadcastAnnouncement=noticeBoard.body.announcements[0];
const pollBoard=await request('/api/community/bulletin',{action:'createPoll',question:'Should this local test proposal proceed?',options:['Yes','No']},editors[0].cookie);
assert.equal(pollBoard.response.status,200,JSON.stringify(pollBoard.body));const broadcastPoll=pollBoard.body.polls[0];
const newReader=user(8300,false);
for(const recipient of [author,reviewers[0],reader,editors[0],newReader]){
 const notices=(await request('/api/community/notifications',null,recipient.cookie)).body.activity.filter(item=>item.type==='poll'||item.type==='announcement');
 assert.equal(notices.length,2,'Every existing and later signed-in account receives both bulletin notifications');
 assert.equal(notices.filter(item=>item.id==='bulletin:announcement:'+broadcastAnnouncement.id).length,1);
 assert.equal(notices.filter(item=>item.id==='bulletin:poll:'+broadcastPoll.id).length,1);
 assert.equal(notices.find(item=>item.type==='poll').href,'/account#poll-'+broadcastPoll.id);
 assert.equal(notices.find(item=>item.type==='announcement').href,'/account#announcement-'+broadcastAnnouncement.id);
 assert.equal(notices.find(item=>item.type==='announcement').text,broadcastAnnouncement.body);
 assert(notices.every(item=>item.createdAt===new Date(item.createdAt).toISOString()));
 assert(notices.every(item=>!item.threadId&&!item.articleId),'Bulletins do not expose private conversations or manuscripts');
}
const readerBoard=(await request('/api/community/bulletin',null,reader.cookie)).body;
assert.equal(readerBoard.canVote,false);assert(readerBoard.announcements.some(item=>item.id===broadcastAnnouncement.id));assert(readerBoard.polls.some(item=>item.id===broadcastPoll.id));
assert.equal((await request('/api/community/bulletin',{action:'vote',poll:broadcastPoll.id,choice:0},reader.cookie)).response.status,403,'Opening notifications does not grant voting permissions');
assert.equal((await request('/api/community/bulletin',{action:'vote',poll:broadcastPoll.id,choice:0},author.cookie)).response.status,200);
assert.equal((await request('/api/community/bulletin',{action:'vote',poll:broadcastPoll.id,choice:0},author.cookie)).response.status,409);
assert.equal((await request('/api/community/notifications',null,reader.cookie)).body.activity.filter(item=>item.type==='poll'||item.type==='announcement').length,2,'Voting and refreshes do not duplicate broadcast notifications');
const otherLastRead=get('SELECT last_read FROM users WHERE id=?',author.id).last_read;
assert.equal((await request('/api/account',{action:'readNotifications'},reader.cookie)).response.status,200);
const readerProfile=(await request('/api/account',null,reader.cookie)).body;
assert.equal(readerProfile.activity.filter(item=>(item.type==='poll'||item.type==='announcement')&&item.createdAt>readerProfile.lastRead).length,0);
assert.equal(get('SELECT last_read FROM users WHERE id=?',author.id).last_read,otherLastRead,'Reading one account’s notifications does not mark them read for anyone else');
assert.equal((await request('/api/community/bulletin',{action:'closePoll',poll:broadcastPoll.id},editors[0].cookie)).response.status,200);
const closedNotice=(await request('/api/community/notifications',null,reader.cookie)).body.activity.find(item=>item.id==='bulletin:poll:'+broadcastPoll.id);assert(closedNotice.text.includes('closed'));
assert((await request('/api/community/bulletin',null,reader.cookie)).body.polls.find(item=>item.id===broadcastPoll.id).totals);
execute('DELETE FROM writer_poll_votes WHERE poll_id=?',broadcastPoll.id);execute('DELETE FROM writer_polls WHERE id=?',broadcastPoll.id);
assert(!(await request('/api/community/notifications',null,reader.cookie)).body.activity.some(item=>item.id==='bulletin:poll:'+broadcastPoll.id),'Removed polls leave no stale notification');
console.log('PASS: new polls and announcements notify all writer/editor/reader accounts; direct post links; no duplicate notifications; existing and later accounts; independent read state; closed/removed polls; editor-only creation and writer-only voting. No live posts, votes, emails or remote writes.');

console.log('PASS: Google signatures/audience/expiry/nonce/replay; authenticated email linking; private review identities and libraries; 1–10 validation; distinct immutable voters; editor-approved Thursday publication; no automatic vote threshold; separate editorial/community scores; low-score publication; immutable weighted votes; author-only histograms; reader engagement; pen-name cooldown; rotating five-piece queue with unlimited reviews; exact historical mapping and preserved baselines; archive voting; total-score ranks and green ticks; both season IDs; late arrivals and rotation; upload format restriction; retry-safe review copies. No tabs, emails, real accounts or remote writes.');
// Editor updates preserve originals, meaning of votes, and notification identity.
const editedNotice=await request('/api/community/bulletin',{action:'editAnnouncement',id:broadcastAnnouncement.id,revision:1,title:'Updated announcement',body:'Updated details for every account.'},editors[1].cookie);
assert.equal(editedNotice.response.status,200,JSON.stringify(editedNotice.body));assert.equal(editedNotice.body.announcements.find(a=>a.id===broadcastAnnouncement.id).revision,2);
assert.equal((await request('/api/community/bulletin',{action:'editAnnouncement',id:broadcastAnnouncement.id,revision:1,title:'Stale',body:'Old window'},editors[0].cookie)).response.status,409);
assert.equal((await request('/api/community/bulletin',{action:'editAnnouncement',id:broadcastAnnouncement.id,revision:2,title:'Forged',body:'Not an editor'},author.cookie)).response.status,403);
assert(JSON.parse(get("SELECT payload FROM writer_bulletin_history WHERE kind='announcement' AND id=?",broadcastAnnouncement.id).payload).body===broadcastAnnouncement.body);
assert.equal((await request('/api/community/notifications',null,reader.cookie)).body.activity.find(a=>a.id==='bulletin:announcement:'+broadcastAnnouncement.id).text,'Updated details for every account.');
const freshPoll=(await request('/api/community/bulletin',{action:'createPoll',question:'First wording?',options:['Yes','No']},editors[0].cookie)).body.polls.find(p=>p.question==='First wording?');
const revisePoll=(revision,resetVotes=false)=>({action:'editPoll',id:freshPoll.id,revision,question:'Revised wording?',options:['Yes, proceed','No, keep it'],resetVotes});
assert.equal((await request('/api/community/bulletin',revisePoll(1),editors[1].cookie)).response.status,200);
assert.equal((await request('/api/community/bulletin',{action:'vote',poll:freshPoll.id,choice:0,revision:1},author.cookie)).response.status,409);
assert.equal((await request('/api/community/bulletin',{action:'vote',poll:freshPoll.id,choice:0,revision:2},author.cookie)).response.status,200);
assert.equal((await request('/api/community/bulletin',{...revisePoll(2),question:'Different meaning?'},editors[0].cookie)).response.status,409);
assert.equal((await request('/api/community/bulletin',{...revisePoll(2,true),question:'New voting round?'},editors[0].cookie)).response.status,200);
assert.equal(get('SELECT COUNT(*) AS n FROM writer_poll_votes WHERE poll_id=?',freshPoll.id).n,0);
assert.equal(get('SELECT choice FROM writer_poll_vote_history WHERE poll_id=? AND revision=2 AND user_id=?',freshPoll.id,author.id).choice,0);
assert.equal(JSON.parse(get("SELECT payload FROM writer_bulletin_history WHERE kind='poll' AND id=? AND revision=2",freshPoll.id).payload).question,'Revised wording?');
assert.equal((await request('/api/community/bulletin',{action:'vote',poll:freshPoll.id,choice:1,revision:3},author.cookie)).response.status,200);
const [editA,editB]=await Promise.all(['A','B'].map(title=>request('/api/community/bulletin',{action:'editAnnouncement',id:broadcastAnnouncement.id,revision:2,title,body:'Concurrent update'},editors[0].cookie)));assert.deepEqual([editA.response.status,editB.response.status].sort(),[200,409]);
console.log('PASS: editors update any bulletin; archived originals; stale/concurrent edits blocked; old poll forms rejected; voted wording requires explicit new round; archived votes retained; repeat voting only in new round.');

// Fast dashboard reads are private, local, and perform no manuscript bridge requests.
let profileFetches=0;const fixtureFetch=globalThis.fetch;globalThis.fetch=async(url,options)=>{if(options?.body&&JSON.parse(options.body).action==='accountProfile')profileFetches++;return fixtureFetch(url,options);};
await request('/api/account',null,author.cookie);const callsBeforeFast=profileFetches;
const fastDesk=await request('/api/account?fast=1',null,author.cookie);assert.equal(fastDesk.response.status,200);assert.equal(profileFetches,callsBeforeFast);
const otherDesk=await request('/api/account?fast=1',null,reader.cookie);assert.equal(otherDesk.body.works.length,0);assert.equal(profileFetches,callsBeforeFast);
console.log('PASS: fast dashboard requires zero manuscript backend calls; private cache scoped to account; existing work preserved.');

// Exact Bangladesh midnight cutoff, server-side access, and same-email account recovery.
const realNow=Date.now;let testNow=Date.parse('2027-01-07T17:59:59.999Z');Date.now=()=>testNow;
try{
 const finalist=user(9001),seasonTwo=user(9002),team=user(9003),pretender=user(9004),cutoffEditor=user(9005);
 for(const [owner,registration] of [[finalist,'BCWO-01-FINALIST'],[seasonTwo,'BCWO-S2-20270002'],[team,'BCWO-A95N-541'],[pretender,'BCWO-Z99Z-999'],[cutoffEditor,'ED-900005']])execute('UPDATE users SET registration_id=? WHERE id=?',registration,owner.id);
 const preservedId=crypto.randomUUID();execute('INSERT INTO writing_drafts(owner_id,id,title,text,language,genre,revision,last_save_id,updated_at) VALUES(?,?,?,?,?,?,1,?,?)',finalist.id,preservedId,'Preserved writing','My original manuscript','English','fiction',crypto.randomUUID(),testNow);
 ownedWorks.set('legacy-token-9001',[{id:'OLD-SEASON-MANUSCRIPT',title:'My Season 1 manuscript',status:'Received',hasManuscript:true}]);
 await request('/api/account',null,finalist.cookie);
 assert.equal((await request('/api/account?fast=1',null,finalist.cookie)).body.restricted,undefined);
 testNow++;const restricted=await request('/api/account?fast=1',null,finalist.cookie);assert.equal(restricted.body.restricted,true);assert.deepEqual(restricted.body.works,[]);assert.deepEqual(restricted.body.annotations,[]);
 for(const path of ['/api/community/drafts','/api/community/notifications','/api/account?library=1','/api/account/file?id=private','/api/community/review'])assert.equal((await request(path,null,finalist.cookie)).response.status,403,path);
 assert.equal((await request('/api/account',{action:'penName',penName:'Blocked'},finalist.cookie)).response.status,403);
 assert.equal((await request('/api/auth/registration',{registrationId:'BCWO-01-FINALIST',email:finalist.email})).response.status,403);
 for(const owner of [seasonTwo,team,cutoffEditor]){const response=await request('/api/account?fast=1',null,owner.cookie);assert.equal(response.response.status,200);assert(!response.body.restricted);}
 assert.equal((await request('/api/account?fast=1',null,pretender.cookie)).body.restricted,true);
 assert.equal(get('SELECT text FROM writing_drafts WHERE owner_id=? AND id=?',finalist.id,preservedId).text,'My original manuscript');
 editorAliases.set(finalist.email+':bcwo-01-finalist',{registration_id:'BCWO-01-FINALIST',real_name:'Original writer',legacy_token:'legacy-token-9001'});
 ownedWorks.set('legacy-token-9001-s2',[{id:'NEW-SEASON-MANUSCRIPT',title:'My Season 2 manuscript',status:'Received',hasManuscript:true}]);
 extraRegistrations.set(finalist.email,{registration_id:'BCWO-S2-RECOVERY9001',real_name:'Recovered writer',legacy_token:'legacy-token-9001-s2'});
 const recovered=await request('/api/account',{action:'linkRegistration',registrationId:'BCWO-S2-RECOVERY9001'},finalist.cookie);assert.equal(recovered.response.status,200,JSON.stringify(recovered.body));assert(!recovered.body.restricted);assert.equal(get('SELECT id FROM users WHERE email=?',finalist.email).id,finalist.id);
 assert.deepEqual(recovered.body.works.map(work=>work.id).sort(),['NEW-SEASON-MANUSCRIPT','OLD-SEASON-MANUSCRIPT']);
 const oldFile=await request('/api/account/file?id=OLD-SEASON-MANUSCRIPT',null,finalist.cookie);assert.equal(oldFile.body.success,true,JSON.stringify(oldFile.body));assert.equal(Buffer.from(oldFile.body.data,'base64').toString(),'Original manuscript: OLD-SEASON-MANUSCRIPT');
 assert.equal((await request('/api/account/file?id=OLD-SEASON-MANUSCRIPT',null,seasonTwo.cookie)).body.success,false,'Other accounts cannot use prior-ID manuscript links');
 assert.equal((await request('/api/community/drafts?id='+preservedId,null,finalist.cookie)).body.draft.text,'My original manuscript');
 const teamIds=['BCWO-H63J-780','BCWO-T47S-326','BCWO-Q71L-608','BCWO-R28G-694','BCWO-Y34F-965','BCWO-7J4M-560','BCWO-A95N-541','BCWO-M92V-847','BCWO-X83P-456','BCWO-V76K-835'];
 for(const [index,registration] of teamIds.entries()){if(registration==='BCWO-A95N-541')continue;const member=user(9010+index);execute('UPDATE users SET registration_id=? WHERE id=?',registration,member.id);assert(!(await request('/api/account?fast=1',null,member.cookie)).body.restricted,registration);}
 assert.equal((await request('/api/community/public?id=automatic-seven',null,finalist.cookie)).response.status,200,'Published writing remains publicly readable after the cutoff');
 env.TAMED_ACTIVE_SEASON='3';assert.equal((await request('/api/account?fast=1',null,seasonTwo.cookie)).body.restricted,true);
 extraRegistrations.set(finalist.email,{registration_id:'BCWO-S3-RECOVERY9001',real_name:'Recovered writer',legacy_token:'legacy-token-9001'});
 const futureLogin=await request('/api/auth/registration',{registrationId:'BCWO-S3-RECOVERY9001',email:finalist.email});assert.equal(futureLogin.response.status,200,JSON.stringify(futureLogin.body));assert.equal(get('SELECT id FROM users WHERE email=?',finalist.email).id,finalist.id);assert.equal(get('SELECT text FROM writing_drafts WHERE id=?',preservedId).text,'My original manuscript');
 assert.equal((await request('/api/account?fast=1',null,team.cookie)).body.restricted,undefined);
 console.log('PASS: exact Jan 8 Bangladesh cutoff; S1 sessions and mutations blocked; real team/editor/S2 access preserved; arbitrary BCWO IDs blocked; manuscripts retained; same-email S2 and future S3 restore original account and drafts.');
}finally{Date.now=realNow;delete env.TAMED_ACTIVE_SEASON;globalThis.fetch=fixtureFetch;}
