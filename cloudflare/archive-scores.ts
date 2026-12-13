import { getHistoricalRatings } from '@/lib/writer-catalog';
import { rows, type Database } from './community-db';

/** A preserved editorial rating is a separate baseline, never an invented reviewer. */
export async function archiveScores(db: Database) {
 const votes = await rows<{id:string;slug:string;title:string;writerKey:string|null;points:number;weight:number;count:number}>(db, `SELECT article_id AS id,slug,title,writer_key AS writerKey,SUM(rating*weight) AS points,SUM(weight) AS weight,COUNT(*) AS count FROM archive_ratings GROUP BY article_id`);
 const byId = new Map(votes.map(vote=>[vote.id,vote]));
 return getHistoricalRatings().map(piece=>{
  const vote=byId.get(piece.id), historicalCount=piece.rating===null?0:1;
  const points=(piece.rating??0)+(vote?.points??0), weight=historicalCount+(vote?.weight??0);
  return {id:piece.id,slug:piece.slug,title:piece.title,byline:piece.byline,href:'/article/'+piece.slug,points,score:weight?points/weight:null,count:vote?.count??0,historicalCount,historicalRating:piece.rating};
 });
}
