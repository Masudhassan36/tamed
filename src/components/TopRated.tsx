"use client";
import { useEffect,useState } from 'react';
import Link from 'next/link';
import ScoreSummary from './ScoreSummary';
import { roundtable } from '@/lib/roundtable-client';
type Piece={id:string;title:string;byline:string|null;href:string;score:number|null;count:number;points:number;editorialScore:number|null;blueCount:number;untamedCount:number;editorialCount:number};
export default function TopRated({compact=false}:{compact?:boolean}) {
 const [items,setItems]=useState<Piece[]>([]),[message,setMessage]=useState('Loading community ratings…');
 useEffect(()=>{let active=true;async function refresh(){if(document.hidden)return;try{const result=await roundtable<{pieces:Piece[]}>('top-rated');if(active){setItems(result.pieces);setMessage('');}}catch(error){if(active)setMessage((error as Error).message);}}void refresh();const timer=setInterval(refresh,60000);return()=>{active=false;clearInterval(timer);};},[]);
 return <section className="roundtable-panel"><p className="eyebrow">Community ratings</p><h2>Top rated</h2><p>Higher editorial ratings lead, with community scores alongside them.</p>{(compact?items.slice(0,6):items).map(item=><article className="writer-work" key={item.id}><div><h3><Link href={item.href}>{item.title}</Link></h3>{item.byline&&<p>{item.byline}</p>}</div><div className="community-score"><ScoreSummary {...item}/></div></article>)}{!items.length&&!message&&<p>No community ratings yet. Read a published piece and leave the first rating.</p>}<p role="status">{message}</p>{compact&&<Link href="/top-rated">All top-rated writing ↗</Link>}</section>;
}
