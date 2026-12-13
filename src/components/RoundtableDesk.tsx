"use client";
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { roundtable } from '@/lib/roundtable-client';
type Assignment = { id: string; title: string; extra: number; current: number; completed: number; language: string; genre: string };
export default function RoundtableDesk({ untamed }: { untamed: boolean }) {
 const [items, setItems] = useState<Assignment[]>([]), [message, setMessage] = useState('Opening your review desk…'), [busy, setBusy] = useState(false);
 const [canMore, setCanMore] = useState(untamed);
 useEffect(() => { let active = true; roundtable<{ assignments: Assignment[]; canReviewMore: boolean }>('desk').then(result => { if (active) { setItems(result.assignments); setCanMore(result.canReviewMore); setMessage(''); } }).catch(error => { if (active) setMessage(error.message); }); return () => { active = false; }; }, []);
 async function more() { setBusy(true); try { const result = await roundtable<{ assignments: Assignment[] }>('more', {}); setItems(result.assignments); setMessage('Your next available piece is ready.'); } catch (error) { setMessage((error as Error).message); } finally { setBusy(false); } }
 const complete = items.filter(item => item.completed && !item.extra && item.current).length;
 return <section className="roundtable-panel"><p className="eyebrow">TAMED Roundtable</p><h2>Read someone before you know them</h2><p>Your five assigned pieces are anonymous. Rate each from 1 to 10 and leave thoughtful feedback. Scores and other reviews stay hidden while you review.</p><p><strong>{complete}/5</strong> core reviews completed</p>{items.map(item => <article className="writer-work" key={item.id}><div><p className="eyebrow">{item.language} · {item.genre} {item.extra ? '· Extra review' : ''}</p><h3>{item.title}</h3><p>{item.completed ? 'Review saved' : 'Waiting for your reading'}</p></div><Link className="button" href={`/review?assignment=${item.id}`}>{item.completed ? 'Revisit review' : 'Read and rate'}</Link></article>)}{!items.length && !message && <p>No eligible pieces are available yet. Your desk will fill as writers submit.</p>}{canMore && <button className="button" disabled={busy || complete < 5} onClick={more}>Review more</button>}<p role="status">{message}</p><p className="writer-small">Every piece publishes after 20 distinct eligible ratings. Untamed votes have double weight in the average, but count as one reviewer. Extra assignments arrive one at a time.</p></section>;
}
