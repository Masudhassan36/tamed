import { assert, json, rows, statement, type Database, type User } from './community-db';
import type { WritingDraft } from '../src/types/writing-draft';
const columns = 'id,title,text,language,genre,revision,updated_at AS updatedAt';
const validId = (value: unknown): value is string => typeof value === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value);
/** Private working copies, independent of submissions and editorial review. */
export async function writingDrafts(db: Database, user: User, url: URL, data?: Record<string, unknown>) {
 assert(user.registration_id, 'Sign in with your BCWO registration to keep writing drafts.', 403);
 if (!data) {
  const id = url.searchParams.get('id');
  if (id) { assert(validId(id), 'Draft not found.', 404); const draft = await statement(db, `SELECT ${columns} FROM writing_drafts WHERE owner_id=? AND id=?`, user.id, id).first<WritingDraft>(); assert(draft, 'Draft not found.', 404); return json({ draft }); }
  const offset = Number(url.searchParams.get('offset') || 0); assert(Number.isSafeInteger(offset) && offset >= 0, 'Invalid draft page.');
  const items = await rows(db, 'SELECT id,title,language,genre,revision,updated_at AS updatedAt FROM writing_drafts WHERE owner_id=? ORDER BY updated_at DESC,id LIMIT 51 OFFSET ?', user.id, offset);
  return json({ drafts: items.slice(0, 50), nextOffset: items.length > 50 ? offset + 50 : null });
 }
 assert(validId(data.id) && Number.isSafeInteger(data.revision) && Number(data.revision) >= 0, 'Invalid draft.');
 const id = data.id, revision = Number(data.revision);
 if (data.action === 'delete') {
  const removed = await statement(db, 'DELETE FROM writing_drafts WHERE owner_id=? AND id=? AND revision=? RETURNING id', user.id, id, revision).first();
  if (!removed) { const existing = await statement(db, 'SELECT id FROM writing_drafts WHERE owner_id=? AND id=?', user.id, id).first(); assert(!existing, 'This draft changed on another device. Refresh your drafts before deleting it.', 409); }
  return json({ deleted: true });
 }
 assert(data.action === 'save' && validId(data.saveId), 'Invalid draft request.');
 assert(typeof data.title === 'string' && data.title.length <= 180 && typeof data.text === 'string' && data.text.length <= 150000, 'Use a title up to 180 characters and writing up to 150,000 characters.');
 assert(['English','Bengali'].includes(String(data.language)) && typeof data.genre === 'string' && /^(fiction|poetry|personal-essays|letters|philosophy|criticism|satire|society|flesh|science|sci-fi)$/.test(data.genre), 'Choose a language and category.');
 const existing = await statement(db, `SELECT ${columns},last_save_id AS saveId FROM writing_drafts WHERE owner_id=? AND id=?`, user.id, id).first<WritingDraft & {saveId: string}>();
 if (existing?.saveId === data.saveId) { const {saveId: _saveId, ...draft} = existing; void _saveId; return json({draft}); }
 const now = Date.now();
 const draft = revision === 0
  ? await statement(db, `INSERT OR IGNORE INTO writing_drafts(owner_id,id,title,text,language,genre,revision,last_save_id,updated_at) VALUES(?,?,?,?,?,?,1,?,?) RETURNING ${columns}`, user.id, id, data.title, data.text, data.language, data.genre, data.saveId, now).first<WritingDraft>()
  : await statement(db, `UPDATE writing_drafts SET title=?,text=?,language=?,genre=?,revision=revision+1,last_save_id=?,updated_at=? WHERE owner_id=? AND id=? AND revision=? RETURNING ${columns}`, data.title, data.text, data.language, data.genre, data.saveId, now, user.id, id, revision).first<WritingDraft>();
 assert(draft, 'This draft changed or was removed on another device. Your edits are still here; save them as a separate draft.', 409);
 return json({ draft });
}
