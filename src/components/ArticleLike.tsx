"use client";
import { useEffect, useState } from 'react';
import Link from 'next/link';
export default function ArticleLike({ slug }: { slug: string }) {
 const [state, setState] = useState<{ likes: number; liked: boolean } | null>(null), [busy, setBusy] = useState(false), [message, setMessage] = useState(''), [signIn, setSignIn] = useState(false);
 useEffect(() => { const controller = new AbortController(); fetch('/api/likes?article=' + encodeURIComponent(slug), { signal: controller.signal, cache: 'no-store' }).then(async response => { const result = await response.json(); if (!response.ok) throw new Error(result.error); setState(result); }).catch(error => { if (!controller.signal.aborted) setMessage(error.message); }); return () => controller.abort(); }, [slug]);
 async function toggle() { if (!state || busy) return; setBusy(true); try { const response = await fetch('/api/likes', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ article: slug, liked: !state.liked }) }); const result = await response.json(); if (response.status === 401 || result.verify) { setSignIn(true); return; } if (!response.ok) throw new Error(result.error); setState(result); setMessage(''); } catch (error) { setMessage((error as Error).message); } finally { setBusy(false); } }
 return <div className="article-like"><button className="button button-light" disabled={!state || busy} aria-pressed={state?.liked || false} onClick={toggle}><span aria-hidden="true">{state?.liked ? '♥' : '♡'}</span> Like</button>{state && <span role="status">{state.likes} {state.likes === 1 ? 'like' : 'likes'}</span>}{signIn && <Link href="/login">Continue with Google to like this piece ↗</Link>}<p role="status">{message}</p></div>;
}
