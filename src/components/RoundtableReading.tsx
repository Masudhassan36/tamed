"use client";
import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { PublishedFeedbackList, type SharedFeedback } from './PublishedFeedback';
import WritingBody from './WritingBody';
import ImmersiveReader from './ImmersiveReader';
import ArticleLike from './ArticleLike';
import ArticleComments from './ArticleComments';
import ReadingInterest from './ReadingInterest';
import ScoreSummary from './ScoreSummary';
import { roundtable } from '@/lib/roundtable-client';
type Piece = { issue?:number|null;editor?:boolean; editorialScore?:number|null;editorialCount?:number;blueCount?:number;untamedCount?:number; language?: string; id?: string; title: string; text: string; cover?: string; byline?: string; score?: number | null; count?: number; rating?: number; feedback?: string; publicConsent?: number; reviews?: SharedFeedback[] };
export default function RoundtableReading({ reviewing = false }: { reviewing?: boolean }) {
 const selected = useSearchParams().get(reviewing ? 'assignment' : 'id');
 const [piece, setPiece] = useState<Piece | null>(null), [reference, setReference] = useState(''), [message, setMessage] = useState('Opening the writing…'), [busy, setBusy] = useState(false), [rating, setRating] = useState<number | ''>(''), [feedback, setFeedback] = useState(''), [consent, setConsent] = useState(false), [eligible, setEligible] = useState(reviewing), [alreadyRated, setAlreadyRated] = useState(false);
 useEffect(() => {
  let active = true; const value = selected;
  if (!value) { Promise.resolve().then(() => { if (active) setMessage('Writing not found.'); }); return () => { active = false; }; }
  roundtable<Piece>((reviewing ? 'review' : 'public') + '?id=' + encodeURIComponent(value)).then(async result => {
   if (!active) return; setPiece(result); setReference(value); setMessage('');
   if (reviewing) { setRating(result.rating || ''); setAlreadyRated(!!result.rating); setFeedback(result.feedback || ''); setConsent(!!result.publicConsent); }
   else { const mine = await roundtable<{ registered: boolean;editor:boolean; rating: number | null }>('my-rating?id=' + encodeURIComponent(value)); if (active) { setEligible(mine.registered);setPiece(previous=>previous?{...previous,editor:mine.editor}:previous); setRating(mine.rating || ''); setAlreadyRated(!!mine.rating); } }
  }).catch(error => { if (active) setMessage(error.message); });
  return () => { active = false; };
 }, [reviewing, selected]);
 async function submit(event: FormEvent) {
  event.preventDefault(); setBusy(true);
  try {
   const saved=await roundtable<{scheduledIssue?:number;scheduledFor?:number}>(reviewing ? 'review' : 'rate', { ...(reviewing ? { assignmentId: reference } : { pieceId: reference }), rating, feedback, publicConsent: consent,shareFeedback:consent }); setMessage(saved.scheduledIssue?'Rating saved. This piece is scheduled for issue '+saved.scheduledIssue+' on '+new Date(saved.scheduledFor!).toLocaleDateString('en-GB',{timeZone:'Asia/Dhaka'})+' at noon Bangladesh time.':'Your rating has been saved.'); setAlreadyRated(true);
   if (!reviewing) setPiece(await roundtable<Piece>('public?id=' + encodeURIComponent(reference)));
  } catch (error) { setMessage((error as Error).message); } finally { setBusy(false); }
 }
 if (!piece || reference !== selected) return <main className="page-width writer-account-page"><p role="status">{message || "Opening the writing…"}</p><Link href="/account">Return to your desk</Link></main>;
 return <main className="page-width roundtable-reading">{!reviewing&&<ReadingInterest article={reference}/>}<p className="eyebrow">{reviewing ? 'TAMED Roundtable · Anonymous reading' : piece.issue?'The Roundtable collection · Issue '+piece.issue:'The Roundtable collection'}</p>{!reviewing && <header className="community-piece-meta"><p>By {piece.byline}</p><ScoreSummary {...piece} detailed/></header>}<ImmersiveReader privateReading={reviewing} slug={reviewing ? 'review-' + reference : reference} title={piece.title} coverImage={reviewing ? '/images/tamed-logo.svg' : piece.cover || '/images/tamed-logo.svg'} imageAlt={reviewing ? 'TAMED anonymous review' : `Cover of ${piece.title}`}><div className="article-body manuscript-plain" lang={piece.language === "Bengali" ? "bn" : "en"}><WritingBody text={piece.text} privateReading={reviewing}/></div></ImmersiveReader>{reviewing && <p className="writer-small">This review copy is private. Do not share it or identify its author. Your reading settings stay on this device.</p>}{(reviewing || eligible) && <form className="roundtable-rating-form" onSubmit={submit}><h2>{reviewing ? 'Your reading, your response' : 'Your rating'}</h2><fieldset disabled={busy || alreadyRated}><legend>{piece.editor?'Your editorial rating, 1–10':'Your community rating, 1–10'}</legend><div className="rating-options">{Array.from({ length: 10 }, (_, index) => <label key={index}><input type="radio" name="rating" value={index + 1} checked={rating === index + 1} onChange={() => setRating(index + 1)} required /><span>{index + 1}</span></label>)}</div>{reviewing && <><label>Constructive feedback<textarea value={feedback} onChange={event => setFeedback(event.target.value)} minLength={20} maxLength={40000} required rows={5} /></label><label className="declaration-check"><input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)} /> Publish this feedback with my name and badge after the piece is published.</label></>}<button className="button" type="submit">{alreadyRated ? 'Rating saved' : busy ? 'Saving…' : 'Save my rating'}</button></fieldset><p>One rating per writer. Saved ratings cannot be changed.</p></form>}<p role="status">{message}</p>{!reviewing && <section id="reader-discussion"><PublishedFeedbackList reviews={piece.reviews} /><ArticleLike slug={reference} /><ArticleComments slug={reference} />{!eligible && <p><Link href="/account">Sign in to join the conversation.</Link> Registered BCWO participants can also rate writing.</p>}</section>}<p><Link href="/account">Return to your desk ↗</Link></p></main>;
}
