import {getPublishedSummary} from '@/lib/writer-catalog';
import { rows,statement,type Database,type User } from './community-db';
import {notificationThreads,replyNotifications} from './discussion-replies';
import {bulletinNotifications} from './bulletin-notifications';
export async function feedbackNotification(db:Database,source:{id:string;source:string;title:string;owner:string},actor:User,text:string,notificationId:string,type='feedback'){
 if(!text.trim()||source.owner===actor.id)return;
 await statement(db,`INSERT OR IGNORE INTO writer_notifications(id,source_id,article_id,title,type,text,created_at) VALUES(?,?,?,?,?,?,?)`,notificationId,source.source,source.id,source.title,type,(type==='comment'?'New comment on “':'New feedback on “')+source.title+'”: '+text,new Date().toISOString()).run();
}
export async function privateNotifications(db:Database,user:User){
 const notifications=await rows<{id:string;articleId:string;title:string;type:string;text:string;createdAt:string;href:string}>(db,`SELECT n.id,n.article_id AS articleId,n.title,n.type,n.text,n.created_at AS createdAt,CASE WHEN p.status='accepted' THEN '/read?id='||p.id||'#reader-discussion' ELSE '/account#writing' END AS href FROM writer_notifications n JOIN source_owners o ON o.source_id=n.source_id LEFT JOIN pieces p ON p.id=n.article_id WHERE o.user_id=? ORDER BY n.created_at DESC LIMIT 100`,user.id);
 const threads=await notificationThreads(db,notifications.filter(item=>['feedback','comment'].includes(item.type)));
 return [...notifications.map(item=>{const archived=getPublishedSummary(item.articleId);return {...item,...(archived?{href:'/article/'+archived.slug+'#reader-discussion'}:{}),...(threads.has(item.id)?{threadId:threads.get(item.id)}:{})};}),...await replyNotifications(db,user),...await bulletinNotifications(db)].sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
}
