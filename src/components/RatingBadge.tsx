"use client";
import { useCommunityRatings } from '@/lib/community-ratings';
import { historicalRating } from '@/lib/historical-rating';
import { scoreText } from '@/lib/roundtable-client';
export default function RatingBadge({slug,rating}:{slug?:string;rating?:string|null}) {
 const {ratings,error}=useCommunityRatings();const item=ratings.find(piece=>piece.slug===slug);
 const preserved=item?.historicalRating??historicalRating(rating), score=item?.score??preserved;
 return <span className="rating-badge" aria-label="Rating" title={preserved===null?undefined:'Preserved historical rating: '+scoreText(preserved)}><span className="rating-label">{preserved!==null&&!item?.count?'Historical rating:':'Rating:'}</span><span className="rating-value">{score!==null?scoreText(score):error?'Unavailable':'Not rated yet'}</span></span>;
}
