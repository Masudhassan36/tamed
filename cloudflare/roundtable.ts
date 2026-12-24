import {withdrawnArticleIds} from '../src/lib/publication-policy';
import { publishedFeedback } from './published-feedback';
import {scheduleEditorRatings} from './editor-rating-schedule';
import {articleThreads} from './discussion-replies';
import {backfillReleaseDates} from './editorial-calendar';
import {feedbackNotification} from './writer-notifications';
import { publishedCards } from './published-cards';
import { isEditorId } from '../src/lib/editor-role';
import { ballotRole, editorSql } from './ballot-role';
import { assert, json, rows, statement, type Database, type User } from './community-db';
import { getHistoricalRatings } from '@/lib/writer-catalog';
import { zoharaAuthor, zoharaFormerAlias } from '../src/lib/author-ranking';
import { ensureCommunitySchema } from './community-schema';
export const REVIEW_QUEUE_SIZE = 5;
const ROTATION_MS = 15 * 60000;
const sqlUuid = `lower(hex(randomblob(4)))||'-'||lower(hex(randomblob(2)))||'-4'||substr(lower(hex(randomblob(2))),2)||'-a'||substr(lower(hex(randomblob(2))),2)||'-'||lower(hex(randomblob(6)))`;
type Piece = { id: string; issue_id: string; owner_id: string; status: string; moderation: string };
export async function ensureReviewRound(db: Database, now = Date.now()) {
 const week = 7 * 86400000, starts = Math.floor((now - 21600000) / week) * week + 21600000;
 const issueId = 'round-' + new Date(starts).toISOString().slice(0, 10);
 await statement(db, 'INSERT OR IGNORE INTO issues(id,title,starts_at,ends_at,snapshot_ready) VALUES(?,?,?,?,1)', issueId, 'Roundtable � ' + new Date(starts).toISOString().slice(0, 10), starts, starts + week).run();
 return issueId;
}
export function scoreStatements(db: Database, pieceId: string) {
 return [statement(db,`UPDATE pieces SET score=(SELECT SUM(r.rating*r.weight)*1.0/SUM(r.weight) FROM reviews r LEFT JOIN ballot_roles b ON b.kind='piece' AND b.article_id=r.piece_id AND b.user_id=r.user_id WHERE r.piece_id=pieces.id AND COALESCE(b.editor,0)=0),review_count=(SELECT COUNT(*) FROM reviews r LEFT JOIN ballot_roles b ON b.kind='piece' AND b.article_id=r.piece_id AND b.user_id=r.user_id WHERE r.piece_id=pieces.id AND COALESCE(b.editor,0)=0) WHERE id=?`,pieceId)];
}
/** Latest Thursday noon in Bangladesh. Votes after this cutoff wait for next week. */
export function publicationBoundary(now=Date.now()){const week=7*86400000;return Math.floor((now-21600000)/week)*week+21600000;}
export async function releaseReadyPieces(db: Database, now=Date.now()) {
 await scheduleEditorRatings(db,now);
 await backfillReleaseDates(db);
 const cutoff=publicationBoundary(now);
 await db.batch([
  statement(db,`UPDATE pieces SET score=(SELECT SUM(r.rating*r.weight)*1.0/SUM(r.weight) FROM reviews r LEFT JOIN ballot_roles b ON b.kind='piece' AND b.article_id=r.piece_id AND b.user_id=r.user_id WHERE r.piece_id=pieces.id AND COALESCE(b.editor,0)=0),review_count=(SELECT COUNT(*) FROM reviews r LEFT JOIN ballot_roles b ON b.kind='piece' AND b.article_id=r.piece_id AND b.user_id=r.user_id WHERE r.piece_id=pieces.id AND COALESCE(b.editor,0)=0),status='accepted',published_at=?,published_byline=COALESCE(published_byline,(SELECT pen_name FROM users WHERE id=pieces.owner_id)) WHERE status='pending' AND moderation='approved' AND consent_at>0 AND consent_at<=? AND EXISTS(SELECT 1 FROM editor_decisions d WHERE d.piece_id=pieces.id AND d.decision='schedule' AND d.decided_at<=? AND EXISTS(SELECT 1 FROM editor_releases er WHERE er.piece_id=pieces.id AND er.release_at<=?))`,now,cutoff,cutoff,cutoff),
  statement(db,`INSERT OR IGNORE INTO article_owners(article_id,user_id) SELECT id,owner_id FROM pieces WHERE status='accepted' AND published_at=?`,now),
  statement(db,`INSERT OR IGNORE INTO activity(id,owner_id,article_id,type,text,created_at) SELECT 'published:'||id,owner_id,id,'publication','Your piece was selected by an editor and is now published.',? FROM pieces WHERE status='accepted' AND published_at=?`,new Date(now).toISOString(),now),
 ]);
}
export async function updateRankings(db: Database) {
 await ensureCommunitySchema(db);
 const historical=JSON.stringify(getHistoricalRatings().filter(piece=>piece.rating!==null&&piece.writerKey));
 await db.batch([
  statement(db,`INSERT INTO writer_rankings(writer_key,name,legacy_points,legacy_total,legacy_count,points)
   SELECT json_extract(value,'$.writerKey'),json_extract(value,'$.writerKey'),SUM(json_extract(value,'$.rating')),SUM(json_extract(value,'$.rating')),COUNT(*),0 FROM json_each(?) GROUP BY json_extract(value,'$.writerKey')
   ON CONFLICT(writer_key) DO UPDATE SET legacy_points=excluded.legacy_points,legacy_total=excluded.legacy_total,legacy_count=excluded.legacy_count WHERE legacy_total IS NOT excluded.legacy_total OR legacy_count IS NOT excluded.legacy_count OR legacy_points IS NOT excluded.legacy_points`,historical),
  statement(db,`WITH historical AS (SELECT json_extract(value,'$.writerKey') AS writer_key,SUM(json_extract(value,'$.rating')) AS total,COUNT(*) AS count FROM json_each(?) GROUP BY writer_key)
   UPDATE writer_rankings SET legacy_points=COALESCE((SELECT total FROM historical h WHERE h.writer_key=writer_rankings.writer_key),0),legacy_total=COALESCE((SELECT total FROM historical h WHERE h.writer_key=writer_rankings.writer_key),0),legacy_count=0 WHERE NOT EXISTS(SELECT 1 FROM historical h WHERE h.writer_key=writer_rankings.writer_key) AND (legacy_total!=0 OR legacy_points!=0 OR legacy_count!=0)`,historical),
  // The editor confirmed that both public names belong to the same author. Reattribute
  // existing archive ballots, retaining their IDs, values, weights and feedback.
  statement(db,'UPDATE archive_ratings SET writer_key=? WHERE writer_key=?',zoharaAuthor,zoharaFormerAlias),
  // If the former alias held the verified account linkage, transfer it only when
  // the canonical row is unclaimed and private article ownership proves the identity.
  statement(db,`UPDATE writer_rankings SET user_id=NULL WHERE writer_key=? AND user_id IS NOT NULL
   AND user_id=(SELECT user_id FROM article_owners WHERE article_id='TMD-20261216-072213-8318')
   AND EXISTS(SELECT 1 FROM writer_rankings WHERE writer_key=? AND user_id IS NULL)`,zoharaFormerAlias,zoharaAuthor),
  statement(db,`UPDATE writer_rankings SET user_id=(SELECT user_id FROM article_owners WHERE article_id='TMD-20261216-072213-8318')
   WHERE writer_key=? AND user_id IS NULL AND EXISTS(SELECT 1 FROM article_owners a WHERE a.article_id='TMD-20261216-072213-8318'
   AND NOT EXISTS(SELECT 1 FROM writer_rankings w WHERE w.user_id=a.user_id))`,zoharaAuthor),
  db.prepare(`WITH votes AS (
   SELECT w.writer_key,r.rating,r.weight FROM writer_rankings w JOIN pieces p ON p.owner_id=w.user_id AND p.status='accepted' AND p.moderation='approved' JOIN reviews r ON r.piece_id=p.id
   UNION ALL SELECT writer_key,rating,weight FROM archive_ratings WHERE writer_key IS NOT NULL
  ), totals AS (SELECT w.writer_key,w.legacy_total+COALESCE(SUM(v.rating*v.weight),0) AS total,(w.legacy_total+COALESCE(SUM(v.rating*v.weight),0))*1.0/NULLIF(w.legacy_count+COALESCE(SUM(v.weight),0),0) AS mean FROM writer_rankings w LEFT JOIN votes v ON v.writer_key=w.writer_key GROUP BY w.writer_key)
  UPDATE writer_rankings SET points=(SELECT total FROM totals WHERE totals.writer_key=writer_rankings.writer_key),average=(SELECT mean FROM totals WHERE totals.writer_key=writer_rankings.writer_key) WHERE points IS NOT (SELECT total FROM totals WHERE totals.writer_key=writer_rankings.writer_key) OR average IS NOT (SELECT mean FROM totals WHERE totals.writer_key=writer_rankings.writer_key)`),
  db.prepare(`WITH ranked AS (SELECT writer_key,ROW_NUMBER() OVER(ORDER BY points DESC,writer_key) AS position,COUNT(*) OVER() AS total FROM writer_rankings WHERE average IS NOT NULL)
  UPDATE writer_rankings SET rank=(SELECT position FROM ranked WHERE ranked.writer_key=writer_rankings.writer_key),untamed=COALESCE((SELECT position<=CAST((total+9)/10 AS INTEGER) FROM ranked WHERE ranked.writer_key=writer_rankings.writer_key),0)
  WHERE rank IS NOT (SELECT position FROM ranked WHERE ranked.writer_key=writer_rankings.writer_key) OR untamed IS NOT COALESCE((SELECT position<=CAST((total+9)/10 AS INTEGER) FROM ranked WHERE ranked.writer_key=writer_rankings.writer_key),0)`),
  db.prepare(`UPDATE users SET rank=(SELECT rank FROM writer_rankings w WHERE w.user_id=users.id),rank_points=COALESCE((SELECT points FROM writer_rankings w WHERE w.user_id=users.id),0),untamed=COALESCE((SELECT untamed FROM writer_rankings w WHERE w.user_id=users.id),0) WHERE rank IS NOT (SELECT rank FROM writer_rankings w WHERE w.user_id=users.id) OR rank_points IS NOT COALESCE((SELECT points FROM writer_rankings w WHERE w.user_id=users.id),0) OR untamed IS NOT COALESCE((SELECT untamed FROM writer_rankings w WHERE w.user_id=users.id),0)`),
 ]);
}
function refillStatement(db: Database, issueId: string, now: number, userId?: string, pieceId?: string) {
 // All selections exclude self/reviewed/conflicting work. A reciprocal assignment
 // is no longer a hard exclusion: two active writers must be able to review each other.
 return statement(db, `WITH candidates AS (
  SELECT u.id AS reviewer,p.id AS piece_id,u.untamed,
   MAX(0,5-(SELECT COUNT(*) FROM assignments a JOIN pieces q ON q.id=a.piece_id WHERE a.reviewer_id=u.id AND a.extra=0 AND q.status='pending' AND q.moderation!='held' AND NOT EXISTS(SELECT 1 FROM reviews r WHERE r.piece_id=a.piece_id AND r.user_id=u.id))) AS slots,
   ROW_NUMBER() OVER(PARTITION BY u.id ORDER BY
    CASE WHEN EXISTS(SELECT 1 FROM assignments a WHERE a.piece_id=p.id AND a.reviewer_id=u.id AND a.created_at>?) THEN 1 ELSE 0 END,
    (SELECT COUNT(*) FROM reviews r WHERE r.piece_id=p.id),
    RANDOM()) AS position
  FROM users u JOIN pieces p ON p.owner_id!=u.id
  WHERE u.registration_id IS NOT NULL AND p.status='pending' AND p.moderation!='held' AND NOT EXISTS(SELECT 1 FROM editor_sources es WHERE es.piece_id=p.id) AND p.consent_at>0
   AND (? IS NULL OR u.id=?) AND (? IS NULL OR p.id=?)
   AND NOT EXISTS(SELECT 1 FROM reviews r WHERE r.piece_id=p.id AND r.user_id=u.id)
   AND NOT EXISTS(SELECT 1 FROM assignments a WHERE a.piece_id=p.id AND a.reviewer_id=u.id AND a.extra=0)
   AND NOT EXISTS(SELECT 1 FROM conflicts c WHERE (c.reviewer_id=u.id AND c.owner_id=p.owner_id) OR (c.owner_id=u.id AND c.reviewer_id=p.owner_id))
 ) INSERT INTO assignments(id,issue_id,piece_id,reviewer_id,weight,extra,created_at)
 SELECT ${sqlUuid},?,piece_id,reviewer,CASE WHEN untamed=1 THEN 2 ELSE 1 END,0,? FROM candidates WHERE position<=slots
 ON CONFLICT(piece_id,reviewer_id) DO UPDATE SET extra=0,created_at=excluded.created_at`, now-ROTATION_MS, userId??null,userId??null,pieceId??null,pieceId??null,issueId,now);
}
export async function distributeNewPiece(db: Database, pieceId: string) {
 await db.batch([refillStatement(db, await ensureReviewRound(db), Date.now(), undefined, pieceId)]);
}
export async function assign(db: Database, user: User, shuffle = false) {
 assert(user.registration_id, 'Your BCWO membership is required.', 403);
 const issueId = await ensureReviewRound(db), now = Date.now();
 const updates = [statement(db, `UPDATE assignments SET extra=1 WHERE reviewer_id=? AND extra=0 AND (EXISTS(SELECT 1 FROM reviews r WHERE r.piece_id=assignments.piece_id AND r.user_id=?) OR EXISTS(SELECT 1 FROM pieces p WHERE p.id=assignments.piece_id AND (p.status!='pending' OR p.moderation='held')))`, user.id,user.id)];
 // Refresh the selection, retaining the assignment IDs so an already-open reading
 // can still be rated. Only the active five rotate; submitted ballots never do.
 updates.push(statement(db, `UPDATE assignments SET extra=1,created_at=? WHERE reviewer_id=? AND extra=0 AND (?=1 OR created_at<?)`, now,user.id,shuffle?1:0,now-ROTATION_MS));
 updates.push(refillStatement(db,issueId,now,user.id));
 await db.batch(updates);
}
export async function desk(db: Database, user: User) {
 await assign(db,user);
 const assignments = await rows(db, `SELECT a.id,0 AS extra,1 AS current,p.review_title AS title,p.language,p.genre,0 AS completed FROM assignments a JOIN pieces p ON p.id=a.piece_id WHERE a.reviewer_id=? AND a.extra=0 AND p.status='pending' AND p.moderation!='held' AND NOT EXISTS(SELECT 1 FROM reviews r WHERE r.piece_id=p.id AND r.user_id=?) ORDER BY a.created_at DESC,a.id LIMIT 5`, user.id,user.id);
 const count = await statement(db,'SELECT COUNT(*) AS count FROM reviews WHERE user_id=?',user.id).first<{count:number}>();
 return {assignments,canReviewMore:true,completedCount:count?.count||0,refreshAfterSeconds:60};
}
export async function assignedPiece(db: Database, user: User, assignmentId: string) {
 const piece = await statement(db, `SELECT p.review_title AS title,p.review_text AS text,p.language,p.genre,r.rating,r.feedback,r.public_consent AS publicConsent FROM assignments a JOIN pieces p ON p.id=a.piece_id LEFT JOIN reviews r ON r.piece_id=p.id AND r.user_id=a.reviewer_id WHERE a.id=? AND a.reviewer_id=? AND p.owner_id!=? AND p.moderation!='held'`,assignmentId,user.id,user.id).first();
 assert(piece,'Review not found.',404);return json({...piece,editor:isEditorId(user.registration_id)||!!user.editor});
}
export async function rate(db: Database,user:User,data:Record<string,unknown>,publicPiece=false){
 assert(Number.isInteger(data.rating)&&Number(data.rating)>=1&&Number(data.rating)<=10,'Choose a whole-number rating from 1 to 10.');
 let piece:Piece|null,assignmentId:string|null=null;
 if(publicPiece){piece=await statement(db,"SELECT * FROM pieces WHERE id=? AND status='accepted' AND moderation='approved'",data.pieceId).first<Piece>();assert(piece,'Published writing not found.',404);}
 else{const assignment=await statement(db,'SELECT id,piece_id FROM assignments WHERE id=? AND reviewer_id=?',data.assignmentId,user.id).first<{id:string;piece_id:string}>();assert(assignment,'Review not found.',404);assignmentId=assignment.id;piece=await statement(db,"SELECT * FROM pieces WHERE id=? AND status IN('pending','accepted') AND moderation!='held'",assignment.piece_id).first<Piece>();assert(piece,'This review is no longer available.',409);}
 assert(piece.owner_id!==user.id,'You cannot rate your own writing.',403);
 const existing=await statement(db,'SELECT rating FROM reviews WHERE piece_id=? AND user_id=?',piece.id,user.id).first<{rating:number}>();
 if(existing){assert(existing.rating===data.rating,'You have already rated this piece. Each writer can rate once.',409);const issue=await scheduleEditorRatings(db,Date.now(),piece.id);return json({saved:true,alreadyRated:true,...(issue?{scheduledIssue:issue.issueNumber,scheduledFor:issue.releaseAt}:{})});}
 const feedback=typeof data.feedback==='string'?data.feedback.trim():'';
 assert(feedback.length<=40000&&(publicPiece||feedback.length>=20),'Write constructive feedback of 20-40,000 characters.');
 const now=Date.now();
 const results=await db.batch([
  statement(db,`INSERT OR IGNORE INTO reviews(piece_id,user_id,assignment_id,weight,rating,feedback,public_consent,public_approved,created_at,updated_at) SELECT ?,?, ?,CASE WHEN ${editorSql()} THEN 1 WHEN untamed=1 THEN 2 ELSE 1 END,?,?,?,?,?,? FROM users WHERE id=? AND registration_id IS NOT NULL`,piece.id,user.id,assignmentId,data.rating,feedback,data.publicConsent===true?1:0,data.shareFeedback===true&&data.publicConsent===true?1:0,now,now,user.id),
  ballotRole(db,'piece',piece.id,user.id),
  ...scoreStatements(db,piece.id),
 ]);
 if(!(results[0] as {meta:{changes:number}}).meta.changes){const saved=await statement(db,'SELECT rating FROM reviews WHERE piece_id=? AND user_id=?',piece.id,user.id).first<{rating:number}>();assert(saved?.rating===data.rating,'You have already rated this piece. Each writer can rate once.',409);}
 const metadata=await statement(db,'SELECT submission_id AS source,public_title AS title FROM pieces WHERE id=?',piece.id).first<{source:string;title:string}>();if(metadata&&feedback)await feedbackNotification(db,{...metadata,id:piece.id,owner:piece.owner_id},user,feedback,'feedback:piece:'+piece.id+':'+user.id);
 const issue=await scheduleEditorRatings(db,now,piece.id);
 await updateRankings(db);
 await assign(db,user);
 return json({saved:true,...(issue?{scheduledIssue:issue.issueNumber,scheduledFor:issue.releaseAt}:{})});
}
export async function authorStats(db:Database,user:User,pieceId:string){
 const piece=await statement(db,`SELECT score,review_count,status,(SELECT AVG(r.rating) FROM reviews r JOIN ballot_roles b ON b.kind='piece' AND b.article_id=r.piece_id AND b.user_id=r.user_id WHERE r.piece_id=pieces.id AND b.editor=1) AS editorialScore,(SELECT COUNT(*) FROM reviews r JOIN ballot_roles b ON b.kind='piece' AND b.article_id=r.piece_id AND b.user_id=r.user_id WHERE r.piece_id=pieces.id AND b.editor=1) AS editorialCount FROM pieces WHERE id=? AND owner_id=?`,pieceId,user.id).first();assert(piece,'Writing not found.',404);
 const feedback=await rows<{root:string;feedback:string;rating:number|null;created_at:number}>(db,`SELECT 'feedback:piece:'||piece_id||':'||user_id AS root,feedback,rating,created_at FROM reviews WHERE piece_id=? AND LENGTH(feedback)>0 UNION ALL SELECT 'feedback:editor:'||f.piece_id||':'||f.user_id,f.text AS feedback,r.rating,f.created_at FROM editor_feedback f LEFT JOIN reviews r ON r.piece_id=f.piece_id AND r.user_id=f.user_id WHERE f.piece_id=? ORDER BY created_at`,pieceId,pieceId);
 const threads=await articleThreads(db,pieceId,feedback.map(review=>review.root));
 return json({...piece,distribution:await rows(db,`SELECT r.rating,COUNT(*) AS count FROM reviews r LEFT JOIN ballot_roles b ON b.kind='piece' AND b.article_id=r.piece_id AND b.user_id=r.user_id WHERE r.piece_id=? AND COALESCE(b.editor,0)=0 GROUP BY r.rating ORDER BY r.rating`,pieceId),feedback:feedback.map(({root,...review})=>({...review,threadId:threads.get(root)}))});
}
export async function publicPieces(db:Database,pieceId?:string){
 if(pieceId){const piece=await statement(db,`SELECT id,submission_id AS source,public_title AS title,public_text AS text,cover_url AS cover,language,genre,score,review_count AS count,published_byline AS byline,published_at AS publishedAt,(SELECT AVG(r.rating) FROM reviews r JOIN ballot_roles b ON b.kind='piece' AND b.article_id=r.piece_id AND b.user_id=r.user_id WHERE r.piece_id=pieces.id AND b.editor=1) AS editorialScore,(SELECT COUNT(*) FROM reviews r JOIN ballot_roles b ON b.kind='piece' AND b.article_id=r.piece_id AND b.user_id=r.user_id WHERE r.piece_id=pieces.id AND b.editor=1) AS editorialCount FROM pieces WHERE id=? AND status='accepted' AND moderation='approved'`,pieceId).first<{source:string}>();assert(piece&&!withdrawnArticleIds.has(piece.source),'Writing not found.',404);const reviews=await publishedFeedback(db,pieceId);const card=(await publishedCards(db)).find(item=>item.id===pieceId);return json({...piece,...card,reviews});}
 return json({pieces:await publishedCards(db)});
}
