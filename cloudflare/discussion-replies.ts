import {withdrawnArticleIds} from '../src/lib/publication-policy';
import { getPublishedSummary } from '@/lib/writer-catalog';
import { callSubmissionScript } from '../src/lib/submission-service';
import { assert, id, json, rows, statement, type CommunityEnv, type Database, type User } from './community-db';

export async function discussionThread(db: Database, root: string, article: string) {
 const existing = await statement(db, 'SELECT id FROM discussion_threads WHERE root_id=? AND article_id=?', root, article).first<{id:string}>();
 if (existing) return existing.id;
 await statement(db, 'INSERT OR IGNORE INTO discussion_threads(id,root_id,article_id) VALUES(?,?,?)', id(), root, article).run();
 return (await statement(db, 'SELECT id FROM discussion_threads WHERE root_id=? AND article_id=?', root, article).first<{id:string}>())!.id;
}

/** One read for an existing article, rather than a query per public comment. */
export async function articleThreads(db: Database, article: string, roots: string[]) {
 const read = async () => new Map((await rows<{id:string;root_id:string}>(db,'SELECT id,root_id FROM discussion_threads WHERE article_id=?',article)).map(item=>[item.root_id,item.id]));
 const existing = await read(), missing = [...new Set(roots)].filter(root=>!existing.has(root));
 if (!missing.length) return existing;
 for(let index=0;index<missing.length;index+=40)await db.batch(missing.slice(index,index+40).map(root=>statement(db,'INSERT OR IGNORE INTO discussion_threads(id,root_id,article_id) VALUES(?,?,?)',id(),root,article)));
 return read();
}

export async function notificationThreads(db:Database, items:{id:string;articleId:string}[]) {
 if(!items.length)return new Map<string,string>();
 const refs=JSON.stringify(items.map(item=>[item.id,item.articleId]));
 const read=async()=>new Map((await rows<{id:string;root_id:string}>(db,`SELECT t.id,t.root_id FROM discussion_threads t JOIN json_each(?) j ON t.root_id=json_extract(j.value,'$[0]') AND t.article_id=json_extract(j.value,'$[1]')`,refs)).map(item=>[item.root_id,item.id]));
 const existing=await read(), missing=items.filter(item=>!existing.has(item.id));
 if(!missing.length)return existing;
 for(let index=0;index<missing.length;index+=40)await db.batch(missing.slice(index,index+40).map(item=>statement(db,'INSERT OR IGNORE INTO discussion_threads(id,root_id,article_id) VALUES(?,?,?)',id(),item.id,item.articleId)));
 return read();
}

type Root = { actor: string; text: string; shared: number; title: string; owner: string; published: number };
async function rootFor(env: CommunityEnv, thread: {root_id:string;article_id:string}): Promise<Root> {
 const db = env.DB!, article = thread.article_id;
 const piece = await statement(db, `SELECT submission_id AS source,public_title AS title,COALESCE((SELECT user_id FROM source_owners WHERE source_id=pieces.submission_id),owner_id) AS owner,CASE WHEN status='accepted' AND moderation='approved' THEN 1 ELSE 0 END AS published FROM pieces WHERE id=?`, article).first<{source:string;title:string;owner:string;published:number}>();
 assert(!piece||!withdrawnArticleIds.has(piece.source),'Conversation not found.',404);
 if(piece && getPublishedSummary(piece.source))piece.published=1;
 const archived = getPublishedSummary(article);
 const ownership = archived && await statement(db, 'SELECT user_id FROM source_owners WHERE source_id=? UNION SELECT user_id FROM article_owners WHERE article_id=? LIMIT 1', article, article).first<{user_id:string}>();
 const metadata = piece || (archived ? {title:archived.title,owner:ownership?.user_id||'',published:1} : null);
 assert(metadata, 'Conversation not found.', 404);
 const deleted = await statement(db, "SELECT id FROM sheet_records WHERE id=? AND state='deleted'", thread.root_id).first();
 assert(!deleted, 'This feedback or comment was removed.', 404);
 const root = await statement(db, `SELECT user_id AS actor,text,1 AS shared FROM comments WHERE article_id=? AND 'comment:'||id=?
 UNION ALL SELECT user_id,feedback,public_consent*public_approved FROM reviews WHERE piece_id=? AND 'feedback:piece:'||piece_id||':'||user_id=?
 UNION ALL SELECT user_id,text,public_consent FROM editor_feedback WHERE piece_id=? AND 'feedback:editor:'||piece_id||':'||user_id=?
 UNION ALL SELECT user_id,text,public_consent*approved FROM rating_feedback WHERE article_id=? AND 'feedback:archive:'||article_id||':'||user_id=?`, article,thread.root_id,article,thread.root_id,article,thread.root_id,article,thread.root_id).first<{actor:string;text:string;shared:number}>();
 if (root) { assert(root.text.trim(), 'This feedback or comment was removed.', 404); return {...root,...metadata}; }
 // Older comments remain in Sheets. Recheck the source so removals also hide replies.
 if (archived && thread.root_id.startsWith('legacy-comment:')) {
  assert(env.GOOGLE_SCRIPT_URL, 'Comments are temporarily unavailable.', 503);
  const result = await callSubmissionScript(env.GOOGLE_SCRIPT_URL, {action:'listComments',articleId:article}, 12000);
  assert(result.success && Array.isArray(result.comments), 'Comments are temporarily unavailable.', 503);
  const comment = result.comments.find(item => 'legacy-comment:'+item.id === thread.root_id);
  assert(comment, 'This comment was removed.', 404);
  return {actor:'',text:comment.text,shared:1,...metadata};
 }
 assert(false, 'Conversation not found.', 404);
}

export async function discussionReplies(env: CommunityEnv, user: User | null, url: URL, data?: Record<string,unknown>) {
 const db = env.DB!, threadId = data?.threadId ?? url.searchParams.get('id');
 assert(typeof threadId === 'string' && threadId.length <= 80, 'Choose a conversation.');
 const thread = await statement(db, 'SELECT id,root_id,article_id FROM discussion_threads WHERE id=?', threadId).first<{id:string;root_id:string;article_id:string}>();
 assert(thread, 'Conversation not found.', 404);
 const root = await rootFor(env, thread), publicThread = !!root.shared && !!root.published;
 const participant=!!user && (user.id===root.actor || user.id===root.owner);
 assert(publicThread || participant, 'This conversation is private.', user ? 403 : 401);
 if (data) {
  assert(user, 'Sign in to reply.', 401);
  assert(typeof data.text==='string' && data.text.trim().length>0 && data.text.trim().length<=40000, 'Write a reply of up to 40,000 characters.');
  const parent = typeof data.parentId==='string' ? data.parentId : null;
  let privateReply=!publicThread;
  if (parent) {
   const previous=await statement(db, "SELECT private FROM discussion_replies WHERE id=? AND thread_id=? AND text!=''",parent,threadId).first<{private:number}>();
   assert(previous && (!previous.private || participant), 'Reply not found.', 404);
   privateReply=privateReply||!!previous.private;
  }
  assert(!await statement(db, 'SELECT id FROM discussion_replies WHERE user_id=? AND created_at>? LIMIT 1', user.id, new Date(Date.now()-10000).toISOString()).first(), 'Wait a moment before replying again.', 429);
  const replyId=id(), createdAt=new Date().toISOString(), text=data.text.trim();
  await db.batch([
   statement(db, 'INSERT INTO discussion_replies(id,thread_id,user_id,parent_id,private,text,created_at) VALUES(?,?,?,?,?,?,?)', replyId,threadId,user.id,parent,privateReply?1:0,text,createdAt),
   statement(db, `INSERT OR IGNORE INTO reply_notifications(id,user_id,thread_id,article_id,title,text,created_at)
    SELECT ?,recipient,?,?,?,?,? FROM (SELECT ? AS recipient UNION SELECT ? UNION SELECT user_id FROM discussion_replies WHERE thread_id=?)
    WHERE recipient!='' AND recipient!=? AND (?=1 OR recipient IN (?,?))`, replyId,threadId,thread.article_id,root.title,'New reply on “'+root.title+'”: '+text,createdAt,root.actor,root.owner,threadId,user.id,privateReply?0:1,root.actor,root.owner),
  ]);
 }
 // Private review threads never expose names, IDs, or public badges, even after
 // publication unless the original reviewer explicitly shared their feedback.
 const replies = await rows<{id:string;parentId:string|null;private:number;firstName:string;text:string;createdAt:string;mine:number}>(db, `SELECT r.id,r.parent_id AS parentId,r.private,CASE WHEN ?=1 AND r.private=0 THEN u.pen_name WHEN r.user_id=? THEN 'Writer' ELSE 'Reviewer' END AS firstName,r.text,r.created_at AS createdAt,CASE WHEN r.user_id=? THEN 1 ELSE 0 END AS mine FROM discussion_replies r JOIN users u ON u.id=r.user_id WHERE r.thread_id=? AND r.text!='' AND (r.private=0 OR ?=1) ORDER BY r.created_at,r.id`,publicThread?1:0,root.owner,user?.id||'',threadId,participant?1:0);
 return json({threadId,private:!publicThread,rootText:root.text,replies,signedIn:!!user},data?201:200);
}

export async function replyNotifications(db: Database, user: User) {
 return rows(db, `SELECT 'reply:'||n.id AS id,n.article_id AS articleId,n.title,'reply' AS type,n.text,n.created_at AS createdAt,n.thread_id AS threadId,'/account#notifications' AS href FROM reply_notifications n JOIN discussion_threads t ON t.id=n.thread_id WHERE n.user_id=? AND NOT EXISTS(SELECT 1 FROM sheet_records m WHERE m.state='deleted' AND (m.id=t.root_id OR m.id='comment:reply:'||n.id)) ORDER BY n.created_at DESC LIMIT 100`, user.id);
}
