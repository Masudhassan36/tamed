import { assert, id, json, rows, statement, type Database, type User } from './community-db';

type Piece = { id: string; issue_id: string; owner_id: string; review_title: string; review_text: string; public_title: string; public_text: string; cover_url: string; language: string; genre: string; status: string; moderation: string; score: number | null; review_count: number; published_byline: string | null; published_at: number | null };

/** Review allowances renew Thursday noon Dhaka; publication never waits for a date. */
export async function ensureReviewRound(db: Database, now = Date.now()) {
 const week = 7 * 86400000, anchor = 6 * 3600000;
 const starts = Math.floor((now - anchor) / week) * week + anchor;
 const issueId = 'round-' + new Date(starts).toISOString().slice(0, 10);
 const existing = await statement(db, 'SELECT id FROM issues WHERE id=? AND snapshot_ready=1', issueId).first();
 if (!existing) await db.batch([
  statement(db, 'INSERT OR IGNORE INTO issues(id,title,starts_at,ends_at) VALUES(?,?,?,?)', issueId, 'Roundtable · ' + new Date(starts).toISOString().slice(0, 10), starts, starts + week),
  statement(db, `INSERT OR IGNORE INTO issue_badges(issue_id,writer_key,weight,rank_points) SELECT ?,writer_key,CASE WHEN untamed=1 THEN 2 ELSE 1 END,COALESCE(average,0) FROM writer_rankings WHERE EXISTS(SELECT 1 FROM issues WHERE id=? AND snapshot_ready=0)`, issueId, issueId),
  statement(db, 'UPDATE issues SET snapshot_ready=1 WHERE id=?', issueId),
 ]);
 return issueId;
}

/** SQL batches make reaching twenty, scoring and publication one atomic transition. */
export function scoreStatements(db: Database, pieceId: string) {
 return [
  statement(db, `UPDATE pieces SET score=(SELECT SUM(rating*weight)*1.0/SUM(weight) FROM reviews WHERE piece_id=pieces.id),review_count=(SELECT COUNT(*) FROM reviews WHERE piece_id=pieces.id) WHERE id=?`, pieceId),
  statement(db, `UPDATE pieces SET status='accepted',published_at=?,published_byline=(SELECT pen_name FROM users WHERE id=pieces.owner_id) WHERE id=? AND status='pending' AND review_count>=20 AND moderation='approved' AND consent_at>0`, Date.now(), pieceId),
  statement(db, `INSERT OR IGNORE INTO article_owners(article_id,user_id) SELECT id,owner_id FROM pieces WHERE id=? AND status='accepted'`, pieceId),
  statement(db, `INSERT OR IGNORE INTO activity(id,owner_id,article_id,type,text,created_at) SELECT 'published:'||id,owner_id,id,'publication','Your piece has reached 20 ratings and is now published.',? FROM pieces WHERE id=? AND status='accepted'`, new Date().toISOString(), pieceId),
 ];
}
export async function updateRankings(db: Database) {
 // Historical editorial scores are normalized to ten at import; raw archives remain intact.
 await db.batch([
  db.prepare(`WITH totals AS (SELECT w.writer_key,w.legacy_total+COALESCE(SUM(p.score),0) AS total,(w.legacy_total+COALESCE(SUM(p.score),0))*1.0/NULLIF(w.legacy_count+COUNT(p.id),0) AS mean FROM writer_rankings w LEFT JOIN pieces p ON p.owner_id=w.user_id AND p.status='accepted' AND p.moderation='approved' GROUP BY w.writer_key) UPDATE writer_rankings SET points=(SELECT total FROM totals WHERE totals.writer_key=writer_rankings.writer_key),average=(SELECT mean FROM totals WHERE totals.writer_key=writer_rankings.writer_key) WHERE points IS NOT (SELECT total FROM totals WHERE totals.writer_key=writer_rankings.writer_key) OR average IS NOT (SELECT mean FROM totals WHERE totals.writer_key=writer_rankings.writer_key)`),
  db.prepare(`WITH ranked AS (SELECT writer_key,ROW_NUMBER() OVER(ORDER BY average DESC,points DESC,writer_key) AS position,COUNT(*) OVER() AS total FROM writer_rankings WHERE average IS NOT NULL) UPDATE writer_rankings SET rank=(SELECT position FROM ranked WHERE ranked.writer_key=writer_rankings.writer_key),untamed=COALESCE((SELECT position<=CAST((total+9)/10 AS INTEGER) FROM ranked WHERE ranked.writer_key=writer_rankings.writer_key),0) WHERE rank IS NOT (SELECT position FROM ranked WHERE ranked.writer_key=writer_rankings.writer_key) OR untamed IS NOT COALESCE((SELECT position<=CAST((total+9)/10 AS INTEGER) FROM ranked WHERE ranked.writer_key=writer_rankings.writer_key),0)`),
  db.prepare(`UPDATE users SET rank=(SELECT rank FROM writer_rankings w WHERE w.user_id=users.id),rank_points=COALESCE((SELECT average FROM writer_rankings w WHERE w.user_id=users.id),0),untamed=COALESCE((SELECT untamed FROM writer_rankings w WHERE w.user_id=users.id),0) WHERE rank IS NOT (SELECT rank FROM writer_rankings w WHERE w.user_id=users.id) OR rank_points IS NOT COALESCE((SELECT average FROM writer_rankings w WHERE w.user_id=users.id),0) OR untamed IS NOT COALESCE((SELECT untamed FROM writer_rankings w WHERE w.user_id=users.id),0)`),
 ]);
}
async function member(db: Database, user: User, issueId: string) {
 await statement(db, `INSERT OR IGNORE INTO issue_members(issue_id,user_id,weight,rank_points) SELECT ?,u.id,COALESCE(b.weight,1),COALESCE(b.rank_points,0) FROM users u LEFT JOIN writer_rankings w ON w.user_id=u.id LEFT JOIN issue_badges b ON b.writer_key=w.writer_key AND b.issue_id=? WHERE u.id=? AND u.registration_id IS NOT NULL`, issueId, issueId, user.id).run();
 return statement(db, 'SELECT weight FROM issue_members WHERE issue_id=? AND user_id=?', issueId, user.id).first<{ weight: number }>();
}
export async function assign(db: Database, user: User, extra = false) {
 const issue = { id: await ensureReviewRound(db) };
 const membership = await member(db, user, issue.id); assert(membership, 'Your BCWO membership is required.', 403);
 await statement(db, `DELETE FROM assignments WHERE issue_id=? AND reviewer_id=? AND NOT EXISTS(SELECT 1 FROM reviews r WHERE r.assignment_id=assignments.id) AND EXISTS(SELECT 1 FROM pieces p WHERE p.id=assignments.piece_id AND (p.status!='pending' OR p.moderation='held'))`, issue.id, user.id).run();
 const existing = await rows<{ extra: number; done: number }>(db, 'SELECT a.extra,CASE WHEN r.user_id IS NULL THEN 0 ELSE 1 END AS done FROM assignments a LEFT JOIN reviews r ON r.assignment_id=a.id WHERE a.issue_id=? AND a.reviewer_id=?', issue.id, user.id);
 if (extra) {
  assert(membership.weight === 2 && existing.filter(item => !item.extra && item.done).length >= 5, 'Finish your five reviews first. Review more is available to The Untamed.', 403);
  assert(existing.filter(item => item.extra && !item.done).length < 1, 'Finish your additional review before requesting another.');
 }
 const needed = extra ? 1 : Math.max(0, 5 - existing.filter(item => !item.extra).length);
 if (!needed) return;
 // Candidate payload never includes manuscripts or identities. Mix rating bands and prioritize coverage.
 const candidates = await rows<{ id: string }>(db, `SELECT p.id FROM pieces p JOIN users owner ON owner.id=p.owner_id
 WHERE ? IS NOT NULL AND p.status='pending' AND p.moderation!='held' AND p.owner_id!=? AND p.consent_at>0
 AND NOT EXISTS(SELECT 1 FROM assignments a WHERE a.piece_id=p.id AND a.reviewer_id=?)
 AND NOT EXISTS(SELECT 1 FROM conflicts c WHERE (c.reviewer_id=? AND c.owner_id=p.owner_id) OR (c.owner_id=? AND c.reviewer_id=p.owner_id))
 AND NOT EXISTS(SELECT 1 FROM assignments a JOIN pieces reciprocal ON reciprocal.id=a.piece_id WHERE a.reviewer_id=p.owner_id AND reciprocal.owner_id=?)
 ORDER BY (SELECT COUNT(*) FROM assignments a WHERE a.piece_id=p.id),CASE WHEN RANDOM()%4=0 THEN 0 ELSE ABS(owner.rank_points-?) END,RANDOM() LIMIT ?`, issue.id, user.id, user.id, user.id, user.id, user.id, user.rank_points, needed);
 // Each insert rechecks quotas so simultaneous clicks cannot exceed the limit.
 if (candidates.length) await db.batch(candidates.map(piece => statement(db, `INSERT OR IGNORE INTO assignments(id,issue_id,piece_id,reviewer_id,weight,extra,created_at)
 SELECT ?,?,?,?, ?,?,? WHERE (SELECT COUNT(*) FROM assignments WHERE issue_id=? AND reviewer_id=? AND extra=0) < CASE WHEN ?=1 THEN 1000000 ELSE 5 END
 AND (?=0 OR NOT EXISTS(SELECT 1 FROM assignments a LEFT JOIN reviews r ON r.assignment_id=a.id WHERE a.issue_id=? AND a.reviewer_id=? AND a.extra=1 AND r.user_id IS NULL))
 AND EXISTS(SELECT 1 FROM pieces WHERE id=? AND status='pending' AND moderation!='held')`, id(), issue.id, piece.id, user.id, membership.weight, extra ? 1 : 0, Date.now(), issue.id, user.id, extra ? 1 : 0, extra ? 1 : 0, issue.id, user.id, piece.id)));
}
export async function desk(db: Database, user: User) {
 await assign(db, user);
 const current = await ensureReviewRound(db);
 const membership = await statement(db, 'SELECT weight FROM issue_members WHERE issue_id=? AND user_id=?', current, user.id).first<{ weight: number }>();
 const assignments = await rows(db, `SELECT a.id,a.extra,CASE WHEN a.issue_id=? THEN 1 ELSE 0 END AS current,p.review_title AS title,p.language,p.genre,CASE WHEN r.user_id IS NULL THEN 0 ELSE 1 END AS completed FROM assignments a JOIN pieces p ON p.id=a.piece_id LEFT JOIN reviews r ON r.assignment_id=a.id WHERE a.reviewer_id=? AND (p.status='pending' OR r.user_id IS NOT NULL) AND p.moderation!='held' ORDER BY a.created_at DESC LIMIT 100`, current, user.id);
 return { assignments, canReviewMore: membership?.weight === 2 };
}
export async function assignedPiece(db: Database, user: User, assignmentId: string) {
 const piece = await statement(db, `SELECT p.review_title AS title,p.review_text AS text,p.language,p.genre,r.rating,r.feedback,r.public_consent AS publicConsent FROM assignments a JOIN pieces p ON p.id=a.piece_id LEFT JOIN reviews r ON r.assignment_id=a.id WHERE a.id=? AND a.reviewer_id=? AND p.owner_id!=? AND p.moderation!='held'`, assignmentId, user.id, user.id).first();
 assert(piece, 'Review not found.', 404); return json(piece);
}
export async function rate(db: Database, user: User, data: Record<string, unknown>, publicPiece = false) {
 assert(Number.isInteger(data.rating) && Number(data.rating) >= 1 && Number(data.rating) <= 10, 'Choose a whole-number rating from 1 to 10.');
 let piece: Piece | null; let assignmentId: string | null = null; let weight: number;
 if (publicPiece) {
  piece = await statement(db, "SELECT * FROM pieces WHERE id=? AND status='accepted' AND moderation='approved'", data.pieceId).first<Piece>();
  assert(piece, 'Published writing not found.', 404);
  const membership = await member(db, user, piece.issue_id); weight = membership?.weight ?? 1;
 } else {
  const assignment = await statement(db, 'SELECT * FROM assignments WHERE id=? AND reviewer_id=?', data.assignmentId, user.id).first<{ id: string; piece_id: string; weight: number }>();
  assert(assignment, 'Review not found.', 404); assignmentId = assignment.id; weight = assignment.weight;
  piece = await statement(db, "SELECT * FROM pieces WHERE id=? AND status IN ('pending','accepted') AND moderation!='held'", assignment.piece_id).first<Piece>();
  assert(piece, 'This review is no longer available.', 409);
 }
 assert(piece.owner_id !== user.id, 'You cannot rate your own writing.', 403);
 const feedback = typeof data.feedback === 'string' ? data.feedback.trim() : '';
 assert(publicPiece || (feedback.length >= 20 && feedback.length <= 2000), 'Write constructive feedback of 20–2,000 characters.');
 const now = Date.now();
 await db.batch([
  statement(db, `INSERT INTO reviews(piece_id,user_id,assignment_id,weight,rating,feedback,public_consent,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)
   ON CONFLICT(piece_id,user_id) DO UPDATE SET rating=excluded.rating,feedback=CASE WHEN ? THEN reviews.feedback ELSE excluded.feedback END,public_consent=CASE WHEN ? THEN reviews.public_consent ELSE excluded.public_consent END,public_approved=CASE WHEN ? THEN reviews.public_approved ELSE 0 END,updated_at=excluded.updated_at`, piece.id, user.id, assignmentId, weight, data.rating, feedback, data.publicConsent === true ? 1 : 0, now, now, publicPiece ? 1 : 0, publicPiece ? 1 : 0, publicPiece ? 1 : 0),
  ...scoreStatements(db, piece.id),
 ]);
 const published = await statement(db, "SELECT id FROM pieces WHERE id=? AND status='accepted'", piece.id).first();
 if (published) await updateRankings(db);
 return json({ saved: true });
}
export async function authorStats(db: Database, user: User, pieceId: string) {
 const piece = await statement(db, 'SELECT score,review_count,status FROM pieces WHERE id=? AND owner_id=?', pieceId, user.id).first();
 assert(piece, 'Writing not found.', 404);
 const distribution = await rows(db, 'SELECT rating,COUNT(*) AS count FROM reviews WHERE piece_id=? GROUP BY rating ORDER BY rating', pieceId);
 const feedback = await rows(db, 'SELECT feedback,rating FROM reviews WHERE piece_id=? AND LENGTH(feedback)>0 ORDER BY created_at', pieceId);
 return json({ ...piece, distribution, feedback });
}
export async function publicPieces(db: Database, pieceId?: string) {
 if (pieceId) {
  const piece = await statement(db, `SELECT id,public_title AS title,public_text AS text,cover_url AS cover,language,genre,score,review_count AS count,published_byline AS byline,published_at AS publishedAt FROM pieces WHERE id=? AND status='accepted' AND moderation='approved'`, pieceId).first();
  assert(piece, 'Writing not found.', 404);
  const reviews = await rows(db, `SELECT r.feedback AS text,u.pen_name AS firstName,1 AS untamed,r.created_at AS timestamp FROM reviews r JOIN users u ON u.id=r.user_id WHERE r.piece_id=? AND r.weight=2 AND r.public_consent=1 AND r.public_approved=1 AND LENGTH(r.feedback)>0 ORDER BY r.created_at LIMIT 100`, pieceId);
  return json({ ...piece, reviews });
 }
 return json({ pieces: await rows(db, `SELECT id,public_title AS title,published_byline AS byline,score,review_count AS count,published_at AS publishedAt FROM pieces WHERE status='accepted' AND moderation='approved' ORDER BY published_at DESC LIMIT 100`) });
}
