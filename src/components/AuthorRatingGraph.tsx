"use client";
import { useState } from 'react';
import ScoreSummary from './ScoreSummary';
import DiscussionReplies from './DiscussionReplies';
import { roundtable } from '@/lib/roundtable-client';
type Stats = { editorialScore:number|null;editorialCount:number; score: number | null; review_count: number; distribution: { rating: number; count: number }[]; feedback: { threadId:string; rating: number|null; feedback: string }[] };
export default function AuthorRatingGraph({ pieceId }: { pieceId: string }) {
 const [stats, setStats] = useState<Stats | null>(null), [message, setMessage] = useState(''), [busy, setBusy] = useState(false);
 async function load() { setBusy(true); try { setStats(await roundtable<Stats>('stats?id=' + encodeURIComponent(pieceId))); setMessage(''); } catch (error) { setMessage((error as Error).message); } finally { setBusy(false); } }
 const maximum = Math.max(1, ...(stats?.distribution.map(item => item.count) || []));
 return <div className="rating-distribution"><button disabled={busy} onClick={load}>{stats ? 'Refresh ratings and feedback' : 'See ratings and feedback'}</button>{stats && <><ScoreSummary score={stats.score} count={stats.review_count} editorialScore={stats.editorialScore} editorialCount={stats.editorialCount} detailed/><figure aria-label="Rating distribution from one to ten"><figcaption>Community rating distribution</figcaption>{Array.from({ length: 10 }, (_, index) => { const rating = index + 1, count = stats.distribution.find(item => item.rating === rating)?.count || 0; return <div className="distribution-row" key={rating}><span>{rating}</span><span className="distribution-track"><span style={{ width: `${count / maximum * 100}%` }} /></span><span>{count} {count === 1 ? 'writer' : 'writers'}</span></div>; })}</figure><p className="writer-small">Bars show individual writers’ community votes, not editors or vote weights. The average gives Untamed ratings twice the weight. Reviewers remain anonymous here.</p>{stats.feedback.map((review, index) => <blockquote key={index}><p>{review.feedback}</p>{review.rating!=null&&<footer>{review.rating}/10</footer>}<DiscussionReplies threadId={review.threadId}/></blockquote>)}</>}<p role="status">{message}</p></div>;
}
