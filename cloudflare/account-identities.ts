import { bridge, type Bridge } from './community-auth';
import { assert, json, rows, statement, type CommunityEnv, type User } from './community-db';
import { isEditorId } from '../src/lib/editor-role';
import {eligibleRegistration,SEASON_ONE_ACCESS_END} from './account-access';
export async function rememberIdentity(env:CommunityEnv,userId:string,link:Bridge){
 if(!link.registered||!link.registrationId||!link.token)return;
 const owner=await statement(env.DB!,'SELECT id FROM users WHERE registration_id=? COLLATE NOCASE',link.registrationId).first<{id:string}>();assert(!owner||owner.id===userId,'This ID is already linked to another account. Contact TAMED.',409);
 const result=await statement(env.DB!,`INSERT INTO account_identities(registration_id,user_id,name,legacy_token,linked_at) VALUES(?,?,?,?,?) ON CONFLICT(registration_id) DO UPDATE SET name=excluded.name,legacy_token=excluded.legacy_token,linked_at=excluded.linked_at WHERE user_id=excluded.user_id`,link.registrationId,userId,link.name||'Writer',link.token,Date.now()).run();assert(result.meta.changes===1,'This ID is already linked to another account.',409);
}
export async function accountIdentities(env:CommunityEnv,user:User,data?:Record<string,unknown>){
 await rememberIdentity(env,user.id,{registered:!!user.registration_id,registrationId:user.registration_id||undefined,token:user.legacy_token||undefined,name:user.real_name});
 if(!data){const editor=await statement(env.DB!,'SELECT registration_id,legacy_token FROM editor_links WHERE user_id=? AND active=1',user.id).first<{registration_id:string;legacy_token:string}>();if(editor)await rememberIdentity(env,user.id,{registered:true,registrationId:editor.registration_id,token:editor.legacy_token,name:user.real_name});return json({activeId:user.registration_id,identities:await rows(env.DB!,'SELECT registration_id AS id,name FROM account_identities WHERE user_id=? ORDER BY registration_id',user.id)});}
 assert(['switch','link'].includes(String(data.action))&&typeof data.registrationId==='string'&&data.registrationId.trim().length>0&&data.registrationId.length<=120,'Enter a registration, team or editor ID.');
 const requested=data.registrationId.trim(),known=await statement(env.DB!,'SELECT legacy_token FROM account_identities WHERE user_id=? AND registration_id=? COLLATE NOCASE',user.id,requested).first<{legacy_token:string}>();
 const link=await bridge(env,user.email,known?.legacy_token,requested);assert(link.registered,'That ID does not match this account’s registered email.',401);await rememberIdentity(env,user.id,link);
 if(Date.now()>=SEASON_ONE_ACCESS_END)assert(await eligibleRegistration(env,link.registrationId),'This registration no longer grants TAMED access. Your saved account is preserved.',403);
 if(isEditorId(link.registrationId))await statement(env.DB!,`INSERT INTO editor_links(user_id,registration_id,legacy_token,active,linked_at) VALUES(?,?,?,1,?) ON CONFLICT(user_id) DO UPDATE SET registration_id=excluded.registration_id,legacy_token=excluded.legacy_token,active=1,linked_at=excluded.linked_at`,user.id,link.registrationId,link.token,Date.now()).run();
 await statement(env.DB!,'UPDATE users SET registration_id=?,legacy_token=?,real_name=?,linked_at=? WHERE id=?',link.registrationId,link.token,link.name||user.real_name,Date.now(),user.id).run();
 return json({switched:true,activeId:link.registrationId});
}
