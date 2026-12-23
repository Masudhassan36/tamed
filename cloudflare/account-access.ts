import {isEditorId} from '../src/lib/editor-role';
import {hash,assert,type CommunityEnv,type User} from './community-db';

export const SEASON_ONE_ACCESS_END=Date.parse('2027-01-08T00:00:00+06:00');
// Exact team identities confirmed by the organiser in Authorized Writers rows 2–11.
// Keep the register and all account records intact; these are identifiers, not credentials.
const teams=new Set([
 'e7c4a06fdd21457110ac50d202adb25c6e6e4aab37791b027ba2ef0601c319a4',
 '27269914349179281bc6e436d9fafb6d68c1891a675f29e808fcede8938543d4',
 '52ceb10721fc29395f77ae6417cdd88fef19e253bb92cbf20e144dec11a9c9a4',
 '7351fe8384a146f9d4c384f9e18f49c3ea4419c6f788ba3e1923e77422569c83',
 'f6b6e403abf77162943804e5d071f493230ffc9b93ee0b7563f89824e6a0d0be',
 'faf10aabdfe7e018e62eb9b3fed13d730fb68a636f9e546fe2bcf864f92852ea',
 'f9ee4349891ebe6eaeca56db5e62eb39ae74f910b8f0428da24815fe3a4437ff',
 'e2d2831a59497d759a75550631ef479cbd835224efc71a5bed2f9d25ed4533b8',
 '66d1091b885a84d7e86bd641c29b101a973a35c69a6be819d0e744879973cb0e',
 '3b6defd23ea0e59563aa82e962fbc66a55d7836d8a94e5034ca82790c91960e3',
]);
export function activeSeason(env:CommunityEnv){const value=Number(env.TAMED_ACTIVE_SEASON||2);return Number.isInteger(value)&&value>=2&&value<=99?value:2;}
export async function eligibleRegistration(env:CommunityEnv,registrationId:string|null|undefined){
 const value=registrationId?.trim().toLowerCase()||'';
 return !!value&&(isEditorId(value)||new RegExp('^bcwo-s'+activeSeason(env)+'-[a-z0-9]+$').test(value)||teams.has(await hash(value)));
}
export async function hasAccountAccess(env:CommunityEnv,user:User,now=Date.now()){
 return now<SEASON_ONE_ACCESS_END||!!user.editor||await eligibleRegistration(env,user.registration_id);
}
export async function assertAccountAccess(env:CommunityEnv,user:User){
 assert(await hasAccountAccess(env,user),'Season 1 account access ended on 8 January 2027. Your writing and account data are preserved. Use an eligible current-season, team or editor ID with the same verified email to reopen this account.',403);
}
