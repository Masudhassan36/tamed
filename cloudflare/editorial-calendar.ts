import { getHistoricalRatings } from '@/lib/writer-catalog';
import { assert,rows,statement,type Database } from './community-db';
const WEEK=604800000;
export const thursdayBoundary=(now:number)=>Math.floor((now-21600000)/WEEK)*WEEK+21600000;
export async function issueForDecision(db:Database,now=Date.now()){
 const releaseAt=thursdayBoundary(now)+WEEK;
 let issue=await statement(db,'SELECT release_at AS releaseAt,issue_number AS issueNumber FROM publication_calendar WHERE release_at=?',releaseAt).first<{releaseAt:number;issueNumber:number}>();
 if(!issue){const anchor=await statement(db,'SELECT release_at,issue_number FROM publication_calendar ORDER BY release_at LIMIT 1').first<{release_at:number;issue_number:number}>();const number=anchor?anchor.issue_number+Math.round((releaseAt-anchor.release_at)/WEEK):Math.max(0,...getHistoricalRatings().map(piece=>piece.issue||0))+1;
 await statement(db,'INSERT OR IGNORE INTO publication_calendar(release_at,issue_number) VALUES(?,?)',releaseAt,number).run();issue=await statement(db,'SELECT release_at AS releaseAt,issue_number AS issueNumber FROM publication_calendar WHERE release_at=?',releaseAt).first<{releaseAt:number;issueNumber:number}>();}
 assert(issue,'The next issue could not be prepared. Please retry.',503);return issue;
}
export function scheduleNotification(db:Database,piece:{id:string;source:string;title:string},issue:{issueNumber:number;releaseAt:number},createdAt=Date.now()){
 return statement(db,`INSERT INTO writer_notifications(id,source_id,article_id,title,type,text,created_at) VALUES(?,?,?,?,'schedule',?,?) ON CONFLICT(id) DO UPDATE SET text=excluded.text,created_at=excluded.created_at`,
 'schedule:'+piece.id,piece.source,piece.id,piece.title,'Your “'+piece.title+'” is scheduled to be published in issue '+issue.issueNumber+' on '+new Date(issue.releaseAt).toLocaleDateString('en-GB',{timeZone:'Asia/Dhaka'})+' at 12 noon Bangladesh time.',new Date(createdAt).toISOString());
}
/** Give existing queued approvals an explicit release and issue without changing their decision. */
export async function backfillReleaseDates(db:Database){const pending=await rows<{id:string;source:string;title:string;decided_at:number}>(db,`SELECT p.id,p.submission_id AS source,p.public_title AS title,d.decided_at FROM pieces p JOIN editor_decisions d ON d.piece_id=p.id WHERE p.status='pending' AND d.decision='schedule' AND NOT EXISTS(SELECT 1 FROM editor_releases r WHERE r.piece_id=p.id) ORDER BY d.decided_at LIMIT 50`);
 for(const piece of pending){const issue=await issueForDecision(db,piece.decided_at);await db.batch([statement(db,'INSERT OR IGNORE INTO editor_releases(piece_id,release_at,issue_number,scheduled_at) VALUES(?,?,?,?)',piece.id,issue.releaseAt,issue.issueNumber,piece.decided_at),scheduleNotification(db,piece,issue,piece.decided_at)]);}
}
