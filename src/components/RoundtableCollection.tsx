"use client";
import { useEffect, useState } from 'react';
import Link from 'next/link';
import ScoreSummary from './ScoreSummary';
import { roundtable } from '@/lib/roundtable-client';
type Entry = { issue?:number|null;id: string; title: string; byline: string; score: number|null; count: number; editorialScore:number|null;blueCount:number;untamedCount:number;editorialCount:number };
export default function RoundtableCollection({ compact = false }: { compact?: boolean }) {
 const [items, setItems] = useState<Entry[]>([]), [message, setMessage] = useState('Loading the latest writing…');
 useEffect(() => { let active = true; roundtable<{ pieces: Entry[] }>('public').then(result => { if (active) { setItems(result.pieces); setMessage(''); } }).catch(error => { if (active) setMessage(error.message); }); return () => { active = false; }; }, []);
 if (compact && !items.length) return null;
 return <section className="roundtable-panel"><p className="eyebrow">Read. Respond. Become.</p>{compact ? <h2>New from the Roundtable</h2> : <h1>TAMED Roundtable</h1>}<p>Editors select writing for publication, normally every Thursday at noon Bangladesh time. A score above 6 from any one editor automatically schedules a complete submission for the next issue. Community ratings do not trigger publication.</p>{(compact ? items.slice(0, 6) : items).map(item => <article className="writer-work" key={item.id}><div><h2><Link href={'/read?id=' + item.id}>{item.title}</Link></h2><p>{item.byline}{item.issue?' · Issue '+item.issue:''}</p></div><ScoreSummary {...item}/></article>)}{!items.length && !message && <p>The first Roundtable pieces are still being read. Published pieces will appear here.</p>}<p role="status">{message}</p><Link href={compact ? '/roundtable' : '/account'}>{compact ? 'Explore the Roundtable ↗' : 'Open your writing desk ↗'}</Link></section>;
}
