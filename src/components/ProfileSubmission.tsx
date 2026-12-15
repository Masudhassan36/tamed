"use client";
import { useRef, useState, type FormEvent } from 'react';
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
 const uploadId = useRef(crypto.randomUUID()), receipt = useRef<string | undefined>(undefined), inFlight = useRef(false);
 async function read(file: File | undefined) {
  setText(''); setFile(null); setMessage(''); receipt.current = undefined; uploadId.current = crypto.randomUUID();
  if (!file) return; setBusy(true);
  try { setText(await importManuscript(file)); setFile(file); } catch (error) { setMessage((error as Error).message); } finally { setBusy(false); }
 }
 async function submit(event: FormEvent<HTMLFormElement>) {
  event.preventDefault(); if (inFlight.current || !file) return; inFlight.current = true; setBusy(true);
  try {
   const data = new FormData(event.currentTarget); const cover = data.get('coverImage');
   if (!(cover instanceof File) || !cover.size || file.size + cover.size > 20000000) throw new Error('Attach a cover; manuscript and cover must total under 20 MB.');
   await validateCover(cover, attachmentMetadata(cover).type);
   const coverData = await publicationCover(cover);
   if (!receipt.current) {
    data.set('action', 'beginUpload'); data.set('uploadId', uploadId.current); data.set('bcwoId', profile.registrationId); data.set('verificationEmail', profile.email); data.set('email', profile.email); data.set('writerName', profile.name); data.set('penName', profile.penName || profile.name); data.set('publishPreference', 'pen-name'); data.set('submissionPolicy', 'on'); data.set('originalWork', 'on'); data.set('contactConsent', 'on'); data.set('categories', String(data.get('field')));
    data.set('manuscript', JSON.stringify(attachmentMetadata(file))); data.set('coverImage', JSON.stringify(attachmentMetadata(cover)));
    setMessage('Saving your original manuscript and cover…');
    const started = await postUpload(data); const session = new FormData();
    for (const key of ['uploadId', 'bcwoId', 'verificationEmail']) session.set(key, data.get(key)!);
    receipt.current = started.submissionId || await uploadAttachment(session, 'manuscript', file, setMessage) || await uploadAttachment(session, 'coverImage', cover, setMessage);
    if (!receipt.current) { session.set('action', 'finishUpload'); receipt.current = (await postUpload(session)).submissionId; }
   }
   setMessage('Preparing your anonymous review copy…');
   await roundtable('submit', { submissionId: receipt.current, title: data.get('title'), text, cover: coverData, language: data.get('language'), genre: data.get('field'), consent: true });
   setFinished(receipt.current || 'Saved'); await onSubmitted();
  } catch (error) { setMessage((error as Error).message + (receipt.current ? ` Your original is saved (${receipt.current}). Keep this form open and retry to finish the review copy.` : '')); }
  finally { inFlight.current = false; setBusy(false); }
 }
 if (finished) return <section className="roundtable-panel" role="status"><h2>Your writing is on its way</h2><p>The anonymous version is available for review. Editors will consider it for publication. Approved pieces normally publish on Thursday at noon Bangladesh time; no minimum number of ratings is required.</p><p>Your original submission reference: {finished}</p><button onClick={() => { setFinished(''); setFile(null); setText(''); receipt.current = undefined; uploadId.current = crypto.randomUUID(); }}>Submit another piece</button></section>;
 return <section className="roundtable-panel" id="submit"><p className="eyebrow">From your writing desk</p><h2>Send your next piece</h2><p>Upload <strong>TXT (UTF-8) or DOCX only</strong>. Remove your name, pen name, registration ID, contact details and identifying acknowledgements from the manuscript. Reviewers will not see your cover or original file.</p><form className="submission-form" onSubmit={submit}><fieldset disabled={busy}><legend>The work</legend><label>Title<input name="title" required maxLength={180} /></label><label>Language<select name="language"><option>English</option><option>Bengali</option></select></label><label>Category<select name="field">{editorialCategories.map(category => <option key={category.slug} value={category.slug}>{category.title}</option>)}</select></label><label>Manuscript — TXT or DOCX<input type="file" accept=".txt,.docx" required onChange={event => void read(event.target.files?.[0])} /></label><label>Cover image<input type="file" name="coverImage" accept="image/png,image/jpeg,image/webp" required /></label>{file && <><label>Anonymous text preview<textarea value={text} onChange={event => setText(event.target.value)} maxLength={150000} rows={16} required /></label><p className="writer-small">Paragraphs and line breaks are preserved. Images, document metadata, comments and complex Word formatting are omitted. Check the entire preview before continuing.</p><label className="declaration-check"><input type="checkbox" required /> I have checked this preview, removed identifying details, and consent to private peer review and editorial consideration and publication when approved by an editor. This is my original work.</label></>}<button className="button" disabled={!file || busy} type="submit">{busy ? 'Saving…' : 'Submit for anonymous review'}</button></fieldset><p role="status">{message}</p></form></section>;
}
