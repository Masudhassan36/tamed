import {assert,id,rows,statement,type Database,type User,type Statement} from './community-db';
type Edition={id:string;title?:string;body?:string;question?:string;options?:string;closed_at?:number|null;created_at:number;revision:number};
const text=(value:unknown,max:number)=>{assert(typeof value==='string'&&value.trim()&&value.trim().length<=max,'Fill in all fields within the indicated limits.');return value.trim();};
/** Optimistic edits, archived originals, and explicit new rounds for voted polls. */
export async function editBulletin(db:Database,user:User,data:Record<string,unknown>){
 const kind=data.action==='editAnnouncement'?'announcement':'poll',key=text(data.id??data.poll,80),table=kind==='poll'?'writer_polls':'writer_announcements';
 const current=await statement(db,`SELECT p.*,COALESCE(v.revision,1) AS revision FROM ${table} p LEFT JOIN writer_bulletin_versions v ON v.kind=? AND v.id=p.id WHERE p.id=?`,kind,key).first<Edition>();
 assert(current,'This post could not be found.',404);
 const closing=data.action==='closePoll',expected=data.revision??(closing?current.revision:undefined);
 assert(Number.isInteger(expected)&&expected===current.revision,'This post changed in another window. Refresh it before saving.',409);
 let title='',body='',question='',options='',changed=false;
 const newRound=kind==='poll'&&data.resetVotes===true&&!closing;
 if(kind==='announcement'){title=text(data.title,140);body=text(data.body,4000);changed=title!==current.title||body!==current.body;}
 else if(closing){assert(current.closed_at===null,'This poll is already closed.',409);changed=true;}
 else{question=text(data.question,280);assert(Array.isArray(data.options)&&data.options.length>=2&&data.options.length<=8,'Enter two to eight choices.');const values=data.options.map(value=>text(value,140));assert(new Set(values.map(value=>value.toLowerCase())).size===values.length,'Each option must be different.');options=JSON.stringify(values);changed=question!==current.question||options!==current.options;}
 if(!changed&&!newRound)return;
 const totals=kind==='poll'?await rows<{choice:number;total:number}>(db,'SELECT choice,COUNT(*) AS total FROM writer_poll_votes WHERE poll_id=? GROUP BY choice',key):[];
 const hasVotes=totals.some(item=>item.total>0);
 assert(!hasVotes||closing||newRound,'This poll has votes. Start a new voting round to change its wording or choices; earlier results will be preserved.',409);
 const now=Date.now(),operation=id();
 await statement(db,'INSERT OR IGNORE INTO writer_bulletin_versions(kind,id,revision,write_id,updated_at,updated_by) VALUES(?,?,1,\'\',?,?)',kind,key,current.created_at,user.id).run();
 const guard="EXISTS(SELECT 1 FROM writer_bulletin_versions WHERE kind=? AND id=? AND write_id=?)";
 const changes:Statement[]=[
  statement(db,`UPDATE writer_bulletin_versions SET revision=revision+1,write_id=?,updated_at=?,updated_by=? WHERE kind=? AND id=? AND revision=? ${kind==='poll'&&!closing&&!newRound?'AND NOT EXISTS(SELECT 1 FROM writer_poll_votes WHERE poll_id=?)':''}`,operation,now,user.id,kind,key,expected,...(kind==='poll'&&!closing&&!newRound?[key]:[])),
  statement(db,`INSERT INTO writer_bulletin_history(kind,id,revision,payload,archived_at,editor_id) SELECT ?,?,?,json_set(json(?),'$.totals',json(COALESCE((SELECT json_group_array(json_object('choice',choice,'total',total)) FROM (SELECT choice,COUNT(*) AS total FROM writer_poll_votes WHERE poll_id=? GROUP BY choice)),'[]'))),?,? WHERE ${guard}`,kind,key,current.revision,JSON.stringify(current),key,now,user.id,kind,key,operation),
 ];
 if(newRound){changes.push(
  statement(db,`INSERT INTO writer_poll_vote_history(poll_id,revision,user_id,choice,archived_at) SELECT poll_id,?,user_id,choice,? FROM writer_poll_votes WHERE poll_id=? AND ${guard}`,current.revision,now,key,kind,key,operation),
  statement(db,`DELETE FROM writer_poll_votes WHERE poll_id=? AND ${guard}`,key,kind,key,operation));}
 if(kind==='announcement')changes.push(statement(db,`UPDATE writer_announcements SET title=?,body=? WHERE id=? AND ${guard}`,title,body,key,kind,key,operation));
 else if(closing)changes.push(statement(db,`UPDATE writer_polls SET closed_at=? WHERE id=? AND ${guard}`,now,key,kind,key,operation));
 else changes.push(statement(db,`UPDATE writer_polls SET question=?,options=?,closed_at=CASE WHEN ? THEN NULL ELSE closed_at END,created_at=CASE WHEN ? THEN ? ELSE created_at END WHERE id=? AND ${guard}`,question,options,newRound?1:0,newRound?1:0,now,key,kind,key,operation));
 const results=await db.batch(changes) as {meta:{changes:number}}[];
 assert(results[0].meta.changes===1,'This post changed or received a vote while you were editing. Refresh it before saving.',409);
}
