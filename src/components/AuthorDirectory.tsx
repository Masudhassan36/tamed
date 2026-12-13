"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import type { Article } from "@/lib/articles";
import { formatPublicationDate } from '@/lib/publication-date';
import { rankAuthors } from '@/lib/author-ranking';

export type AuthorWork = Pick<Article, "author" | "editorialRating" | "slug" | "title" | "publishedAt" | "issue">;

export default function AuthorDirectory({ articles }: { articles: AuthorWork[] }) {
  const [query, setQuery] = useState("");
  const authors = useMemo(() => rankAuthors(articles), [articles]);
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const visibleAuthors = authors.filter(({ name, pieces }) =>
    name.toLocaleLowerCase().includes(normalizedQuery) ||
    pieces.some(({ author }) => author?.toLocaleLowerCase().includes(normalizedQuery))
  );
  return <>
    <label className="author-search" htmlFor="author-search-input"><span>Search authors</span><input id="author-search-input" type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search by name" /></label>
    <section className="institution-section author-list" aria-label="Published authors">
      {visibleAuthors.map(({ name, pieces, rank, average, points }) => <article className="author-entry" key={name}>
        <div>
          <p className="eyebrow">{rank !== null && `Rank ${rank} · `}{pieces.length} {pieces.length === 1 ? "published piece" : "published pieces"}</p>
          <h2>{name}</h2>
          <p>{average === null ? "No rated pieces yet" : <><span className="author-score">{points} ranking points</span> Average rating {average}</>}</p>
        </div>
        <div className="author-works">{pieces.map((piece) => <Link className="author-work" href={`/article/${piece.slug}`} key={piece.slug}><span>{piece.title}</span><time dateTime={piece.publishedAt ?? undefined}>Issue {piece.issue} · {formatPublicationDate(piece.publishedAt) ?? "Published"}</time></Link>)}</div>
      </article>)}
    </section>
  </>;
}
