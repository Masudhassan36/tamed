"use client";
import { useState, type FormEvent } from 'react';
import { accountRequest } from '@/lib/account-client';
import type { AccountProfile } from '@/types/account';

export default function RegistrationLink({ email, pending, onLinked }: { email: string; pending: boolean; onLinked(profile: AccountProfile): void }) {
 const [registrationId, setRegistrationId] = useState(''), [busy, setBusy] = useState(false), [message, setMessage] = useState('');
 async function link(event: FormEvent) {
  event.preventDefault(); if (busy) return; setBusy(true); setMessage('Checking your registration…');
  try { const profile = await accountRequest('linkRegistration', { registrationId }); onLinked(profile); setMessage(profile.registered ? 'Your writer account is linked.' : 'No active registration matched this email.'); }
  catch (error) { setMessage((error as Error).message); } finally { setBusy(false); }
 }
 return <section className="roundtable-panel"><h2>{pending ? 'Your registration connection needs another check' : 'Already registered with BCWO?'}</h2><p>Your Google reader account is open. We will link writer access when your registration matches <strong>{email}</strong>. Private writer features require a successful registration check.</p><form className="registration-login-form" onSubmit={link}><label>Registration ID <span>(optional for automatic email matching)</span><input value={registrationId} onChange={event => setRegistrationId(event.target.value)} maxLength={120} autoComplete="username" /></label><button className="button" disabled={busy}>{busy ? 'Checking…' : 'Link my registration'}</button></form><p role="status">{message}</p></section>;
}
