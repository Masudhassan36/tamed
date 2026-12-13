import { isEditorId } from '../src/lib/editor-role';
import { getArticleBySlug } from '@/lib/articles';
import { getPublishedSummary } from '@/lib/writer-catalog';
import { callSubmissionScript } from '../src/lib/submission-service';
import { currentUser } from './community-auth';
import { assert, json, rows, statement, type CommunityEnv, type Database, type User } from './community-db';
import { ballotRole,editorSql } from './ballot-role';
import { archiveScores } from './archive-scores';
import { updateRankings } from './roundtable';

export async function archiveRatings(env: CommunityEnv, url: URL) {
 const slug = url.searchParams.get('slug');
 if (!slug) return json({ pieces: await archiveScores(env.DB!) });
 const article = getArticleBySlug(slug); assert(article, 'Writing not found.', 404);
 const user = await currentUser(env, false);
 const own = user ? await statement(env.DB!, 'SELECT rating FROM archive_ratings WHERE article_id=? AND user_id=?', article.id, user.id).first<{rating:number}>() : null;
 const score=(await archiveScores(env.DB!)).find(piece=>piece.id===article.id);
 return json({ ...score, rating: own?.rating ?? null, registered: !!user?.registration_id,editor:isEditorId(user?.registration_id)||!!user?.editor });
}
export async function rateArchive(env: CommunityEnv, user: User, data: Record<string, unknown>) {
 assert(typeof data.slug === 'string', 'Writing not found.', 404);
 const article = getArticleBySlug(data.slug), db = env.DB!;
 assert(article, 'Writing not found.', 404);
 const summary = getPublishedSummary(article.id); assert(summary, 'Writing not found.', 404);
 assert(Number.isInteger(data.rating) && Number(data.rating)>=1 && Number(data.rating)<=10, 'Choose a whole-number rating from 1 to 10.');
 const owner = await statement(db, 'SELECT user_id FROM article_owners WHERE article_id=?', article.id).first<{user_id:string}>();
 assert(owner?.user_id !== user.id, 'You cannot rate your own writing.', 403);
 // Establish ownership through the private registration backend, never a pen name.
 if (!owner) {
  assert(user.legacy_token && env.GOOGLE_SCRIPT_URL, 'Reconnect your BCWO registration before rating.', 503);
  const result = await callSubmissionScript(env.GOOGLE_SCRIPT_URL, {action:'accountProfile',token:user.legacy_token},25000) as unknown as {success:boolean;profile?:{works:{id:string}[]}};
  assert(result.success && result.profile, 'Your registration could not be checked. Try again.',503);
  assert(!result.profile.works.some(work=>work.id===article.id),'You cannot rate your own writing.',403);
 }
 const previous = await statement(db,'SELECT rating FROM archive_ratings WHERE article_id=? AND user_id=?',article.id,user.id).first<{rating:number}>();
 if (previous) { assert(previous.rating===data.rating,'You have already rated this piece. Each writer can rate once.',409); return json({saved:true,alreadyRated:true}); }
 const writerKey = summary.rank?.name ?? null;
 if (writerKey) await statement(db,'INSERT OR IGNORE INTO writer_rankings(writer_key,name,legacy_points,legacy_total,legacy_count,points) VALUES(?,?,0,0,0,0)',writerKey,summary.byline||writerKey).run();
 await db.batch([statement(db,`INSERT OR IGNORE INTO archive_ratings(article_id,user_id,writer_key,slug,title,rating,weight,created_at) SELECT ?,?,?,?,?,?,CASE WHEN ${editorSql()} THEN 1 WHEN untamed=1 THEN 2 ELSE 1 END,? FROM users WHERE id=? AND registration_id IS NOT NULL`,article.id,user.id,writerKey,data.slug,summary.title,data.rating,Date.now(),user.id),ballotRole(db,'archive',article.id,user.id)]);
 const saved=await statement(db,'SELECT rating FROM archive_ratings WHERE article_id=? AND user_id=?',article.id,user.id).first<{rating:number}>();
 assert(saved?.rating===data.rating,'You have already rated this piece. Each writer can rate once.',409);
 await updateRankings(db); return json({saved:true});
}
export async function topRated(db: Database) {
 const current=await rows<{id:string;title:string;byline:string|null;href:string;score:number;count:number;points:number;editorialScore:number|null;editorialCount:number}>(db,`SELECT id,public_title AS title,published_byline AS byline,'/read?id='||id AS href,score,review_count AS count,(SELECT SUM(rating*weight) FROM reviews WHERE piece_id=pieces.id) AS points,(SELECT AVG(r.rating) FROM reviews r JOIN ballot_roles b ON b.kind='piece' AND b.article_id=r.piece_id AND b.user_id=r.user_id WHERE r.piece_id=pieces.id AND b.editor=1) AS editorialScore,(SELECT COUNT(*) FROM reviews r JOIN ballot_roles b ON b.kind='piece' AND b.article_id=r.piece_id AND b.user_id=r.user_id WHERE r.piece_id=pieces.id AND b.editor=1) AS editorialCount FROM pieces WHERE status='accepted' AND moderation='approved'`);
 return json({pieces:[...current,...(await archiveScores(db)).filter(piece=>piece.score!==null||piece.editorialScore!==null)].sort((a,b)=>b.points-a.points||a.id.localeCompare(b.id)).slice(0,100)});
}
