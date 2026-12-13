"use client";
import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { accountRequest } from '@/lib/account-client';

export default function WriterLogin({ onSignedIn }: { onSignedIn?: () => Promise<void> }) {
  const [registrationId, setRegistrationId] = useState('');
  const [email, setEmail] = useState('');
  const [challenge, setChallenge] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const router = useRouter();
  async function submit(event: FormEvent) {
    event.preventDefault(); setBusy(true); setMessage('');
    try {
      if (!challenge) {
        const result = await accountRequest<{ challengeId: string; message: string }>('start', { registrationId, email });
        setChallenge(result.challengeId); setMessage(result.message);
      } else {
        await accountRequest('verify', { challengeId: challenge, code });
        if (onSignedIn) await onSignedIn();
        else { router.replace('/account'); router.refresh(); }
      }
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Sign-in could not be completed.'); }
    finally { setBusy(false); }
  }
  return <section className="writer-login">
    <p className="eyebrow">A place for your words</p>
    <h1>Your TAMED</h1>
    <p>Your writing, conversations, and the passages you want to keep.</p>
    <form onSubmit={submit}>
      {!challenge ? <>
        <label>Registration ID<input value={registrationId} onChange={event => setRegistrationId(event.target.value)} maxLength={120} autoComplete="username" required placeholder="BCWO Registration ID / Team ID" /></label>
        <label>Registered email<input type="email" value={email} onChange={event => setEmail(event.target.value)} maxLength={254} autoComplete="email" required placeholder="Email used for your registration" /></label>
      </> : <label>Six-digit sign-in code<input value={code} onChange={event => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))} autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} required placeholder="000000" /></label>}
      <button type="submit" className="button" disabled={busy}>{busy ? 'Please wait…' : challenge ? 'Open my account' : 'Email me a sign-in code'}</button>
      {challenge && <button type="button" className="writer-text-button" onClick={() => { setChallenge(''); setCode(''); setMessage(''); }}>Use different details / request a new code</button>}
      <p role="status" className="writer-message">{message}</p>
    </form>
    <p className="writer-small">Your ID identifies your registration. A code sent to your registered email keeps unpublished work and personal notes private. Codes expire in five minutes.</p>
  </section>;
}
