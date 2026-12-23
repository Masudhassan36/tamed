import {withdrawnArticleIds} from '../src/lib/publication-policy';
import {feedbackNotification} from './writer-notifications';
import {articleThreads,discussionThread} from './discussion-replies';
import {getPublishedSummary} from '@/lib/writer-catalog';
import { publicRatingFeedback } from './public-feedback';
import { isEditorId } from '../src/lib/editor-role';
import { getArticleBySlug } from '@/lib/articles';
import { callSubmissionScript } from '../src/lib/submission-service';
import { assert, id, json, rows, statement, type CommunityEnv, type User } from './community-db';

export async function social(env: CommunityEnv, user: User | null, kind: 'likes' | 'comments', slug: string, data?: Record<string, unknown>) {
 const archive = getArticleBySlug(slug);
 const piece = archive ? null : await statement(env.DB!, "SELECT id,submission_id AS source FROM pieces WHERE id=? AND status='accepted' AND moderation='approved'", slug).first<{ id: string;source:string }>();
 assert(archive || (piece&&!withdrawnArticleIds.has(piece.source)), 'Published writing not found.', 404);
 const articleId = archive?.id || piece!.id, db = env.DB!;
 if (data) assert(user, 'Sign in with Google to like and comment.', 401);
 if (kind === 'likes') {
  // Preserve existing registered-writer likes in Sheets; new reader likes live in D1.
  let legacyCount = 0, legacyLiked = false;
  const legacyWriter = !!archive && !!user?.registration_id;
  if (archive) {
   assert(env.GOOGLE_SCRIPT_URL, 'Likes are temporarily unavailable.', 503);
   const result = await callSubmissionScript(env.GOOGLE_SCRIPT_URL, { action: legacyWriter ? 'accountGoogleLikes' : 'getLikes', articleId, ...(legacyWriter ? { token: user!.legacy_token, ...(data ? { liked: data.liked } : {}) } : {}) }, 12000);
   assert(result.success && Number.isInteger(result.likes), 'Likes are temporarily unavailable.', 503);
   legacyCount = result.likes!; legacyLiked = result.liked ?? false;
  }
  if (data) {
   assert(typeof data.liked === 'boolean', 'Invalid like.');
   // A reader who later registers keeps one vote: remove the migrated D1 vote.
   if (legacyWriter || !data.liked) await statement(db, 'DELETE FROM likes WHERE article_id=? AND user_id=?', articleId, user!.id).run();
   else await statement(db, 'INSERT OR IGNORE INTO likes(article_id,user_id,created_at) VALUES(?,?,?)', articleId, user!.id, new Date().toISOString()).run();
   if(data.liked)await statement(db,'INSERT OR IGNORE INTO reader_likes(user_id,article_id,created_at) VALUES(?,?,?)',user!.id,articleId,Date.now()).run();
   else await statement(db,'DELETE FROM reader_likes WHERE user_id=? AND article_id=?',user!.id,articleId).run();
   if (data.liked) await statement(db, `INSERT OR IGNORE INTO activity(id,owner_id,article_id,type,text,created_at) SELECT ?,user_id,?,'like','Someone appreciated your writing.',? FROM article_owners WHERE article_id=? AND user_id!=?`, `like:${articleId}:${user!.id}`, articleId, new Date().toISOString(), articleId, user!.id).run();
  }
  const total = await statement(db, 'SELECT COUNT(*) AS count,MAX(CASE WHEN user_id=? THEN 1 ELSE 0 END) AS liked FROM likes WHERE article_id=?', user?.id ?? '', articleId).first<{ count: number; liked: number | null }>();
  return json({ likes: legacyCount + (total?.count || 0), liked: legacyLiked || !!total?.liked });
 }
 if (data) {
  assert(typeof data.text === 'string' && data.text.trim().length > 0 && data.text.trim().length <= 40000, 'Write a comment of up to 40,000 characters.');
  const recent = await statement(db, 'SELECT id FROM comments WHERE user_id=? AND created_at>? LIMIT 1', user!.id, new Date(Date.now() - 30000).toISOString()).first();
  assert(!recent, 'Wait a moment before commenting again.', 429);
  const commentId = id(), text = data.text.trim(), createdAt = new Date().toISOString();
  await db.batch([
   statement(db, 'INSERT INTO comments(id,article_id,user_id,text,created_at) VALUES(?,?,?,?,?)', commentId, articleId, user!.id, text, createdAt),
  ]);
  const archived=getPublishedSummary(articleId),metadata=await statement(db,'SELECT submission_id AS source,public_title AS title,owner_id AS owner FROM pieces WHERE id=?',articleId).first<{source:string;title:string;owner:string}>();
  const owner=await statement(db,'SELECT user_id FROM article_owners WHERE article_id=?',articleId).first<{user_id:string}>();if(metadata||archived)await feedbackNotification(db,{id:articleId,source:metadata?.source||articleId,title:metadata?.title||archived!.title,owner:metadata?.owner||owner?.user_id||''},user!,text,'comment:'+commentId,'comment');
  const badge = await statement(db, 'SELECT untamed FROM users WHERE id=?', user!.id).first<{ untamed: number }>();
  return json({ comment: { id: commentId, threadId:await discussionThread(db,'comment:'+commentId,articleId), firstName: user!.pen_name, text, createdAt, untamed: !!badge?.untamed,editor:isEditorId(user!.registration_id)||!!user!.editor } }, 201);
 }
 let oldComments: {id:string}[] = [];
 if (archive) {
  assert(env.GOOGLE_SCRIPT_URL, 'Comments are temporarily unavailable.', 503);
  const result = await callSubmissionScript(env.GOOGLE_SCRIPT_URL, { action: 'listComments', articleId }, 12000);
  assert(result.success && Array.isArray(result.comments), 'Comments are temporarily unavailable.', 503); oldComments = result.comments;
 }
 const comments = (await rows<{id:string;firstName:string;text:string;createdAt:string;untamed:number;registration_id:string|null;editor:number}>(db, `SELECT c.id,u.pen_name AS firstName,c.text,c.created_at AS createdAt,u.untamed,u.registration_id,COALESCE((SELECT active FROM editor_links e WHERE e.user_id=u.id),0) AS editor FROM comments c JOIN users u ON u.id=c.user_id WHERE c.article_id=? AND NOT EXISTS(SELECT 1 FROM sheet_records m WHERE m.id='comment:'||c.id AND m.state='deleted') ORDER BY c.created_at DESC LIMIT 100`, articleId)).map(({registration_id,...comment})=>({...comment,editor:isEditorId(registration_id)||!!comment.editor}));
 const feedback=await publicRatingFeedback(db,articleId,!!archive) as {id:string}[];
 const feedbackRoot=(item:{id:string})=>item.id.startsWith('editor:')?'feedback:'+item.id:'feedback:'+(archive?'archive:':'piece:')+item.id;
 const discussionComments=[...oldComments.map(item=>({...item,root:'legacy-comment:'+item.id})),...comments.reverse().map(item=>({...item,root:'comment:'+item.id}))];
 const threads=await articleThreads(db,articleId,[...feedback.map(feedbackRoot),...discussionComments.map(item=>item.root)]);
 return json({feedback:feedback.map(item=>({...item,threadId:threads.get(feedbackRoot(item))})),comments:discussionComments.map(({root,...item})=>({...item,threadId:threads.get(root)})),remembered:!!user});
}
