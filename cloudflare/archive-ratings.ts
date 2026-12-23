import {feedbackNotification} from './writer-notifications';
import { isEditorId } from '../src/lib/editor-role';
import { getArticleBySlug } from '@/lib/articles';
import { getPublishedSummary } from '@/lib/writer-catalog';
import { callSubmissionScript } from '../src/lib/submission-service';
import { currentUser } from './community-auth';
import { assert, json, statement, type CommunityEnv, type Database, type User } from './community-db';
import { publishedCards } from './published-cards';
import { editorialFirst } from '../src/lib/recommendation';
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
 const feedback=typeof data.feedback==='string'?data.feedback.trim():'';
 assert(feedback.length<=40000&&(!feedback||feedback.length>=20),'Write feedback of 20–40,000 characters.');
 const writerKey = summary.rank?.name ?? null;
 if (writerKey) await statement(db,'INSERT OR IGNORE INTO writer_rankings(writer_key,name,legacy_points,legacy_total,legacy_count,points) VALUES(?,?,0,0,0,0)',writerKey,summary.byline||writerKey).run();
 await db.batch([statement(db,`INSERT OR IGNORE INTO archive_ratings(article_id,user_id,writer_key,slug,title,rating,weight,created_at) SELECT ?,?,?,?,?,?,CASE WHEN ${editorSql()} THEN 1 WHEN untamed=1 THEN 2 ELSE 1 END,? FROM users WHERE id=? AND registration_id IS NOT NULL`,article.id,user.id,writerKey,data.slug,summary.title,data.rating,Date.now(),user.id),ballotRole(db,'archive',article.id,user.id),statement(db,'INSERT OR IGNORE INTO rating_feedback(article_id,user_id,text,public_consent,approved,created_at) VALUES(?,?,?,?,?,?)',article.id,user.id,feedback,data.shareFeedback===true?1:0,data.shareFeedback===true?1:0,Date.now())]);
 const saved=await statement(db,'SELECT rating FROM archive_ratings WHERE article_id=? AND user_id=?',article.id,user.id).first<{rating:number}>();
 assert(saved?.rating===data.rating,'You have already rated this piece. Each writer can rate once.',409);
 if(feedback)await feedbackNotification(db,{id:article.id,source:article.id,title:summary.title,owner:owner?.user_id||''},user,feedback,'feedback:archive:'+article.id+':'+user.id);
 await updateRankings(db); return json({saved:true});
}
export async function topRated(db: Database) {
 const pieces=[...await publishedCards(db),...await archiveScores(db)].filter(piece=>piece.score!==null||piece.editorialScore!==null);
 return json({pieces:pieces.sort(editorialFirst).slice(0,100)});
}
