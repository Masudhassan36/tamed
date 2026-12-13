"use client";
import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { roundtable, scoreText } from '@/lib/roundtable-client';
import { ratingsChanged } from '@/lib/community-ratings';
type Status={registered:boolean;rating:number|null;score:number|null;count:number};
export default function ArchiveRating({slug}:{slug:string}) {
 const [status,setStatus]=useState<Status|null>(null),[rating,setRating]=useState<number|''>(''),[message,setMessage]=useState('Loading community rating…'),[busy,setBusy]=useState(false);
 useEffect(()=>{let active=true;roundtable<Status>('archive-ratings?slug='+encodeURIComponent(slug)).then(result=>{if(active){setStatus(result);setRating(result.rating||'');setMessage('');}}).catch(error=>{if(active)setMessage(error.message);});return()=>{active=false;};},[slug]);
 async function submit(event:FormEvent){event.preventDefault();setBusy(true);try{await roundtable('rate-archive',{slug,rating});setStatus(await roundtable<Status>('archive-ratings?slug='+encodeURIComponent(slug)));ratingsChanged();setMessage('Your rating has been saved.');}catch(error){setMessage((error as Error).message);}finally{setBusy(false);}}
 return <section className="roundtable-rating-form" aria-label="Community rating"><h2>Readers’ rating</h2>{status&&<p className="community-score">★ {scoreText(status.score)} <small>{status.count} ratings</small></p>}{status?.registered?<form onSubmit={submit}><fieldset disabled={busy||!!status.rating}><legend>{status.rating?'Your saved rating':'Rate this piece from 1 to 10'}</legend><div className="rating-options">{Array.from({length:10},(_,index)=><label key={index}><input type="radio" name={'rating-'+slug} checked={rating===index+1} onChange={()=>setRating(index+1)} required/><span>{index+1}</span></label>)}</div><button className="button" type="submit">{status.rating?'Rating saved':busy?'Saving…':'Save my rating'}</button></fieldset></form>:status&&<p><Link href="/account">Sign in with your BCWO registration to rate.</Link></p>}<p className="writer-small">One rating per writer. Green-tick votes have double weight in the average.</p><p role="status">{message}</p></section>;
}
