import { rows, type Database } from './community-db';

/** Bulletin publications are shared with every signed-in account. Deriving one
 * stable notification from each publication avoids per-user fan-out and retries.
 * Each account's existing last-read timestamp still controls its unread badge.
 */
export async function bulletinNotifications(db: Database) {
 const publications = await rows<{id:string;type:'poll'|'announcement';title:string;text:string;created_at:number}>(db, `
  SELECT 'bulletin:announcement:'||id AS id,'announcement' AS type,title,body AS text,created_at FROM (SELECT * FROM writer_announcements ORDER BY created_at DESC LIMIT 30)
  UNION ALL
  SELECT 'bulletin:poll:'||id,'poll',question,CASE WHEN closed_at IS NULL THEN 'A new poll is open. Share your vote.' ELSE 'This poll has closed. View its results.' END,created_at FROM (SELECT * FROM writer_polls ORDER BY created_at DESC LIMIT 30)
  ORDER BY created_at DESC,id`);
 return publications.map(({created_at,...item})=>({...item,articleId:'',createdAt:new Date(created_at).toISOString(),href:'/account#'+(item.type==='poll'?'poll-':'announcement-')+item.id.slice(item.id.lastIndexOf(':')+1)}));
}
