"use client";
import { useEffect, useRef, useState, type FormEvent } from 'react';
import WritingEditor from './WritingEditor';
import { formattedWriting, writingSource } from '../lib/writing-format';
import { importManuscript } from '@/lib/manuscript-import';
import { roundtable } from '@/lib/roundtable-client';
import { editorialCategories } from '@/lib/content';
import { attachmentMetadata, postUpload, uploadAttachment, validateCover } from '@/app/submit/upload';
import type { AccountProfile } from '@/types/account';

async function publicationCover(file: File) {
 const bitmap = await createImageBitmap(file); const scale = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height));
 const canvas = document.createElement('canvas'); canvas.width = Math.max(1, Math.round(bitmap.width * scale)); canvas.height = Math.max(1, Math.round(bitmap.height * scale));
 const context = canvas.getContext('2d'); if (!context) throw new Error('Your browser could not prepare the cover.');
 context.fillStyle = '#f6f2e8'; context.fillRect(0, 0, canvas.width, canvas.height); context.drawImage(bitmap, 0, 0, canvas.width, canvas.height); bitmap.close();
 const result = canvas.toDataURL('image/jpeg', 0.78); if (result.length > 500000) throw new Error('Choose a simpler or smaller cover image.'); return result;
}
export default function ProfileSubmission({ profile, onSubmitted }: { profile: AccountProfile; onSubmitted(): Promise<void> }) {
 const [file, setFile] = useState<File | null>(null), [text, setText] = useState(''), [message, setMessage] = useState(''), [busy, setBusy] = useState(false), [finished, setFinished] = useState('');
 const [locked,setLocked]=useState(false),[draftReady,setDraftReady]=useState(false),[draftStatus,setDraftStatus]=useState(''),[title,setTitle]=useState(''),[language,setLanguage]=useState('English'),[genre,setGenre]=useState<string>(editorialCategories[0].slug);
 const draftKey='tamed-writing-draft:'+profile.registrationId;
 useEffect(()=>{let active=true;queueMicrotask(()=>{if(!active)return;try{const saved=JSON.parse(localStorage.getItem(draftKey)||'null');if(saved&&typeof saved.text==='string'){setText(saved.text.slice(0,150000));setTitle(String(saved.title||'').slice(0,180));setLanguage(saved.language==='Bengali'?'Bengali':'English');if(editorialCategories.some(c=>c.slug===saved.genre))setGenre(saved.genre);setDraftStatus('Your saved draft has been restored. Reattach your cover before submitting.');}}catch{}setDraftReady(true);});return()=>{active=false;};},[draftKey]);
 useEffect(()=>{if(!draftReady||finished)return;const timer=setTimeout(()=>{try{localStorage.setItem(draftKey,JSON.stringify({text,title,language,genre}));setDraftStatus('Draft saved on this browser. Download a copy to keep it elsewhere.');}catch{setDraftStatus('This browser could not save your draft. Download a copy before leaving.');}},800);return()=>clearTimeout(timer);},[text,title,language,genre,draftReady,draftKey,finished]);
 function backup(){const link=document.createElement('a'),url=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'}));link.href=url;link.download=(title.replace(/[^a-z0-9 -]/gi,'').slice(0,70)||'tamed-draft')+'.txt';link.click();setTimeout(()=>URL.revokeObjectURL(url),10000);}
 const snapshot=useRef<{manuscript:File;cover:File;title:string;text:string;language:string;genre:string}|null>(null);
 const uploadId = useRef(crypto.randomUUID()), receipt = useRef<string | undefined>(undefined), inFlight = useRef(false);
 async function read(file: File | undefined) {
  setMessage('');
  if (!file) return; setBusy(true);
  try { const imported=await importManuscript(file);if(writingSource(imported).length>149970)throw new Error('Shorten this draft to under 149,970 characters before importing.');setText(formattedWriting(imported)); setFile(file);receipt.current=undefined;snapshot.current=null;uploadId.current=crypto.randomUUID(); } catch (error) { setMessage((error as Error).message+' Your current draft has been kept.'); } finally { setBusy(false); }
 }
 async function submit(event: FormEvent<HTMLFormElement>) {
  event.preventDefault(); if (inFlight.current) return; if(writingSource(text).trim().length<30){setMessage('Write at least 30 characters before submitting.');return;}  inFlight.current = true; setBusy(true);
  try {
   const data = new FormData(event.currentTarget); const cover = snapshot.current?.cover || data.get('coverImage'); const manuscript=snapshot.current?.manuscript || file || new File([text], 'tamed-manuscript.txt', {type:'text/plain'});
   if (!(cover instanceof File) || !cover.size || manuscript.size + cover.size > 20000000) throw new Error('Attach a cover; manuscript and cover must total under 20 MB.');
   await validateCover(cover, attachmentMetadata(cover).type);
   const coverData = await publicationCover(cover);
   snapshot.current ||= {manuscript,cover,title,text,language,genre};setLocked(true);const saved=snapshot.current;data.set('title',saved.title);data.set('language',saved.language);data.set('field',saved.genre);
   if (!receipt.current) {
    data.set('action', 'beginUpload'); data.set('uploadId', uploadId.current); data.set('bcwoId', profile.registrationId); data.set('verificationEmail', profile.email); data.set('email', profile.email); data.set('writerName', profile.name); data.set('penName', profile.penName || profile.name); data.set('publishPreference', 'pen-name'); data.set('submissionPolicy', 'on'); data.set('originalWork', 'on'); data.set('contactConsent', 'on'); data.set('categories', String(data.get('field')));
    data.set('manuscript', JSON.stringify(attachmentMetadata(manuscript))); data.set('coverImage', JSON.stringify(attachmentMetadata(cover)));
    setMessage('Saving your original manuscript and cover…');
    const started = await postUpload(data); const session = new FormData();
    for (const key of ['uploadId', 'bcwoId', 'verificationEmail']) session.set(key, data.get(key)!);
    receipt.current = started.submissionId || await uploadAttachment(session, 'manuscript', manuscript, setMessage) || await uploadAttachment(session, 'coverImage', cover, setMessage);
    if (!receipt.current) { session.set('action', 'finishUpload'); receipt.current = (await postUpload(session)).submissionId; }
   }
   setMessage('Preparing your anonymous review copy…');
   await roundtable('submit', { submissionId: receipt.current, title, text, cover: coverData, language: data.get('language'), genre: data.get('field'), consent: true });
   try{localStorage.removeItem(draftKey);}catch{}setFinished(receipt.current || 'Saved'); await onSubmitted();
  } catch (error) { setMessage((error as Error).message + (receipt.current ? ` Your original is saved (${receipt.current}). Keep this form open and retry to finish the review copy.` : '')); }
  finally { inFlight.current = false; setBusy(false); }
 }
 if (finished) return <section className="roundtable-panel" role="status"><h2>Your writing is on its way</h2><p>The anonymous version is available for review. Editors will consider it for publication. Approved pieces normally publish on Thursday at noon Bangladesh time; no minimum number of ratings is required.</p><p>Your original submission reference: {finished}</p><button onClick={() => { setFinished('');setLocked(false);snapshot.current=null; setFile(null); setText(''); setTitle(''); receipt.current = undefined; uploadId.current = crypto.randomUUID(); }}>Submit another piece</button></section>;
 return <section className="roundtable-panel" id="submit"><p className="eyebrow">From your writing desk</p><h2>Send your next piece</h2><p>Write here, shape your chapters, and preview how your piece will read. You can also import an existing TXT or DOCX. Reviewers will not see your cover, linked images or original file.</p><form className="submission-form" onSubmit={submit}><fieldset disabled={busy}><legend>The work</legend><label>Title<input name="title" required maxLength={180} value={title} onChange={event=>setTitle(event.target.value)} /></label><label>Language<select name="language" disabled={locked} value={language} onChange={event=>setLanguage(event.target.value)}><option>English</option><option>Bengali</option></select></label><label>Category<select name="field" disabled={locked} value={genre} onChange={event=>setGenre(event.target.value)}>{editorialCategories.map(category => <option key={category.slug} value={category.slug}>{category.title}</option>)}</select></label><label>Import an existing draft (optional) — TXT or DOCX<input type="file" accept=".txt,.docx" disabled={locked} onChange={event => void read(event.target.files?.[0])} /></label><label>Cover image<input type="file" name="coverImage" disabled={locked} accept="image/png,image/jpeg,image/webp" required /></label><WritingEditor value={text} onChange={value=>{setText(value);setFile(null);}} disabled={busy||!draftReady}/><p role="status">{draftStatus}</p><button type="button" className="text-link" onClick={backup} disabled={!text}>Download draft</button><label className="declaration-check"><input type="checkbox" required /> I have checked this preview, removed identifying details, and consent to private peer review and editorial consideration and publication when approved by an editor. This is my original work.</label><button className="button" disabled={!draftReady || writingSource(text).trim().length<30 || busy} type="submit">{busy ? 'Saving…' : 'Submit for anonymous review'}</button></fieldset><p role="status">{message}</p></form></section>;
}
