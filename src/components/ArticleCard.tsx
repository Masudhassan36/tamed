"use client";

import { PublishedByline } from "@/components/PublishedBylines";
import Image from "next/image";
import Link from "next/link";
import type { ArticleCardData } from "@/lib/articles";
import { formatPublicationDate } from '@/lib/publication-date';
import RatingBadge from "@/components/RatingBadge";
import ScoreSummary from './ScoreSummary';

type ArticleCardProps = {
  article: ArticleCardData;
  compact?: boolean;
};

export default function ArticleCard({ article, compact = false }: ArticleCardProps) {
  const href=article.href||`/article/${article.slug}`;
  return (
    <article className={compact ? "article-card article-card--compact" : "article-card"}>
      <Link className="article-image image-frame" href={href} prefetch={false} aria-label={`Read ${article.title}`}>
        <Image src={article.coverImage} alt={article.imageAlt} fill sizes={compact ? "128px" : "(max-width: 640px) 100vw, (max-width: 960px) 50vw, 33vw"} />
      </Link>
      <div className="article-card-copy">
        <p className="article-category">{article.fieldTitle}</p>
        <h3><Link href={href} prefetch={false}>{article.title}</Link></h3>
        {!compact && article.firstLine && <p className="article-crux">{article.firstLine}</p>}
        <div className="article-card-meta">
          {article.author && <p className="article-author">by <PublishedByline slug={article.slug} name={article.author} /></p>}
          {article.publishedAt && <time className="article-date" dateTime={article.publishedAt}>{formatPublicationDate(article.publishedAt)}</time>}
          <p className="article-issue">Issue {article.issue}</p>
        </div>
        {article.scores?<ScoreSummary {...article.scores}/>:<RatingBadge slug={article.slug} rating={article.editorialRating} />}
      </div>
    </article>
  );
}
