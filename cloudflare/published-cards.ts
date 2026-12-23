import { rows, type Database } from './community-db';
import {withdrawnArticleIds} from '../src/lib/publication-policy';
export async function publishedCards(db: Database) {
 return rows<{source:string;issue:number|null;id:string;title:string;byline:string;writerKey:string|null;cover:string;field:string;language:string;href:string;publishedAt:number;score:number|null;count:number;editorialScore:number|null;editorialCount:number;blueCount:number;untamedCount:number;points:number}>(db,`SELECT id,submission_id AS source,(SELECT issue_number FROM editor_releases er WHERE er.piece_id=pieces.id) AS issue,public_title AS title,published_byline AS byline,CASE WHEN COALESCE(lower(trim(published_byline)), '') NOT IN ('','anonymous') THEN (SELECT writer_key FROM writer_rankings WHERE user_id=pieces.owner_id) END AS writerKey,CASE WHEN cover_url LIKE 'data:image/%' THEN '/api/community/cover?id='||id ELSE cover_url END AS cover,genre AS field,language,'/read?id='||id AS href,published_at AS publishedAt,score,review_count AS count,
 (SELECT AVG(r.rating) FROM reviews r JOIN ballot_roles b ON b.kind='piece' AND b.article_id=r.piece_id AND b.user_id=r.user_id WHERE r.piece_id=pieces.id AND b.editor=1) AS editorialScore,
 (SELECT COUNT(*) FROM reviews r JOIN ballot_roles b ON b.kind='piece' AND b.article_id=r.piece_id AND b.user_id=r.user_id WHERE r.piece_id=pieces.id AND b.editor=1) AS editorialCount,
 (SELECT COUNT(*) FROM reviews r JOIN ballot_roles b ON b.kind='piece' AND b.article_id=r.piece_id AND b.user_id=r.user_id WHERE r.piece_id=pieces.id AND b.editor=1) AS blueCount,
 (SELECT COUNT(*) FROM reviews r LEFT JOIN ballot_roles b ON b.kind='piece' AND b.article_id=r.piece_id AND b.user_id=r.user_id WHERE r.piece_id=pieces.id AND COALESCE(b.editor,0)=0 AND r.weight=2) AS untamedCount,
 COALESCE((SELECT SUM(r.rating*r.weight) FROM reviews r WHERE r.piece_id=pieces.id),0) AS points
 FROM pieces WHERE status='accepted' AND moderation='approved' ORDER BY published_at DESC LIMIT 5000`).then(pieces=>pieces.filter(piece=>!withdrawnArticleIds.has(piece.source)));
}
