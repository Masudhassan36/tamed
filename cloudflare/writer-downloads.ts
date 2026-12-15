import { getHistoricalRatings } from '@/lib/writer-catalog';
import { archiveScores } from './archive-scores';
import { publishedCards } from './published-cards';
import { updateRankings } from './roundtable';
import { posterSvg,certificateSvg } from '../src/lib/writer-artwork';
import { assert,id,json,statement,type CommunityEnv,type User } from './community-db';
async function imageData(env:CommunityEnv,path:string){if(!env.ASSETS)return undefined;const response=await env.ASSETS.fetch(new Request('https://www.tamed.online'+path));if(!response.ok)return undefined;const type=response.headers.get('content-type')?.split(';')[0]||'image/png';if(!['image/png','image/jpeg','image/webp'].includes(type))return undefined;const bytes=new Uint8Array(await response.arrayBuffer());if(bytes.length>3000000)return undefined;let binary='';for(let i=0;i<bytes.length;i+=8000)binary+=String.fromCharCode(...bytes.subarray(i,i+8000));return 'data:'+type+';base64,'+btoa(binary);}
export async function writerDownload(env:CommunityEnv,user:User,url:URL){
 await updateRankings(env.DB!);const current=await statement(env.DB!,'SELECT rank,rank_points,untamed FROM users WHERE id=?',user.id).first<{rank:number|null;rank_points:number;untamed:number}>();const date=new Date().toLocaleDateString('en-GB',{timeZone:'Asia/Dhaka'});let svg:string,filename:string;
 if(url.searchParams.get('kind')==='certificate'){
  assert(current?.untamed&&current.rank,'Untamed certificates are available to writers currently in the top 10%.',403);
  const signature=await imageData(env,'/images/brand/founder-signature-fine.png');assert(signature,'The signed certificate is temporarily unavailable. Please try again.',503);
  const day=new Date(Date.now()+21600000).toISOString().slice(0,10);await statement(env.DB!,'INSERT OR IGNORE INTO certificate_issues(id,user_id,name,rank,points,issued_at,day) VALUES(?,?,?,?,?,?,?)',id(),user.id,user.real_name,current.rank,current.rank_points,Date.now(),day).run();const issue=await statement(env.DB!,'SELECT * FROM certificate_issues WHERE user_id=? AND day=?',user.id,day).first<{id:string;name:string;rank:number;points:number;issued_at:number}>();assert(issue,'Certificate could not be prepared.',503);
  svg=certificateSvg({name:issue.name,rank:issue.rank,points:issue.points,date:new Date(issue.issued_at).toLocaleDateString('en-GB',{timeZone:'Asia/Dhaka'}),id:issue.id,signature});filename='TAMED-Untamed-certificate.svg';
 }else{
  const pieceId=url.searchParams.get('id')||'';const owner=await statement(env.DB!,'SELECT user_id FROM article_owners WHERE article_id=?',pieceId).first<{user_id:string}>();assert(owner?.user_id===user.id,'Choose one of your published pieces.',403);
  const catalogue=[...await archiveScores(env.DB!),...await publishedCards(env.DB!)],piece=catalogue.find(piece=>piece.id===pieceId);assert(piece,'This piece is not currently published.',404);
  const source=await statement(env.DB!,'SELECT cover_url FROM pieces WHERE id=?',pieceId).first<{cover_url:string}>();const cover=source?.cover_url.startsWith('data:image/')?source.cover_url:await imageData(env,getHistoricalRatings().find(item=>item.id===pieceId)?.cover||'');
  svg=posterSvg({title:piece.title,byline:piece.byline||'Anonymous',editorial:piece.editorialScore,community:piece.score,blue:piece.blueCount,green:piece.untamedCount,others:Math.max(0,piece.count-piece.untamedCount),untamed:!!current?.untamed,editor:!!user.editor||/^ed-\d{6}$/i.test(user.registration_id||''),date,href:'https://www.tamed.online'+piece.href,cover});filename='TAMED-'+pieceId+'-poster.svg';
 }
 return new Response(svg,{headers:{'content-type':'image/svg+xml; charset=utf-8','content-disposition':'attachment; filename="'+filename+'"','cache-control':'private, no-store','content-security-policy':"default-src 'none'; img-src data:; style-src 'unsafe-inline'; sandbox",'x-content-type-options':'nosniff'}});
}
export async function verifyCertificate(env:CommunityEnv,certificateId:string){assert(/^[a-f0-9-]{36}$/i.test(certificateId),'Certificate not found.',404);const issue=await statement(env.DB!,'SELECT id,name,rank,points,issued_at AS issuedAt FROM certificate_issues WHERE id=?',certificateId).first();assert(issue,'Certificate not found.',404);return json({certificate:issue,description:'Untamed recognition reflects the writer’s ranking on the recorded date.'});}
