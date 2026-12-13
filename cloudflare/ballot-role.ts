import { statement, type Database } from './community-db';
export const editorSql = (column = 'registration_id') => `(trim(${column}) GLOB '[eE][dD]-[0-9][0-9][0-9][0-9][0-9][0-9]' OR EXISTS(SELECT 1 FROM editor_links e WHERE e.user_id=${column.replace(/registration_id$/, 'id')} AND e.active=1))`;
export function ballotRole(db: Database, kind: 'piece'|'archive', articleId: string, userId: string) {
 return statement(db,`INSERT OR IGNORE INTO ballot_roles(kind,article_id,user_id,editor) SELECT ?,?,?,CASE WHEN ${editorSql()} THEN 1 ELSE 0 END FROM users WHERE id=? AND registration_id IS NOT NULL`,kind,articleId,userId,userId);
}
