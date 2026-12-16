"use client";
import { useCallback, useEffect, useRef, useState } from 'react';
import { draftBackupPrefix, draftFingerprint, draftRequest, DraftError } from '../lib/account-drafts';
import type { DraftContent, WritingDraft } from '../types/writing-draft';
export default function useAccountDraft(initial: WritingDraft, content: DraftContent, registrationId: string, onSaved: (draft: WritingDraft) => void) {
 const [status,setStatus]=useState(initial.revision?'Saved to your TAMED account.':'Your new draft will save to your account.'),[conflict,setConflict]=useState(false),[unsaved,setUnsaved]=useState(false);
 const current=useRef(initial),latest=useRef(content),lastSaved=useRef(initial.revision&&!initial.needsSave?draftFingerprint(initial):''),callback=useRef(onSaved),working=useRef<Promise<boolean>|null>(null),blocked=useRef(false),disposed=useRef(false);
 const pending=useRef<({action:string;saveId:string;id:string;revision:number}&DraftContent)|null>(null);
 const prefix=draftBackupPrefix(registrationId);
 const backup=useCallback((value:DraftContent)=>{try{localStorage.setItem(prefix+current.current.id,JSON.stringify({...current.current,...value}));}catch{}},[prefix]);
 useEffect(()=>{callback.current=onSaved;},[onSaved]);
 useEffect(()=>{disposed.current=false;return()=>{disposed.current=true;};},[]);
 const saveNow=useCallback(async(value?:DraftContent):Promise<boolean>=>{
  if(value){latest.current=value;if(draftFingerprint(value)!==lastSaved.current||pending.current)backup(value);}
  if(disposed.current||blocked.current)return false;
  if(working.current)return working.current;
  if(!pending.current&&draftFingerprint(latest.current)===lastSaved.current)return true;
  const run=async()=>{try{
   while(!disposed.current && (pending.current || draftFingerprint(latest.current)!==lastSaved.current)){
    pending.current ||= {action:'save',saveId:crypto.randomUUID(),id:current.current.id,revision:current.current.revision,...latest.current};
    if(!disposed.current)setStatus('Saving to your TAMED account…');
    const payload=pending.current,result=await draftRequest<{draft:WritingDraft}>('',payload);
    current.current=result.draft;lastSaved.current=draftFingerprint(payload);pending.current=null;
    if(disposed.current)return true;
    callback.current(result.draft);
    if(draftFingerprint(latest.current)===lastSaved.current){try{localStorage.removeItem(prefix+result.draft.id);}catch{}}else backup(latest.current);
   }
   if(!disposed.current){setUnsaved(false);setStatus('Saved to your TAMED account · '+new Date(current.current.updatedAt).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'}));}return true;
  }catch(error){if(!disposed.current){setUnsaved(true);if(error instanceof DraftError&&error.status===409){blocked.current=true;setConflict(true);setStatus('This draft changed or was removed on another device. Keep your edits as a separate draft.');}else setStatus('Account save failed. Your writing is kept on this browser; reconnect and retry.');backup(latest.current);}return false;}
  finally{working.current=null;}};
  working.current=run();return working.current;
 },[backup,prefix]);
 const fingerprint=draftFingerprint(content);
 useEffect(()=>{
  const [title,text,language,genre]=JSON.parse(fingerprint) as string[];latest.current={title,text,language,genre};
  if(fingerprint===lastSaved.current)return;
  let active=true;queueMicrotask(()=>{if(active){setUnsaved(true);if(!blocked.current)setStatus('Changes waiting to save to your account…');}});backup(latest.current);
  const timer=setTimeout(()=>void saveNow(),1200);return()=>{active=false;clearTimeout(timer);};
 },[fingerprint,backup,saveNow]);
 useEffect(()=>{const retry=()=>{if(!document.hidden)void saveNow();};const timer=setInterval(retry,15000);window.addEventListener('online',retry);window.addEventListener('focus',retry);return()=>{clearInterval(timer);window.removeEventListener('online',retry);window.removeEventListener('focus',retry);};},[saveNow]);
 useEffect(()=>{if(!unsaved)return;const warn=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue='';};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[unsaved]);
 const saveCopy=useCallback(async()=>{
  if(working.current)await working.current;
  const previous=current.current.id;current.current={...latest.current,id:crypto.randomUUID(),revision:0,updatedAt:Date.now()};pending.current=null;lastSaved.current='';blocked.current=false;setConflict(false);backup(latest.current);
  const saved=await saveNow();if(saved){try{localStorage.removeItem(prefix+previous);}catch{}}return saved;
 },[backup,prefix,saveNow]);
 return {status,conflict,unsaved,saveNow,saveCopy};
}
