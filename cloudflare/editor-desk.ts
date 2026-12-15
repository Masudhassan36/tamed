import { syncSheets } from './sheet-sync';
import { callSubmissionScript } from '../src/lib/submission-service';
import { getPublishedSummary } from '@/lib/writer-catalog';
import { requireWriter } from './community-auth';
import { isEditorId } from '../src/lib/editor-role';
import { assert,hash,id,json,rows,statement,type CommunityEnv,type User } from './community-db';
import { ensureReviewRound,updateRankings,scoreStatements } from './roundtable';
type Source={id:string;title:string;name:string;email:string;byline:string;genre:string;language:string;status:string;hasManuscript:boolean;hasCover:boolean;submittedAt:string};
export async function requireEditor(env:CommunityEnv){const user=await requireWriter(env);assert(isEditorId(user.registration_id)||!!user.editor,'This desk is for authorised editors.',403);return user;}
async function editorToken(env:CommunityEnv,user:User){if(isEditorId(user.registration_id))return user.legacy_token;const linked=await statement(env.DB!,'SELECT legacy_token FROM editor_links WHERE user_id=? AND active=1',user.id).first<{legacy_token:string}>();assert(linked,'Reconnect your editor ID.',403);return linked.legacy_token;}
async function backend<T>(env:CommunityEnv,user:User,action:string,data:object={}){const result=await callSubmissionScript(env.GOOGLE_SCRIPT_URL!,{...data,action,token:await editorToken(env,user)},30000) as unknown as T&{success:boolean;editorProtocol:number};assert(result.success&&result.editorProtocol===1,'The editor desk needs its setup update. Contact tamed@bcwo.org.',503);return result;}
export async function editorDesk(env:CommunityEnv,user:User,url:URL,data?:Record<string,unknown>){
 const db=env.DB!;
 if(!data){const offset=Number(url.searchParams.get('offset')||0);assert(Number.isSafeInteger(offset)&&offset>=0,'Invalid page.');const result=await backend<{submissions:Source[];nextOffset:number|null;total:number}>(env,user,'accountEditorList',{offset});const local=await rows<{source:string;id:string;status:string;decision:string|null}>(db,'SELECT p.submission_id AS source,p.id,p.status,d.decision FROM pieces p LEFT JOIN editor_decisions d ON d.piece_id=p.id');const byId=new Map(local.map(piece=>[piece.source,piece]));return json({...result,submissions:result.submissions.map(source=>({...source,community:byId.get(source.id)||null,published:getPublishedSummary(source.id)?.slug||null}))});}
 if(data.action==='sync'){const synced=await syncSheets(env,true),pending=await statement(db,"SELECT value FROM integration_state WHERE key='sheets-pending'").first<{value:string}>();return json({synced,remaining:Number(pending?.value||0)});}
 assert(typeof data.id==='string'&&data.id.length<=150,'Choose a submission.');
 if(data.action==='file')return json(await backend(env,user,'accountEditorFile',{id:data.id,kind:data.kind==='cover'?'cover':'manuscript'}));
 assert(['schedule','publish','reject'].includes(String(data.action)),'Choose approve, publish or reject.');
 assert(!getPublishedSummary(data.id),'This piece is already in the published archive.',409);
 const source=(await backend<{submission:Source}>(env,user,'accountEditorSubmission',{id:data.id})).submission;
 let piece=await statement(db,'SELECT id,owner_id,public_text,cover_url,status FROM pieces WHERE submission_id=?',data.id).first<{id:string;owner_id:string;public_text:string;cover_url:string;status:string}>();
 assert(data.action!=='schedule'||piece?.status!=='accepted','This piece is already published and does not need Thursday approval.',409);
 const note=typeof data.note==='string'?data.note.trim().slice(0,2000):'';
 if(data.action!=='reject'){
  assert(typeof data.text==='string'&&data.text.trim().length>=30&&data.text.length<=150000,'Prepare and check the publication text.');
  assert(typeof data.cover==='string'&&data.cover.length<=500000&&/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(data.cover),'Prepare a publication cover.');
 }
 if(!piece){
  const owner='editorial:'+await hash(source.id);const now=Date.now();
  // An unclaimed source never gets a login or access to another writer's account.
  await statement(db,"INSERT OR IGNORE INTO users(id,google_sub,email,real_name,pen_name,created_at) VALUES(?,?,?,?,?,?)",owner,owner,owner+'@unclaimed.tamed.invalid',source.name||source.byline,source.byline,now).run();
  const pieceId=id();await statement(db,"INSERT INTO pieces(id,issue_id,owner_id,submission_id,review_title,review_text,public_title,public_text,cover_url,language,genre,consent_at,moderation,created_at,published_byline) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,'pending',?,?)",pieceId,await ensureReviewRound(db),owner,source.id,source.title,'Awaiting editorial preparation.',source.title,data.text||'Awaiting editorial preparation.',data.cover||'',source.language,source.genre,now,now,source.byline).run();
  await statement(db,'INSERT OR IGNORE INTO editor_sources(piece_id) VALUES(?)',pieceId).run();
  await statement(db,'INSERT OR IGNORE INTO writer_rankings(writer_key,name,user_id,legacy_points,legacy_total,legacy_count,points) VALUES(?,?,?,0,0,0,0)','user:'+owner,source.byline,owner).run();
  piece={id:pieceId,owner_id:owner,status:'pending',public_text:String(data.text||''),cover_url:String(data.cover||'')};
 }
 const now=Date.now(),action=String(data.action);const changes=[statement(db,"INSERT INTO editor_decisions(piece_id,actor,decision,note,decided_at) VALUES(?,?,?,?,?) ON CONFLICT(piece_id) DO UPDATE SET actor=excluded.actor,decision=excluded.decision,note=excluded.note,decided_at=excluded.decided_at",piece.id,user.id,action,note,now),statement(db,'INSERT INTO audit(id,action,actor,target,created_at) VALUES(?,?,?,?,?)',id(),'editor:'+action,user.id,piece.id,now)];
 if(action==='reject')changes.push(statement(db,"UPDATE pieces SET status='rejected',moderation='held' WHERE id=?",piece.id));
 else{changes.push(statement(db,"UPDATE pieces SET public_title=?,public_text=?,cover_url=?,moderation='approved',status=?,published_byline=?,published_at=? WHERE id=?",source.title,String(data.text).trim(),data.cover,action==='publish'?'accepted':'pending',source.byline,action==='publish'?now:null,piece.id));if(action==='publish')changes.push(statement(db,'INSERT OR IGNORE INTO article_owners(article_id,user_id) VALUES(?,?)',piece.id,piece.owner_id));changes.push(...scoreStatements(db,piece.id));}
 await db.batch(changes);await updateRankings(db);
 // A spreadsheet status failure cannot undo the audited publication decision.
 let sheetUpdated=true;try{await backend(env,user,'accountEditorDecision',{id:source.id,decision:action});}catch{sheetUpdated=false;}
 return json({saved:true,id:piece.id,decision:action,sheetUpdated});
}
export async function editorCopy(env:CommunityEnv,user:User,source:string){return json({piece:await statement(env.DB!,'SELECT public_text AS text,cover_url AS cover FROM pieces WHERE submission_id=?',source).first()});}
