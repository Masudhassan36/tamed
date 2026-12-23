import { rows, statement, type Database } from './community-db';
import { issueForDecision, scheduleNotification } from './editorial-calendar';
import {withdrawnArticleIds} from '../src/lib/publication-policy';

/** One captured editor ballot of 7–10 qualifies a complete, consented manuscript.
 * Community votes, self-votes, withdrawn/rejected work and incomplete copies do not.
 * Existing release dates are never moved by later votes or maintenance retries.
 */
export async function scheduleEditorRatings(db: Database, now = Date.now(), pieceId?: string) {
 const pieces = await rows<{id:string;source:string;title:string;actor:string}>(db, `SELECT p.id,p.submission_id AS source,p.public_title AS title,
  (SELECT r.user_id FROM reviews r JOIN ballot_roles b ON b.kind='piece' AND b.article_id=r.piece_id AND b.user_id=r.user_id WHERE r.piece_id=p.id AND b.editor=1 AND r.rating>6 AND r.user_id!=p.owner_id ORDER BY r.created_at,r.user_id LIMIT 1) AS actor
  FROM pieces p WHERE p.status='pending' AND p.moderation='approved' AND p.consent_at>0 AND length(trim(p.public_text))>=30 AND p.public_text!='Awaiting editorial preparation.' AND length(p.cover_url)>0
  AND p.submission_id NOT IN(SELECT value FROM json_each(?)) AND (? IS NULL OR p.id=?) AND NOT EXISTS(SELECT 1 FROM editor_decisions d WHERE d.piece_id=p.id)
  AND EXISTS(SELECT 1 FROM reviews r JOIN ballot_roles b ON b.kind='piece' AND b.article_id=r.piece_id AND b.user_id=r.user_id WHERE r.piece_id=p.id AND b.editor=1 AND r.rating>6 AND r.user_id!=p.owner_id)
  ORDER BY p.created_at,p.id LIMIT 5`,JSON.stringify([...withdrawnArticleIds]),pieceId??null,pieceId??null);
 if(!pieces.length)return null;
 const issue=await issueForDecision(db,now);
 let scheduled:{releaseAt:number;issueNumber:number}|null=null;
 for(const piece of pieces){
  // The decision insert is the lease: every subsequent write is conditional on
  // this exact decision, so two voters cannot create different release dates.
  await db.batch([
   statement(db,`INSERT OR IGNORE INTO editor_decisions(piece_id,actor,decision,note,decided_at) VALUES(?,?,'schedule','Automatically scheduled: an editor awarded 7 or more.',?)`,piece.id,piece.actor,now),
   statement(db,`INSERT OR IGNORE INTO editor_releases(piece_id,release_at,issue_number,scheduled_at) SELECT ?,?,?,? WHERE EXISTS(SELECT 1 FROM editor_decisions WHERE piece_id=? AND decision='schedule' AND decided_at=?)`,piece.id,issue.releaseAt,issue.issueNumber,now,piece.id,now),
   statement(db,`DELETE FROM editor_holds WHERE piece_id=? AND EXISTS(SELECT 1 FROM editor_releases WHERE piece_id=?)`,piece.id,piece.id),
  ]);
  const release=await statement(db,`SELECT release_at AS releaseAt,issue_number AS issueNumber FROM editor_releases WHERE piece_id=?`,piece.id).first<{releaseAt:number;issueNumber:number}>();
  if(release){scheduled=release;await db.batch([scheduleNotification(db,piece,release,now)]);}
 }
 return scheduled;
}
