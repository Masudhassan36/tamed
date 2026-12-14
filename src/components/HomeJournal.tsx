"use client";

import { useMemo } from "react";
import {useCommunityRatings} from '@/lib/community-ratings';
import {historicalRating} from '@/lib/historical-rating';
import {editorialFirst} from '@/lib/recommendation';
import ArticleCard from "@/components/ArticleCard";
import ArticleSearch from "@/components/ArticleSearch";
import SectionTitle from "@/components/SectionTitle";
import type { ArticleCardData } from "@/lib/articles";

export default function HomeJournal({ articles }: { articles: ArticleCardData[]; initialFeaturedSlugs?: string[] }) {
  const {ratings}=useCommunityRatings();
  const featured=useMemo(()=>{const live=new Map(ratings.map(item=>[item.slug,item]));return [...articles].sort((a,b)=>editorialFirst({id:a.id,editorialScore:live.get(a.slug)?.editorialScore??historicalRating(a.editorialRating),score:live.get(a.slug)?.score,publishedAt:a.publishedAt},{id:b.id,editorialScore:live.get(b.slug)?.editorialScore??historicalRating(b.editorialRating),score:live.get(b.slug)?.score,publishedAt:b.publishedAt})).slice(0,8);},[articles,ratings]);

  return <><section className="editorial-section page-width homepage-search-section"><ArticleSearch articles={articles} /></section><section className="editorial-section page-width" aria-labelledby="feature-heading"><SectionTitle eyebrow="01 / The journal" title="Featured" number="01" /><div id="feature-heading" className="article-grid">{featured.map(article=><ArticleCard key={article.slug} article={article}/>)}</div></section></>;
}
