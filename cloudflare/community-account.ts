import { penNameCooldownDays, publicPenName, sobuArticleIds } from '../src/lib/pen-name';
import {privateNotifications} from './writer-notifications';
import { getPublishedSummary, getPrivateRating } from '@/lib/writer-catalog';
import { getArticleBySlug } from '@/lib/articles';
import { callSubmissionScript } from '../src/lib/submission-service';
import { validAnnotation } from '../src/lib/account-client';
import type { AccountProfile } from '../src/types/account';
import { assert, id, json, rows, statement, type CommunityEnv, type User } from './community-db';
import { isEditorId } from '../src/lib/editor-role';
import { refreshLink } from './community-auth';
import {assertAccountAccess} from './account-access';
import {previousManuscripts} from './account-manuscripts';
import { updateRankings, ensureReviewRound, distributeNewPiece } from './roundtable';

export async function profile(env: CommunityEnv, user: User, fast=false) {
 let linkPending = user.linked_at < 0;
 if (!fast&&Date.now() - Math.abs(user.linked_at) > 15 * 60000) {
  try { user = await refreshLink(env, user); linkPending = user.linked_at < 0; }
  catch { linkPending = true; await statement(env.DB!, 'UPDATE users SET linked_at=? WHERE id=?', -Date.now(), user.id).run(); }
 }
 let legacy: AccountProfile = { name: user.real_name, email: user.email, registrationId: user.registration_id || '', works: [], annotations: [], ranks: [], activity: [], likes: [], lastRead: '' };
 await assertAccountAccess(env,user);
 const cached=await statement(env.DB!,'SELECT data,updated_at FROM account_profile_cache WHERE user_id=?',user.id).first<{data:string;updated_at:number}>();
 if(cached)legacy=JSON.parse(cached.data);
 let refreshed=false;
 if (!fast && user.registration_id && user.legacy_token) {
  try {
  const result = await callSubmissionScript(env.GOOGLE_SCRIPT_URL!, { action: 'accountProfile', token: user.legacy_token }, 25000) as unknown as { success: boolean; profile: AccountProfile };
  assert(result.success && result.profile, 'Your writing desk is temporarily unavailable.', 503);
  const combined=await previousManuscripts(env,user,result.profile,cached?legacy:undefined);legacy=combined.profile;linkPending=linkPending||combined.pending;refreshed=true;
  await statement(env.DB!,'INSERT INTO account_profile_cache(user_id,data,updated_at) VALUES(?,?,?) ON CONFLICT(user_id) DO UPDATE SET data=excluded.data,updated_at=excluded.updated_at',user.id,JSON.stringify(legacy),Date.now()).run();
  } catch { linkPending = true; }
 }
 const db = env.DB!;
 if(!cached&&!refreshed){const known=await rows<{source:string}>(db,'SELECT source_id AS source FROM source_owners WHERE user_id=? UNION SELECT article_id FROM article_owners WHERE user_id=?',user.id,user.id);legacy.works=known.flatMap(item=>{const article=getPublishedSummary(item.source);return article?[{id:item.source,title:article.title,slug:article.slug,status:'Published',submittedAt:'',hasManuscript:false}]:[];});}
 if (!user.pen_changed_at && legacy.works.some(work => sobuArticleIds.has(work.id))) {
  const result = await statement(db, "UPDATE users SET pen_name='Sobu' WHERE id=? AND pen_changed_at=0 AND pen_name<>'Sobu'", user.id).run();
  if (result.meta.changes) user = { ...user, pen_name: 'Sobu' };
 }
 const works = legacy.works.map(work => {
  const published = getPublishedSummary(work.id);
  return { ...work, ...(published ? { slug: published.slug, title: published.title, byline: published.byline && published.byline.toLowerCase() !== 'anonymous' && user.pen_changed_at ? publicPenName(work.id, user.pen_name) : published.byline, status: 'Published' } : {}), rating: published?.rating ?? work.rating ?? getPrivateRating(work.id) };
 });
 const published = works.filter(work => work.slug);
 // Reconcile ownership only after a fresh successful private backend proof.
 if(refreshed){
 const sourceIds=JSON.stringify(legacy.works.map(work=>work.id));
 if(legacy.works.length)await statement(env.DB!,'INSERT INTO source_owners(source_id,user_id) SELECT value,? FROM json_each(?) WHERE 1 ON CONFLICT(source_id) DO UPDATE SET user_id=excluded.user_id',user.id,sourceIds).run();
 await env.DB!.batch([
  statement(env.DB!,`DELETE FROM writer_rankings WHERE user_id IN (SELECT p.owner_id FROM pieces p JOIN users u ON u.id=p.owner_id WHERE p.submission_id IN (SELECT value FROM json_each(?)) AND u.google_sub LIKE 'editorial:%')`,sourceIds),
  statement(env.DB!,`UPDATE pieces SET owner_id=? WHERE submission_id IN (SELECT value FROM json_each(?)) AND owner_id IN (SELECT id FROM users WHERE google_sub LIKE 'editorial:%')`,user.id,sourceIds),
  statement(env.DB!,`UPDATE article_owners SET user_id=? WHERE article_id IN (SELECT id FROM pieces WHERE owner_id=? AND submission_id IN (SELECT value FROM json_each(?)))`,user.id,user.id,sourceIds),
 ]);
 await statement(env.DB!,'INSERT INTO source_owners(source_id,user_id) SELECT submission_id,? FROM pieces WHERE owner_id=? ON CONFLICT(source_id) DO UPDATE SET user_id=excluded.user_id',user.id,user.id).run();
 // Ownership is established by the private backend, never by a claimed public name.
 if (published.length) await statement(db, 'INSERT OR IGNORE INTO article_owners(article_id,user_id) SELECT value,? FROM json_each(?)', user.id, JSON.stringify(published.map(work => work.id))).run();
 const ranked = published.flatMap(work => { const rank = getPublishedSummary(work.id)?.rank; return rank ? [rank] : []; }).sort((a, b) => a.rank! - b.rank!)[0];
 if (ranked) await db.batch([
  statement(db,`DELETE FROM writer_rankings WHERE writer_key=? AND user_id=? AND EXISTS(SELECT 1 FROM writer_rankings WHERE writer_key=? AND (user_id IS NULL OR user_id=?))`,'user:'+user.id,user.id,ranked.name,user.id),
  statement(db,'UPDATE writer_rankings SET user_id=? WHERE writer_key=? AND user_id IS NULL AND NOT EXISTS(SELECT 1 FROM writer_rankings WHERE user_id=?)',user.id,ranked.name,user.id),
 ]);
 else if (user.registration_id) await statement(db, 'INSERT OR IGNORE INTO writer_rankings(writer_key,name,user_id,legacy_points,legacy_total,legacy_count,points) VALUES(?,?,?,0,0,0,0)', 'user:' + user.id, user.pen_name, user.id).run();
 await updateRankings(db);
 }
 const ranking = await statement(db, 'SELECT rank,points,average,untamed FROM writer_rankings WHERE user_id=?', user.id).first<{ rank: number | null; points: number; average: number | null; untamed: number }>();
 const roundtableWorks = await rows<{ id: string; source: string; title: string; status: string; score: number | null; count: number;editorialScore:number|null;editorialCount:number }>(db, `SELECT id,submission_id AS source,public_title AS title,status,score,review_count AS count,(SELECT COUNT(*) FROM reviews r JOIN ballot_roles b ON b.kind='piece' AND b.article_id=r.piece_id AND b.user_id=r.user_id WHERE r.piece_id=pieces.id AND b.editor=1) AS blueCount,(SELECT COUNT(*) FROM reviews r LEFT JOIN ballot_roles b ON b.kind='piece' AND b.article_id=r.piece_id AND b.user_id=r.user_id WHERE r.piece_id=pieces.id AND COALESCE(b.editor,0)=0 AND r.weight=2) AS untamedCount,COALESCE((SELECT note FROM editor_decisions d WHERE d.piece_id=pieces.id),(SELECT note FROM editor_holds h WHERE h.piece_id=pieces.id)) AS editorialNote,(SELECT issue_number FROM editor_releases e WHERE e.piece_id=pieces.id) AS scheduledIssue,(SELECT release_at FROM editor_releases e WHERE e.piece_id=pieces.id) AS scheduledFor,(SELECT AVG(r.rating) FROM reviews r JOIN ballot_roles b ON b.kind='piece' AND b.article_id=r.piece_id AND b.user_id=r.user_id WHERE r.piece_id=pieces.id AND b.editor=1) AS editorialScore,(SELECT COUNT(*) FROM reviews r JOIN ballot_roles b ON b.kind='piece' AND b.article_id=r.piece_id AND b.user_id=r.user_id WHERE r.piece_id=pieces.id AND b.editor=1) AS editorialCount FROM pieces WHERE owner_id=? ORDER BY created_at DESC`, user.id);
 const archivedSources = new Set(published.map(work => work.id));
 const communityWorks = roundtableWorks.filter(piece => !archivedSources.has(piece.source));
 const saved = await rows<{ data: string }>(db, 'SELECT data FROM annotations WHERE user_id=? ORDER BY updated_at DESC LIMIT 25', user.id);
 const total = await statement(db, 'SELECT COUNT(*) AS count FROM annotations WHERE user_id=?', user.id).first<{ count: number }>();
 const comments = (await rows<{ id: string; articleId: string; text: string; createdAt: string }>(db, `SELECT c.id,c.article_id AS articleId,c.text,c.created_at AS createdAt FROM comments c WHERE c.user_id=? AND NOT EXISTS(SELECT 1 FROM sheet_records m WHERE m.id='comment:'||c.id AND m.state='deleted') ORDER BY created_at DESC LIMIT 50`, user.id)).map(comment => { const archived = getPublishedSummary(comment.articleId); return { ...comment, href: archived ? `/article/${archived.slug}#reader-discussion` : `/read?id=${encodeURIComponent(comment.articleId)}#reader-discussion` }; });
 const notifications = await rows<{ id: string; articleId: string; type: 'like' | 'comment'; text: string; createdAt: string }>(db, 'SELECT id,article_id AS articleId,type,text,created_at AS createdAt FROM activity WHERE owner_id=? ORDER BY created_at DESC LIMIT 50', user.id);
 const legacyActivity = (legacy.activity || []).flatMap(item => { const piece = getPublishedSummary(item.articleId); return piece ? [{ ...item, slug: piece.slug, title: piece.title }] : []; });
 const notificationItems = notifications.map(item => {
  const archived = getPublishedSummary(item.articleId), community = communityWorks.find(work => work.id === item.articleId);
  return { ...item, title: archived?.title || community?.title || 'Your writing', href: archived ? `/article/${archived.slug}#reader-discussion` : `/read?id=${encodeURIComponent(item.articleId)}#reader-discussion` };
 });
 const likes = (legacy.likes || []).flatMap(item => { const piece = getPublishedSummary(item.articleId); return piece ? [{ ...item, title: piece.title, slug: piece.slug }] : []; });
 const extraLikes = await rows<{ articleId: string; count: number }>(db, 'SELECT l.article_id AS articleId,COUNT(*) AS count FROM likes l JOIN article_owners o ON o.article_id=l.article_id WHERE o.user_id=? GROUP BY l.article_id', user.id);
 for (const item of extraLikes) { const existing = likes.find(like => like.articleId === item.articleId); if (existing) existing.count += item.count; else { const piece = getPublishedSummary(item.articleId); likes.push({ ...item, title: piece?.title || communityWorks.find(work => work.id === item.articleId)?.title || 'Your writing', slug: piece?.slug || '' }); } }
 return json({ ...legacy, syncing:fast&&!!user.registration_id&&(!cached||Date.now()-cached.updated_at>60000), linkPending, name: user.real_name, penName: user.pen_name, penChangedAt: user.pen_changed_at, registrationId: user.registration_id || '', email: user.email, registered: !!user.registration_id, editor:isEditorId(user.registration_id)||!!user.editor, untamed: !!ranking?.untamed, communityRank: ranking, communityWorks, comments, works: works.filter(work => !communityWorks.some(piece => piece.source === work.id)), annotations: saved.map(item => JSON.parse(item.data)), libraryTotal: total?.count || 0, libraryCursor: (total?.count || 0) > 25 ? 25 : null, activity: [...await privateNotifications(db,user), ...notificationItems, ...legacyActivity].sort((a, b) => b.createdAt.localeCompare(a.createdAt)), activityCursor: null, likes, ranks: [], lastRead: user.last_read });
}
export async function library(env: CommunityEnv, user: User, query: URLSearchParams) {
 const slug = query.get('article'), offset = Number(query.get('offset') || 0);
 assert(Number.isSafeInteger(offset) && offset >= 0 && offset <= 100000, 'Invalid library page.');
 const saved = await rows<{ data: string }>(env.DB!, `SELECT data FROM annotations WHERE user_id=? ${slug ? 'AND slug=?' : ''} ORDER BY updated_at DESC LIMIT 26 OFFSET ?`, ...[user.id, ...(slug ? [slug] : []), offset]);
 return json({ signedIn: true, annotations: saved.slice(0, 25).map(item => JSON.parse(item.data)), nextCursor: saved.length > 25 ? offset + 25 : null });
}
export async function accountAction(env: CommunityEnv, user: User, data: Record<string, unknown>) {
 const db = env.DB!;
 if (data.action === 'save') {
  const item = data.annotation;
  assert(validAnnotation(item), 'Invalid reading note.');
  const community = await statement(db, "SELECT id FROM pieces WHERE id=? AND status='accepted' AND moderation='approved'", item.slug).first();
  assert(getArticleBySlug(item.slug) || community, 'Published writing not found.', 404);
  const count = await statement(db, 'SELECT COUNT(*) AS count FROM annotations WHERE user_id=?', user.id).first<{ count: number }>();
  const existing = await statement(db, 'SELECT id FROM annotations WHERE user_id=? AND id=?', user.id, item.id).first();
  assert(existing || (count?.count || 0) < 500, 'Your library has 500 saved passages. Remove one to save another.');
  const now = new Date().toISOString();
  await statement(db, 'INSERT INTO annotations(user_id,id,slug,data,updated_at) VALUES(?,?,?,?,?) ON CONFLICT(user_id,id) DO UPDATE SET slug=excluded.slug,data=excluded.data,updated_at=excluded.updated_at', user.id, item.id, item.slug, JSON.stringify({ ...item, updatedAt: now }), now).run(); return json({ saved: true });
 }
 if (data.action === 'delete') { assert(typeof data.id === 'string', 'Invalid saved passage.'); await statement(db, 'DELETE FROM annotations WHERE user_id=? AND id=?', user.id, data.id).run(); return json({ deleted: true }); }
 if (data.action === 'readNotifications') { await statement(db, 'UPDATE users SET last_read=? WHERE id=?', new Date().toISOString(), user.id).run(); return json({ read: true }); }
 if (data.action === 'penName') {
  assert(typeof data.penName === 'string' && data.penName.trim().length >= 2 && data.penName.trim().length <= 80 && !/[\p{C}<>]/u.test(data.penName), 'Choose a pen name of 2–80 characters.');
  const penName = data.penName.trim();
  if (penName === user.pen_name) return json({ saved: true });
  const now = Date.now();
  const [update] = await db.batch([
   statement(db, 'UPDATE users SET pen_name=?,pen_changed_at=? WHERE id=? AND pen_changed_at<=?', penName, now, user.id, now - penNameCooldownDays * 86400000),
   statement(db, 'UPDATE writer_rankings SET name=? WHERE user_id=? AND EXISTS(SELECT 1 FROM users WHERE id=? AND pen_changed_at=? AND pen_name=?)', penName, user.id, user.id, now, penName),
   statement(db, "UPDATE pieces SET published_byline=? WHERE owner_id=? AND (status='accepted' OR published_byline IS NOT NULL) AND COALESCE(lower(trim(published_byline)), '') NOT IN ('', 'anonymous') AND EXISTS(SELECT 1 FROM users WHERE id=? AND pen_changed_at=? AND pen_name=?)", penName, user.id, user.id, now, penName),
  ]) as { meta: { changes: number } }[];
  assert(update.meta.changes === 1, `You can change your pen name once every ${penNameCooldownDays} days.`, 409);
  return json({ saved: true });
 }
 assert(false, 'Unknown account action.');
}
export async function submitForReview(env: CommunityEnv, user: User, data: Record<string, unknown>) {
 assert(typeof data.submissionId === 'string' && typeof data.title === 'string' && typeof data.text === 'string' && data.consent === true, 'Confirm your anonymous manuscript preview.');
 assert(data.title.trim().length > 0 && data.title.length <= 180 && data.text.trim().length >= 30 && data.text.length <= 150000, 'Use a title up to 180 characters and a manuscript of 30–150,000 characters.');
 assert(['English', 'Bengali'].includes(String(data.language)) && typeof data.genre === 'string' && data.genre.length <= 100, 'Choose a language and category.');
 assert(typeof data.cover === 'string' && data.cover.length <= 500000 && /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(data.cover), 'Choose a cover image for publication.');
 const identity = [user.real_name, user.pen_name, user.email, user.registration_id].filter((value): value is string => !!value && value.length >= 3);
 const anonymous = (data.title + '\n' + data.text).normalize('NFKC').toLocaleLowerCase();
 assert(!identity.some(value => anonymous.includes(value.normalize('NFKC').toLocaleLowerCase())) && !/[\w.+-]+@[\w.-]+\.[a-z]{2,}/i.test(anonymous), 'Remove your name, pen name, email and registration ID from the anonymous preview.');
 const result = await callSubmissionScript(env.GOOGLE_SCRIPT_URL!, { action: 'accountProfile', token: user.legacy_token }, 25000) as unknown as { success: boolean; profile: AccountProfile };
 assert(result.success && result.profile.works.some(work => work.id === data.submissionId), 'This submission does not belong to your account.', 403);
 assert(!getPublishedSummary(data.submissionId), 'This piece is already published.', 409);
 const previous = await statement(env.DB!, 'SELECT id FROM pieces WHERE submission_id=? AND owner_id=?', data.submissionId, user.id).first<{ id: string }>();
 if (previous) { await distributeNewPiece(env.DB!, previous.id); return json({ saved: true, id: previous.id }); }
 const issue = { id: await ensureReviewRound(env.DB!) };
 const pieceId = id();
 await env.DB!.batch([
  statement(env.DB!, 'INSERT INTO pieces(id,issue_id,owner_id,submission_id,review_title,review_text,public_title,public_text,cover_url,language,genre,consent_at,moderation,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)', pieceId, issue.id, user.id, data.submissionId, data.title.trim(), data.text.trim(), data.title.trim(), data.text.trim(), data.cover, data.language, data.genre, Date.now(), 'approved', Date.now()),
  statement(env.DB!, 'INSERT INTO audit(id,action,actor,target,created_at) VALUES(?,?,?,?,?)', id(), 'anonymous-preview-consent', user.id, pieceId, Date.now()),
 ]);
 await distributeNewPiece(env.DB!, pieceId);
 return json({ saved: true, id: pieceId });
}
