import type { DraftContent, WritingDraft } from '../types/writing-draft';
export const draftFingerprint = (value: DraftContent) => JSON.stringify([value.title,value.text,value.language,value.genre]);
export const draftBackupPrefix = (registrationId: string) => 'tamed-account-draft:'+encodeURIComponent(registrationId)+':';
export class DraftError extends Error { constructor(message: string, public status: number) { super(message); } }
export async function draftRequest<T>(query = '', data?: object): Promise<T> {
 const response = await fetch('/api/community/drafts'+query, {method:data?'POST':'GET',headers:data?{'content-type':'application/json'}:undefined,body:data?JSON.stringify(data):undefined,cache:'no-store',signal:AbortSignal.timeout(25000)});
 const result = await response.json(); if (!response.ok) throw new DraftError(result.error || 'Your draft could not be saved. Your writing is still here.',response.status);
 return result;
}
export function readDraftBackups(registrationId: string): WritingDraft[] {
 const prefix=draftBackupPrefix(registrationId),items:WritingDraft[]=[];
 try { for(let index=0;index<localStorage.length;index++){const key=localStorage.key(index);if(key?.startsWith(prefix)){try{const value=JSON.parse(localStorage.getItem(key)||'null');if(value&&typeof value.text==='string'&&typeof value.title==='string'&&typeof value.id==='string')items.push(value);}catch{}}} }catch{}
 return items;
}
