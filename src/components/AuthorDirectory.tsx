"use client";
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import type { Article } from '@/lib/articles';
import { formatPublicationDate } from '@/lib/publication-date';
import { rankAuthors } from '@/lib/author-ranking';
import UntamedBadge from './UntamedBadge';
import { roundtable, scoreText } from '@/lib/roundtable-client';
export type AuthorWork = Pick<Article, 'author' | 'editorialRating' | 'slug' | 'title' | 'publishedAt' | 'issue'>;
type Ranking = { id: string; name: string; rank: number | null; average: number | null; untamed: number };
export default function AuthorDirectory({ articles }: { articles: AuthorWork[] }) {
 const [query, setQuery] = useState(''), [rankings, setRankings] = useState<Ranking[]>([]);
 const archive = useMemo(() => rankAuthors(articles), [articles]);
 useEffect(() => { let active = true; roundtable<{ writers: Ranking[] }>('rankings').then(result => { if (active) setRankings(result.writers); }).catch(() => {}); return () => { active = false; }; }, []);
 const authors = useMemo(() => {
  const known = new Set(archive.map(author => author.name));
  return [...archive.map(author => { const live = rankings.find(writer => writer.id === author.name); return { id: author.name, name: live?.name || author.name, rank: live ? live.rank : author.rank, average: live ? live.average : author.average === null ? null : Number(author.average) / 5.5 * 10, untamed: live?.untamed || 0, pieces: author.pieces }; }), ...rankings.filter(writer => !known.has(writer.id) && writer.rank !== null).map(writer => ({ ...writer, pieces: [] as AuthorWork[] }))].sort((a, b) => (a.rank ?? Infinity) - (b.rank ?? Infinity) || a.name.localeCompare(b.name));
 }, [archive, rankings]);
 const search = query.trim().toLocaleLowerCase();
 const visible = authors.filter(author => author.name.toLocaleLowerCase().includes(search) || author.pieces.some(piece => piece.author?.toLocaleLowerCase().includes(search)));
 return <><label className="author-search" htmlFor="author-search-input"><span>Search authors</span><input id="author-search-input" type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search by name" /></label><section className="institution-section author-list" aria-label="Published authors">{visible.map(author => <article className="author-entry" key={author.id}><div><p className="eyebrow">{author.rank !== null && `Rank ${author.rank} · `}{author.pieces.length ? `${author.pieces.length} archived pieces` : 'Roundtable writer'}</p><h2>{author.name} {author.untamed ? <UntamedBadge /> : null}</h2><p>{author.average === null ? 'No rated pieces yet' : `Average ${scoreText(author.average)}`}</p></div><div className="author-works">{author.pieces.map(piece => <Link className="author-work" href={'/article/' + piece.slug} key={piece.slug}><span>{piece.title}</span><time dateTime={piece.publishedAt || undefined}>Issue {piece.issue} · {formatPublicationDate(piece.publishedAt) || 'Published'}</time></Link>)}<Link href="/roundtable">Read the Roundtable collection ↗</Link></div></article>)}</section></>;
}
