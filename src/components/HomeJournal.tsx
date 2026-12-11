"use client";

import { useEffect, useState } from "react";
import ArticleCard from "@/components/ArticleCard";
import ArticleSearch from "@/components/ArticleSearch";
import SectionTitle from "@/components/SectionTitle";
import type { ArticleCardData } from "@/lib/articles";

export default function HomeJournal({ articles, initialFeaturedSlugs }: { articles: ArticleCardData[]; initialFeaturedSlugs: string[] }) {
  const [featured, setFeatured] = useState(() => initialFeaturedSlugs.flatMap((slug) => articles.find((article) => article.slug === slug) ?? []));

  useEffect(() => {
    // Keep the server-rendered cards during hydration, then rotate per visit.
    // Reuse the search data rather than downloading a second article catalogue.
    const frame = requestAnimationFrame(() => {
      const shuffled = [...articles];
      for (let index = shuffled.length - 1; index > 0; index -= 1) {
        const other = Math.floor(Math.random() * (index + 1));
        [shuffled[index], shuffled[other]] = [shuffled[other], shuffled[index]];
      }
      setFeatured(shuffled.slice(0, 8));
    });
    return () => cancelAnimationFrame(frame);
  }, [articles]);

  return <>
    <section className="editorial-section page-width homepage-search-section">
      <ArticleSearch articles={articles} />
    </section>
    <section className="editorial-section page-width" aria-labelledby="feature-heading">
      <SectionTitle eyebrow="01 / The journal" title="Featured" number="01" />
      <div id="feature-heading" className="article-grid">
        {featured.map((article) => <ArticleCard key={article.slug} article={article} />)}
      </div>
    </section>
  </>;
}
