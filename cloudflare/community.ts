import {withdrawnArticleIds} from '../src/lib/publication-policy';
import {hasAccountAccess,activeSeason,eligibleRegistration,SEASON_ONE_ACCESS_END} from './account-access';
import { publicPenName } from '../src/lib/pen-name';
import { publishedFeedback } from './published-feedback';
import { getArticleBySlug } from '@/lib/articles';
import { getHistoricalRatings } from '@/lib/writer-catalog';
import { writerBulletin } from './writer-bulletin';
import {accountIdentities} from './account-identities';
import {manuscriptToken} from './account-manuscripts';
import {writingDrafts} from './writing-drafts';
import {privateNotifications} from './writer-notifications';
import {discussionReplies} from './discussion-replies';
import { syncSheets } from './sheet-sync';
import { requireEditor,editorDesk,editorCopy } from './editor-desk';
import { writerDownload,verifyCertificate } from './writer-downloads';
import { isEditorId } from '../src/lib/editor-role';
import { withCookies } from './cookies';
import { accountAction, library, profile, submitForReview } from './community-account';
import { currentUser, googleConfig, googleLogin, logout, requireWriter, refreshLink, registrationLogin } from './community-auth';
import { assert, input, json, Problem, rows, statement, type CommunityEnv } from './community-db';
import { assignedPiece, assign, authorStats, desk, publicPieces, rate, releaseReadyPieces, updateRankings, ensureReviewRound } from './roundtable';
import { archiveRatings, rateArchive, topRated } from './archive-ratings';
import { editorSql } from './ballot-role';
import { ensureCommunitySchema } from './community-schema';
import { readerFeed,recordReading } from './reader-feed';
import { siteFeedback } from './site-feedback';
import { social } from './community-social';
import * as legacyFile from '../src/app/api/account/file/route';

export async function community(request: Request, env: CommunityEnv): Promise<Response | null> {
 const url = new URL(request.url), path = url.pathname.replace(/\/$/, '');
 const owns = path.startsWith('/api/community') || ['/api/auth/google', '/api/auth/registration'].includes(path);
 const enabled = env.COMMUNITY_ENABLED === 'true';
 if (!enabled && !owns) return null;
 if (!enabled || !env.DB) return json({ error: 'Google accounts and the Roundtable are being set up. Public reading and existing submissions remain available.' }, 503);
 if (!owns && !['/api/account', '/api/account/file', '/api/likes', '/api/comments'].includes(path)) return null;
 try {
  await ensureCommunitySchema(env.DB);
  assert(request.method === 'GET' || request.method === 'POST', 'Method not allowed.', 405);
  const data = request.method === 'POST' ? await input(request, ['/api/community/submit','/api/community/editor','/api/community/drafts'].includes(path) ? 1100000 : ['/api/community/replies','/api/comments','/api/community/review','/api/community/rate','/api/community/rate-archive'].includes(path) ? 250000 : 24000) : undefined;
  if(path==='/api/community/replies'){if(!data)await syncSheets(env);const result=await discussionReplies(env,await currentUser(env,false),url,data);if(data)await syncSheets(env,true);return result;}
  if(path==='/api/community/identities')return await accountIdentities(env,(await currentUser(env,true,true))!,data);
  if(path==='/api/community/drafts')return await writingDrafts(env.DB,(await currentUser(env))!,url,data);
  if(path==='/api/community/notifications'){const owner=await currentUser(env);return json({activity:await privateNotifications(env.DB!,owner!)});}
  if(path==='/api/community/bylines' && !data) {
   const names = new Map((await rows<{ article_id: string; pen_name: string }>(env.DB, 'SELECT a.article_id,u.pen_name FROM article_owners a JOIN users u ON u.id=a.user_id WHERE u.pen_changed_at>0')).map(row => [row.article_id, row.pen_name]));
   return json(Object.fromEntries(getHistoricalRatings().flatMap(article => {
    const name = names.get(article.id);
    return name && article.byline && article.byline.toLowerCase() !== 'anonymous' ? [[article.slug, publicPenName(article.id, name)]] : [];
   })));
  }
  if(path==='/api/community/published-feedback' && !data) {
   const article = getArticleBySlug(url.searchParams.get('slug') || '');
   assert(article, 'Published writing not found.', 404);
   return json({ reviews: await publishedFeedback(env.DB, article.id, true) });
  }
  if(path==='/api/community/bulletin') {
   const user = data ? (data.action==='vote' ? await requireWriter(env) : await requireEditor(env)) : (await currentUser(env))!;
   return await writerBulletin(env.DB, user, data);
  }
  if(path==='/api/community/editor')return await editorDesk(env,await requireEditor(env),url,data);
  if(path==='/api/community/editor-copy'){const editor=await requireEditor(env);return await editorCopy(env,editor,url.searchParams.get('id')||'');}
  if(path==='/api/community/download'&&!data)return await writerDownload(env,await requireWriter(env),url);
  if(path==='/api/community/certificate'&&!data)return await verifyCertificate(env,url.searchParams.get('id')||'');
  if (path === '/api/auth/google') return await (data ? googleLogin(env, data) : googleConfig(env));
  if (path === '/api/auth/registration') { assert(data, 'Method not allowed.', 405); return await registrationLogin(request, env, data); }
  if(path==='/api/community/feed')return await readerFeed(env,await currentUser(env,false),data,Number(url.searchParams.get('offset')||0));
  if(path==='/api/community/reading'&&data)return await recordReading(env,await currentUser(env,false),data);
  if(path==='/api/community/site-feedback'){const user=data?await requireWriter(env):await currentUser(env,false);if(!data)await syncSheets(env);const response=await siteFeedback(request,env,user,data);if(data)await syncSheets(env,true);return response;}
  if(path==='/api/community/cover'&&!data){const item=await statement(env.DB,"SELECT cover_url,submission_id AS source FROM pieces WHERE id=? AND status='accepted' AND moderation='approved'",url.searchParams.get('id')).first<{cover_url:string;source:string}>();assert(!item||!withdrawnArticleIds.has(item.source),'Cover not found.',404);const match=item?.cover_url.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);assert(match,'Cover not found.',404);return new Response(Uint8Array.from(atob(match[2]),char=>char.charCodeAt(0)),{headers:{'content-type':match[1],'cache-control':'public, max-age=3600','x-content-type-options':'nosniff'}});}
  if (path === '/api/community/public' && !data) return await publicPieces(env.DB, url.searchParams.get('id') || undefined);
  if (path === '/api/community/archive-ratings' && !data) return await archiveRatings(env, url);
  if (path === '/api/community/top-rated' && !data) return await topRated(env.DB);
  if (path === '/api/community/rankings' && !data) { await updateRankings(env.DB); return json({ writers: await rows(env.DB, `SELECT writer_key AS id,name,rank,points,average,untamed,EXISTS(SELECT 1 FROM users u WHERE u.id=writer_rankings.user_id AND ${editorSql('u.registration_id')}) AS editor FROM writer_rankings WHERE legacy_count>0 OR EXISTS(SELECT 1 FROM pieces p WHERE p.owner_id=writer_rankings.user_id AND p.status='accepted') OR average IS NOT NULL ORDER BY rank IS NULL,rank,name LIMIT 1000`) }); }
  if (path === '/api/likes' || path === '/api/comments') {
   let user = await currentUser(env, false);
   if (data && user && Date.now() - Math.abs(user.linked_at) > 15 * 60000) {
    try { user = await refreshLink(env, user); }
    catch { await statement(env.DB, 'UPDATE users SET linked_at=? WHERE id=?', -Date.now(), user.id).run(); }
   }
   if(path==='/api/comments'&&!data)await syncSheets(env);
   const result=await social(env, user, path.endsWith('likes') ? 'likes' : 'comments', String(data?.article ?? url.searchParams.get('article') ?? ''), data);
   if(path==='/api/comments'&&data)await syncSheets(env,true);return result;
  }
  if (path === '/api/account') {
   if (data?.action === 'logout') return await logout(env);
   const user = (await currentUser(env,true,true))!;
   if (data?.action === 'linkRegistration') {
    assert(data.registrationId == null || (typeof data.registrationId === 'string' && data.registrationId.trim().length <= 120), 'Enter your registration ID.');
    const requested = typeof data.registrationId === 'string' ? data.registrationId.trim() : '';
    const linked = await refreshLink(env, user, requested || user.registration_id, !!requested);
    assert(Date.now()<SEASON_ONE_ACCESS_END||await eligibleRegistration(env,linked.registration_id)||linked.editor,'This ID no longer grants TAMED access. Your account data are preserved.',403);
    return await profile(env, linked);
   }
   if(!(await hasAccountAccess(env,user))){
    assert(!data&&!url.searchParams.has('article')&&!url.searchParams.has('library'),'Your account is preserved, but this registration no longer grants access.',403);
    return json({restricted:true,currentSeason:activeSeason(env),name:user.real_name,email:user.email,registrationId:user.registration_id||'',works:[],annotations:[],ranks:[],activity:[],likes:[],lastRead:user.last_read});
   }
   if (data) return await accountAction(env, user, data);
   if (url.searchParams.has('article') || url.searchParams.has('library')) return await library(env, user, url.searchParams);
   if (url.searchParams.has('activity')) return json({ activity: [], nextCursor: null });
   return await profile(env, user,url.searchParams.get('fast')==='1');
  }
  if (path === '/api/account/file') {
   const user = await requireWriter(env); assert(user.legacy_token, 'Your manuscript is temporarily unavailable.', 503);
   const source=url.searchParams.get('id')||'';assert(/^[a-z0-9_-]{1,150}$/i.test(source),'Invalid manuscript.');
   const token=await manuscriptToken(env,user,source);
   const headers = new Headers(request.headers); headers.set('cookie', 'tamed-account-session=' + token);
   return await withCookies(new Request(request.url, { headers }), () => legacyFile.GET(request));
  }
  if (path === '/api/community/my-rating' && !data) {
   const user = await currentUser(env, false);
   const vote = user ? await statement(env.DB, 'SELECT rating FROM reviews WHERE piece_id=? AND user_id=?', url.searchParams.get('id'), user.id).first() : null;
   return json({ rating: vote?.rating ?? null, registered: !!user?.registration_id,editor:isEditorId(user?.registration_id)||!!user?.editor });
  }
  const user = await requireWriter(env);
  if (path === '/api/community/rate-archive' && data) {const result=await rateArchive(env,user,data);await syncSheets(env,true);return result;}
  if (path === '/api/community/submit' && data) return await submitForReview(env, user, data);
  if (path === '/api/community/stats' && !data) return await authorStats(env.DB, user, url.searchParams.get('id') || '');
  if (path === '/api/community/desk' && !data) return json(await desk(env.DB, user));
  if (path === '/api/community/review' && !data) return await assignedPiece(env.DB, user, url.searchParams.get('id') || '');
  if (path === '/api/community/review' && data) {const result=await rate(env.DB,user,data);await syncSheets(env,true);return result;}
  if (path === '/api/community/rate' && data) {const result=await rate(env.DB,user,data,true);await syncSheets(env,true);return result;}
  if (path === '/api/community/more' && data) { await assign(env.DB, user, true); return json(await desk(env.DB, user)); }
  return json({ error: 'Not found.' }, 404);
 } catch (error) {
  if (error instanceof Problem) return json({ error: error.message }, error.status);
  return json({ error: 'TAMED could not complete that request. Please try again.' }, 503);
 }
}
export async function repairRoundtable(env: CommunityEnv, now=Date.now()) {
 if (env.COMMUNITY_ENABLED !== 'true' || !env.DB) return;
 await ensureCommunitySchema(env.DB);
 await releaseReadyPieces(env.DB,now);
 await syncSheets(env);
 await updateRankings(env.DB);
 await ensureReviewRound(env.DB);
 await env.DB.batch([statement(env.DB, 'DELETE FROM login_nonces WHERE expires<?', Date.now()), statement(env.DB, 'DELETE FROM sessions WHERE expires<?', Date.now())]);
}
