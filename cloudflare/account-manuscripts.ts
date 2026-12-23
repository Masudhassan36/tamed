import {bridge} from './community-auth';
import {rememberIdentity} from './account-identities';
import {assert,rows,statement,type CommunityEnv,type User} from './community-db';
import {callSubmissionScript} from '../src/lib/submission-service';
import type {AccountProfile} from '../src/types/account';

async function readProfile(env:CommunityEnv,token:string){
 const result=await callSubmissionScript(env.GOOGLE_SCRIPT_URL!,{action:'accountProfile',token},25000) as unknown as {success:boolean;profile:AccountProfile};
 assert(result.success&&result.profile,'Your previous manuscript records could not be refreshed.',503);return result.profile;
}
/** Prior IDs can prove ownership of old files, but never grant current account access. */
export async function previousManuscripts(env:CommunityEnv,user:User,primary:AccountProfile,cached?:AccountProfile){
 const identities=await rows<{registration_id:string;legacy_token:string}>(env.DB!,'SELECT registration_id,legacy_token FROM account_identities WHERE user_id=? AND registration_id<>? COLLATE NOCASE',user.id,user.registration_id);
 const profiles=await Promise.all(identities.map(async identity=>{
  try{
   let old:AccountProfile;
   try{old=await readProfile(env,identity.legacy_token);}catch{
    const checked=await bridge(env,user.email,identity.legacy_token,identity.registration_id);
    assert(checked.registered&&checked.token,'Your earlier registration could not be verified.',403);
    await rememberIdentity(env,user.id,checked);old=await readProfile(env,checked.token!);
   }
   return {registration:identity.registration_id,profile:old};
  }catch{return {registration:identity.registration_id,profile:null};}
 }));
 const all=[...profiles,{registration:user.registration_id!,profile:primary}];
 const mappings=all.flatMap(item=>item.profile?.works.map(work=>({source:work.id,registration:item.registration}))||[]);
 if(mappings.length)await statement(env.DB!,`INSERT INTO account_manuscript_identities(user_id,source_id,registration_id) SELECT ?,json_extract(value,'$.source'),json_extract(value,'$.registration') FROM json_each(?) WHERE 1 ON CONFLICT(user_id,source_id) DO UPDATE SET registration_id=excluded.registration_id`,user.id,JSON.stringify(mappings)).run();
 const failed=profiles.filter(item=>!item.profile).map(item=>item.registration.toLowerCase());
 const retained=failed.length&&cached?await rows<{source_id:string}>(env.DB!,'SELECT source_id FROM account_manuscript_identities WHERE user_id=? AND lower(registration_id) IN (SELECT value FROM json_each(?))',user.id,JSON.stringify(failed)):[];
 const keep=new Set(retained.map(item=>item.source_id));
 const works=[...new Map([...(cached?.works.filter(work=>keep.has(work.id))||[]),...all.flatMap(item=>item.profile?.works||[])].map(work=>[work.id,work])).values()];
 const activity=[...new Map(all.flatMap(item=>item.profile?.activity||[]).map(item=>[item.id,item])).values()];
 const likes=[...new Map(all.flatMap(item=>item.profile?.likes||[]).map(item=>[item.articleId,item])).values()];
 return {profile:{...primary,works,activity,likes},pending:failed.length>0};
}
export async function manuscriptToken(env:CommunityEnv,user:User,source:string){
 const mapping=await statement(env.DB!,'SELECT registration_id FROM account_manuscript_identities WHERE user_id=? AND source_id=?',user.id,source).first<{registration_id:string}>();
 if(!mapping||mapping.registration_id.toLowerCase()===user.registration_id?.toLowerCase())return user.legacy_token;
 const checked=await bridge(env,user.email,null,mapping.registration_id);
 assert(checked.registered&&checked.token,'Your original manuscript registration could not be verified. Refresh your records or contact the editors.',403);
 await rememberIdentity(env,user.id,checked);
 // The file service independently verifies ownership under this same-email identity.
 return checked.token!;
}
