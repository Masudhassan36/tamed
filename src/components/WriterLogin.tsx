"use client";
import { useEffect, useRef, useState, type FormEvent } from 'react';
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
 const [registrationId, setRegistrationId] = useState(''), [email, setEmail] = useState(''), [busy, setBusy] = useState(false);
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
 async function signInWithRegistration(event: FormEvent) {
  event.preventDefault(); if (busy) return; setBusy(true); setMessage('Opening your writing desk…');
  try {
   const response = await fetch('/api/auth/registration', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ registrationId, email }), cache: 'no-store' });
   const result = await response.json(); if (!response.ok) throw new Error(result.error);
   window.dispatchEvent(new Event('tamed-reader-verified'));
   if (callback.current) await callback.current(); else { router.replace('/account'); router.refresh(); }
  } catch (error) { setMessage((error as Error).message); } finally { setBusy(false); }
 }
 return <section className="writer-login"><p className="eyebrow">A place for your words</p><h1>Your TAMED</h1><p>Read, join the conversation, and keep the passages that stay with you.</p><form className="registration-login-form" onSubmit={signInWithRegistration}><label>Participant, team or editor ID<input value={registrationId} onChange={event => setRegistrationId(event.target.value)} maxLength={120} autoComplete="username" required /></label><label>Email used to register<input type="email" value={email} onChange={event => setEmail(event.target.value)} maxLength={254} autoComplete="email" required /></label><button className="button" type="submit" disabled={busy}>{busy ? "Signing in…" : "Open my writing desk"}</button></form><p className="login-divider">or continue with Google</p><div ref={button} aria-label="Continue with Google" /><p role="status" className="writer-message">{message}</p><p className="writer-small">Use your eligible BCWO ID and the email used to register. From 8 January 2027, private account access is available to current-season participants, authorized team members and editors. Season 1 accounts and writing remain preserved; a future eligible registration with the same email reopens the same account. Google sign-in can also reconnect your account.</p><p><a href="/archive">Read the journal archive ↗</a></p></section>;
}
