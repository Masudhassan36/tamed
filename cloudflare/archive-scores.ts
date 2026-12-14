import { getHistoricalRatings } from '@/lib/writer-catalog';
import { rows, type Database } from './community-db';
export async function archiveScores(db: Database) {
 const votes=await rows<{id:string;points:number;writerPoints:number;writerWeight:number;count:number;editorPoints:number;editorialCount:number;untamedCount:number}>(db,`SELECT r.article_id AS id,SUM(r.rating*r.weight) AS points,SUM(CASE WHEN COALESCE(b.editor,0)=0 THEN r.rating*r.weight ELSE 0 END) AS writerPoints,SUM(CASE WHEN COALESCE(b.editor,0)=0 THEN r.weight ELSE 0 END) AS writerWeight,SUM(CASE WHEN COALESCE(b.editor,0)=0 THEN 1 ELSE 0 END) AS count,SUM(CASE WHEN COALESCE(b.editor,0)=0 AND r.weight=2 THEN 1 ELSE 0 END) AS untamedCount,SUM(CASE WHEN b.editor=1 THEN r.rating ELSE 0 END) AS editorPoints,SUM(CASE WHEN b.editor=1 THEN 1 ELSE 0 END) AS editorialCount FROM archive_ratings r LEFT JOIN ballot_roles b ON b.kind='archive' AND b.article_id=r.article_id AND b.user_id=r.user_id GROUP BY r.article_id`);
 const byId=new Map(votes.map(vote=>[vote.id,vote]));
 return getHistoricalRatings().map(piece=>{
  const vote=byId.get(piece.id),baselineCount=piece.rating===null?0:1,editorialCount=baselineCount+(vote?.editorialCount??0);
  return {id:piece.id,slug:piece.slug,title:piece.title,byline:piece.byline,field:piece.field,cover:piece.cover,publishedAt:piece.publishedAt,href:'/article/'+piece.slug,points:(piece.rating??0)+(vote?.points??0),score:vote?.writerWeight?vote.writerPoints/vote.writerWeight:null,count:vote?.count??0,editorialScore:editorialCount?((piece.rating??0)+(vote?.editorPoints??0))/editorialCount:null,editorialCount,blueCount:vote?.editorialCount??0,untamedCount:vote?.untamedCount??0};
 });
}
