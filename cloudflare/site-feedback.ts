import { assert,hash,id,json,rows,statement,type CommunityEnv,type User } from './community-db';
export async function siteFeedback(request:Request,env:CommunityEnv,user:User|null,data?:Record<string,unknown>){
 const db=env.DB!;
 if(data){
  assert(user?.registration_id,'Sign in with your registration ID to post feedback.',401);
  assert(['TAMED','BCWO','Both'].includes(String(data.target)),'Choose TAMED, BCWO or Both.');
  assert(typeof data.message==='string'&&data.message.trim().length>=20&&data.message.length<=3000&&!data.message.includes('\0'),'Write feedback of 20–3,000 characters.');
  const name=user?.pen_name||(typeof data.name==='string'?data.name.trim():'Reader');
  assert(name.length>=2&&name.length<=80&&!/[\p{C}<>]/u.test(name),'Use a name of 2–80 characters.');
  const key=await hash(request.headers.get('CF-Connecting-IP')||'local'),bucket=Math.floor(Date.now()/3600000),prefix='feedback-limit:'+bucket+':'+key+':';
  const admitted=await statement(db,'INSERT INTO login_nonces(hash,expires) SELECT ?,? WHERE (SELECT COUNT(*) FROM login_nonces WHERE hash>=? AND hash<? AND expires>?)<5',prefix+id(),Date.now()+3600000,prefix,prefix+'~',Date.now()).run();
  assert(admitted.meta.changes===1,'You have posted five suggestions this hour. Please come back later.',429);
  await statement(db,'INSERT INTO site_feedback(id,user_id,name,target,message,created_at) VALUES(?,?,?,?,?,?)',id(),user?.id??null,name,data.target,data.message.trim(),Date.now()).run();
 }
 const offset=Number(new URL(request.url).searchParams.get('offset')||0);assert(Number.isSafeInteger(offset)&&offset>=0&&offset<=10000,'Invalid feedback page.');
 const items=await rows(db,`SELECT id,name,target,message,created_at AS createdAt FROM site_feedback WHERE NOT EXISTS(SELECT 1 FROM sheet_records m WHERE m.id='suggestion:'||site_feedback.id AND m.state='deleted') ORDER BY created_at DESC,id LIMIT 31 OFFSET ?`,offset);
 return json({items:items.slice(0,30),nextOffset:items.length>30?offset+30:null,signedIn:!!user,canPost:!!user?.registration_id});
}
