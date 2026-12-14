"use client";
import {useCommunityRatings} from '@/lib/community-ratings';
import {historicalRating} from '@/lib/historical-rating';
import ScoreSummary from './ScoreSummary';
export default function RatingBadge({slug,rating,detailed=false}:{slug?:string;rating?:string|null;detailed?:boolean}){
 const {ratings,error}=useCommunityRatings(),item=ratings.find(piece=>piece.slug===slug);
 const editorialScore=item?.editorialScore??historicalRating(rating);
 return <span className="rating-badge" aria-label="Ratings">{error&&editorialScore===null?<span>Ratings unavailable</span>:<ScoreSummary score={item?.score} count={item?.count} editorialScore={editorialScore} editorialCount={item?.editorialCount} blueCount={item?.blueCount} untamedCount={item?.untamedCount} detailed={detailed}/>}</span>;
}
