"use client";
import { useCommunityRatings } from '@/lib/community-ratings';
import { scoreText } from '@/lib/roundtable-client';
export default function RatingBadge({slug}:{slug?:string;rating?:unknown}) {
 const {ratings,error}=useCommunityRatings();const item=ratings.find(piece=>piece.slug===slug);
 return <span className="rating-badge" aria-label="Community rating"><span className="rating-label">Community rating:</span><span className="rating-value">{error?'Unavailable':item?.count?scoreText(item.score):'Not rated yet'}</span></span>;
}
