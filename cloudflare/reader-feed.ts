import { assert,json,rows,statement,type CommunityEnv,type User } from './community-db';
import { archiveScores } from './archive-scores';
import { publishedCards } from './published-cards';
import { personalise } from '../src/lib/recommendation';

export async function readerFeed(env:CommunityEnv,user:User|null,data?:Record<string,unknown>,offset=0) {
 if(!user){assert(!data,'Sign in to choose your interests.',401);return json({signedIn:false,pieces:[]});}
 const db=env.DB!,pieces=(await Promise.all([archiveScores(db),publishedCards(db)])).flat();
 const available=[...new Set(pieces.map(piece=>piece.field).filter(Boolean))].sort();
 if(data){
  assert(Array.isArray(data.interests)&&data.interests.length<=20&&data.interests.every(value=>typeof value==='string'&&available.includes(value)),'Choose interests from the available genres.');
  await statement(db,'INSERT INTO reader_preferences(user_id,interests,updated_at) VALUES(?,?,?) ON CONFLICT(user_id) DO UPDATE SET interests=excluded.interests,updated_at=excluded.updated_at',user.id,JSON.stringify([...new Set(data.interests)]),Date.now()).run();
 }
 assert(Number.isSafeInteger(offset)&&offset>=0&&offset<=5000,'Invalid feed page.');
 const [preferences,history,likes,notes]=await Promise.all([
  statement(db,'SELECT interests FROM reader_preferences WHERE user_id=?',user.id).first<{interests:string}>(),
  rows<{articleId:string}>(db,'SELECT article_id AS articleId FROM reading_history WHERE user_id=? ORDER BY read_at DESC LIMIT 200',user.id),
  rows<{articleId:string}>(db,'SELECT article_id AS articleId FROM (SELECT article_id,created_at FROM likes WHERE user_id=? UNION SELECT article_id,created_at FROM reader_likes WHERE user_id=?) GROUP BY article_id ORDER BY MAX(created_at) DESC LIMIT 500',user.id,user.id),
  rows<{slug:string}>(db,'SELECT DISTINCT slug FROM annotations WHERE user_id=? LIMIT 500',user.id),
 ]);
 const interests=preferences?JSON.parse(preferences.interests) as string[]:[];
 const bySlug=new Map(pieces.map(piece=>[piece.href.startsWith('/article/')?piece.href.slice(9):piece.id,piece.id]));
 const signals=[...history.map(item=>({...item,weight:1})),...likes.map(item=>({...item,weight:4})),...notes.flatMap(item=>{const articleId=bySlug.get(item.slug);return articleId?[{articleId,weight:5}]:[];})];
 const ordered=personalise(pieces,interests,signals);
 return json({signedIn:true,interests,available,pieces:ordered.slice(offset,offset+12),nextOffset:offset+12<ordered.length?offset+12:null});
}
export async function recordReading(env:CommunityEnv,user:User|null,data:Record<string,unknown>){
 if(!user)return json({recorded:false});
 assert(typeof data.article==='string','Choose a published piece.');
 const pieces=[...await archiveScores(env.DB!),...await publishedCards(env.DB!)];
 const piece=pieces.find(piece=>piece.id===data.article||piece.href==='/article/'+data.article);
 assert(piece,'Published writing not found.',404);
 await statement(env.DB!,'INSERT INTO reading_history(user_id,article_id,read_at) VALUES(?,?,?) ON CONFLICT(user_id,article_id) DO UPDATE SET read_at=excluded.read_at WHERE read_at<?',user.id,piece.id,Date.now(),Date.now()-86400000).run();
 return json({recorded:true});
}
