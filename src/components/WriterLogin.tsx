"use client";
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
type GoogleIdentity = { initialize(options: { client_id: string; nonce: string; callback(value: { credential: string }): void }): void; renderButton(element: HTMLElement, options: { theme: string; size: string; text: string }): void };
let loading: Promise<void> | undefined;
function google() { return (window as unknown as { google?: { accounts: { id: GoogleIdentity } } }).google?.accounts.id; }
function loadGoogle() {
 if (google()) return Promise.resolve();
 loading ??= new Promise<void>((resolve, reject) => { const script = document.createElement('script'); script.src = 'https://accounts.google.com/gsi/client'; script.async = true; script.onload = () => resolve(); script.onerror = () => { loading = undefined; script.remove(); reject(new Error('Google sign-in could not load. Check your connection and reload.')); }; document.head.append(script); });
 return loading;
}
export default function WriterLogin({ onSignedIn }: { onSignedIn?: () => Promise<void> }) {
 const button = useRef<HTMLDivElement>(null), callback = useRef(onSignedIn);
 const [message, setMessage] = useState('Loading Google sign-in…'); const router = useRouter();
 useEffect(() => { callback.current = onSignedIn; }, [onSignedIn]);
 useEffect(() => {
  let active = true;
  Promise.all([fetch('/api/auth/google', { cache: 'no-store' }).then(async response => { const data = await response.json(); if (!response.ok) throw new Error(data.error); return data; }), loadGoogle()]).then(([config]) => {
   if (!active || !button.current) return;
   google()!.initialize({ client_id: config.clientId, nonce: config.nonce, callback: async ({ credential }) => {
    if (!active) return; setMessage('Opening your TAMED account…');
    try {
     const response = await fetch('/api/auth/google', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ credential }), cache: 'no-store' });
     const result = await response.json(); if (!response.ok) throw new Error(result.error);
     window.dispatchEvent(new Event('tamed-reader-verified'));
     if (callback.current) await callback.current(); else { router.replace('/account'); router.refresh(); }
    } catch (error) { if (active) setMessage((error as Error).message + ' Reload to try again.'); }
   } });
   google()!.renderButton(button.current, { theme: 'outline', size: 'large', text: 'continue_with' }); setMessage('');
  }).catch(error => { if (active) setMessage(error.message); });
  return () => { active = false; };
 }, [router]);
 return <section className="writer-login"><p className="eyebrow">A place for your words</p><h1>Your TAMED</h1><p>Read, join the conversation, and keep the passages that stay with you.</p><div ref={button} /><p role="status" className="writer-message">{message}</p><p className="writer-small">Continue with Google. Anyone can like, comment and save passages. If this email matches an active BCWO registration, your writing desk and Roundtable reviews unlock automatically.</p><p><a href="https://www.bcwo.org/">Register with BCWO to submit and review ↗</a></p></section>;
}
