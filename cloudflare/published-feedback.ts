import { rows, type Database } from './community-db';

export function publishedFeedback(db: Database, articleId: string, archived = false) {
 const filter = archived ? '(p.id=? OR p.submission_id=?)' : 'p.id=?';
 const ids = archived ? [articleId, articleId] : [articleId];
 const archive = archived ? `
  UNION ALL
  SELECT f.text, u.pen_name AS firstName, COALESCE(b.editor,0) AS editor, 0 AS untamed, f.created_at AS timestamp
  FROM rating_feedback f JOIN users u ON u.id=f.user_id
  LEFT JOIN ballot_roles b ON b.kind='archive' AND b.article_id=f.article_id AND b.user_id=f.user_id
  WHERE f.article_id=? AND f.public_consent=1 AND f.approved=1 AND length(trim(f.text))>0` : '';
 return rows<{text:string;firstName:string;editor:number;untamed:number;timestamp:number}>(db,`
  SELECT DISTINCT text, firstName, editor, untamed, timestamp FROM (
   SELECT f.text, u.pen_name AS firstName, 1 AS editor, 0 AS untamed, f.created_at AS timestamp
   FROM editor_feedback f JOIN pieces p ON p.id=f.piece_id JOIN users u ON u.id=f.user_id
   WHERE ${filter} AND f.public_consent=1 AND length(trim(f.text))>0
   UNION ALL
   SELECT r.feedback AS text, u.pen_name AS firstName, COALESCE(b.editor,0) AS editor,
    CASE WHEN r.weight=2 AND COALESCE(b.editor,0)=0 THEN 1 ELSE 0 END AS untamed, r.created_at AS timestamp
   FROM reviews r JOIN pieces p ON p.id=r.piece_id JOIN users u ON u.id=r.user_id
   LEFT JOIN ballot_roles b ON b.kind='piece' AND b.article_id=r.piece_id AND b.user_id=r.user_id
   WHERE ${filter} AND r.public_consent=1 AND r.public_approved=1 AND length(trim(r.feedback))>0
   ${archive}
  ) ORDER BY editor DESC, timestamp DESC LIMIT 100`, ...ids, ...ids, ...(archived ? [articleId] : []));
}
