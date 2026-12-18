"use client";
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { usePublishedBylines } from './PublishedBylines';
import type { Article } from '@/lib/articles';
import { formatPublicationDate } from '@/lib/publication-date';
import { rankAuthors } from '@/lib/author-ranking';
import UntamedBadge from './UntamedBadge';
import { roundtable, scoreText } from '@/lib/roundtable-client';
export type AuthorWork = Pick<Article, 'author' | 'editorialRating' | 'slug' | 'title' | 'publishedAt' | 'issue'>;
type Ranking = { id: string; name: string; rank: number | null; points: number; average: number | null; untamed: number; editor:number };
export default function AuthorDirectory({ articles }: { articles: AuthorWork[] }) {
 const [query, setQuery] = useState(''), [rankings, setRankings] = useState<Ranking[]>([]), [message,setMessage]=useState('Loading community rankings…');
 const bylines = usePublishedBylines();
 const archive = useMemo(() => rankAuthors(articles.map(article => bylines[article.slug] ? { ...article, author: bylines[article.slug] } : article)), [articles, bylines]);
 useEffect(() => { let active = true; async function refresh(){if(document.hidden)return;try{const result=await roundtable<{writers:Ranking[]}>('rankings');if(active){setRankings(result.writers);setMessage('');}}catch(error){if(active)setMessage((error as Error).message);}} void refresh();const timer=setInterval(refresh,60000);window.addEventListener('focus',refresh);return()=>{active=false;clearInterval(timer);window.removeEventListener('focus',refresh);}; }, []);
 const authors = useMemo(() => {
  const known = new Set(archive.map(author => author.name));
  return [...archive.map(author => { const live = rankings.find(writer => writer.id === author.name); return { id: author.name, name: live?.name || author.name, rank: live?.rank ?? null, points: live?.points ?? 0, average: live?.average ?? null, untamed: live?.untamed || 0, editor:live?.editor||0, pieces: author.pieces }; }), ...rankings.filter(writer => !known.has(writer.id)).map(writer => ({ ...writer, pieces: [] as AuthorWork[] }))].sort((a, b) => (a.rank ?? Infinity) - (b.rank ?? Infinity) || a.name.localeCompare(b.name));
 }, [archive, rankings]);
 const search = query.trim().toLocaleLowerCase();
 const visible = authors.filter(author => author.name.toLocaleLowerCase().includes(search) || author.pieces.some(piece => piece.author?.toLocaleLowerCase().includes(search)));
 return <><p role="status">{message}</p><label className="author-search" htmlFor="author-search-input"><span>Search authors</span><input id="author-search-input" type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search by name" /></label><section className="institution-section author-list" aria-label="Published authors">{visible.map(author => <article className="author-entry" key={author.id}><div><p className="eyebrow">{author.rank !== null && `Rank ${author.rank} · `}{author.pieces.length ? `${author.pieces.length} archived pieces` : 'Roundtable writer'}</p><h2>{author.name} {author.editor?<UntamedBadge editor/>:author.untamed?<UntamedBadge />:null}</h2><p>{author.rank!==null && <strong>{author.points} total points · </strong>}{author.average === null ? 'Unranked · Awaiting ratings' : `Average ${scoreText(author.average)}`}</p></div><div className="author-works">{author.pieces.map(piece => <Link className="author-work" href={'/article/' + piece.slug} key={piece.slug}><span>{piece.title}</span><time dateTime={piece.publishedAt || undefined}>Issue {piece.issue} · {formatPublicationDate(piece.publishedAt) || 'Published'}</time></Link>)}<Link href="/roundtable">Read the Roundtable collection ↗</Link></div></article>)}</section></>;
}
