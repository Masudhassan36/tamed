"use client";
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { roundtable } from '@/lib/roundtable-client';
type Assignment = { id: string; title: string; language: string; genre: string };
type Desk = { assignments: Assignment[]; completedCount: number };
export default function RoundtableDesk() {
 const [items,setItems]=useState<Assignment[]>([]),[completed,setCompleted]=useState(0),[message,setMessage]=useState('Opening your review desk…'),[busy,setBusy]=useState(false);
 const loading=useRef(false);
 useEffect(()=>{let active=true;
  async function refresh(){if(loading.current || document.hidden)return;loading.current=true;try{const result=await roundtable<Desk>('desk');if(active){setItems(result.assignments);setCompleted(result.completedCount);setMessage('');}}catch(error){if(active)setMessage((error as Error).message);}finally{loading.current=false;}}
  void refresh();const timer=setInterval(refresh,60000);window.addEventListener('focus',refresh);document.addEventListener('visibilitychange',refresh);
  return ()=>{active=false;clearInterval(timer);window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',refresh);};
 },[]);
 async function more(){if(loading.current)return;loading.current=true;setBusy(true);try{const result=await roundtable<Desk>('more',{});setItems(result.assignments);setCompleted(result.completedCount);setMessage('Your selection has been refreshed.');}catch(error){setMessage((error as Error).message);}finally{loading.current=false;setBusy(false);}}
 return <section className="roundtable-panel"><p className="eyebrow">TAMED Roundtable</p><h2>Read someone before you know them</h2><p>Up to five anonymous pieces at a time. Rate each from 1 to 10 and leave thoughtful feedback. Your selection mixes available writing and rotates every 15 minutes. Scores and other reviews stay hidden while you review.</p><p><strong>{completed}</strong> reviews completed · No review limit</p>{items.map(item=><article className="writer-work" key={item.id}><div><p className="eyebrow">{item.language} · {item.genre}</p><h3>{item.title}</h3></div><Link className="button" href={'/review?assignment='+item.id}>Read and rate</Link></article>)}{!items.length&&!message&&<p>No eligible submissions yet. This desk checks for new writing automatically.</p>}<button className="button" disabled={busy} onClick={more}>{busy?'Refreshing…':'Load a new mix'}</button><p role="status">{message}</p><p className="writer-small">Thursday noon releases: five different writers’ ratings, or two editors each scoring 6 or higher. Green-triangle community votes count twice in the average and once toward the five-writer requirement. Each person rates a piece once.</p></section>;
}
