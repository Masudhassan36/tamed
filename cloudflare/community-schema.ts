import type { Database } from './community-db';
const ready = new WeakMap<Database, Promise<void>>();
/** Additive and retryable: existing production tables, originals and votes are retained. */
export function ensureCommunitySchema(db: Database) {
 let pending = ready.get(db);
 if (!pending) {
  pending = db.batch([
   db.prepare(`CREATE TABLE IF NOT EXISTS editor_sources(piece_id TEXT PRIMARY KEY)`),
   db.prepare(`CREATE TABLE IF NOT EXISTS editor_decisions(piece_id TEXT PRIMARY KEY,actor TEXT NOT NULL,decision TEXT NOT NULL CHECK(decision IN ('schedule','publish','reject')),note TEXT NOT NULL DEFAULT '',decided_at INTEGER NOT NULL)`),
   db.prepare(`CREATE TABLE IF NOT EXISTS sheet_records(id TEXT PRIMARY KEY,kind TEXT NOT NULL,state TEXT NOT NULL CHECK(state IN ('live','deleted')),synced_at INTEGER NOT NULL)`),
   db.prepare(`CREATE TABLE IF NOT EXISTS integration_state(key TEXT PRIMARY KEY,value TEXT NOT NULL)`),
   db.prepare(`CREATE TABLE IF NOT EXISTS certificate_issues(id TEXT PRIMARY KEY,user_id TEXT NOT NULL,name TEXT NOT NULL,rank INTEGER NOT NULL,points REAL NOT NULL,issued_at INTEGER NOT NULL,day TEXT NOT NULL,UNIQUE(user_id,day))`),
   db.prepare(`CREATE TABLE IF NOT EXISTS reader_likes(user_id TEXT NOT NULL REFERENCES users(id),article_id TEXT NOT NULL,created_at INTEGER NOT NULL,PRIMARY KEY(user_id,article_id))`),
   db.prepare(`CREATE TABLE IF NOT EXISTS reader_preferences(user_id TEXT PRIMARY KEY REFERENCES users(id),interests TEXT NOT NULL,updated_at INTEGER NOT NULL)`),
   db.prepare(`CREATE TABLE IF NOT EXISTS reading_history(user_id TEXT NOT NULL REFERENCES users(id),article_id TEXT NOT NULL,read_at INTEGER NOT NULL,PRIMARY KEY(user_id,article_id))`),
   db.prepare(`CREATE TABLE IF NOT EXISTS site_feedback(id TEXT PRIMARY KEY,user_id TEXT,name TEXT NOT NULL,target TEXT NOT NULL,message TEXT NOT NULL,created_at INTEGER NOT NULL)`),
   db.prepare(`CREATE TABLE IF NOT EXISTS rating_feedback(article_id TEXT NOT NULL,user_id TEXT NOT NULL REFERENCES users(id),text TEXT NOT NULL,public_consent INTEGER NOT NULL,approved INTEGER NOT NULL,created_at INTEGER NOT NULL,PRIMARY KEY(article_id,user_id))`),
   db.prepare(`CREATE TABLE IF NOT EXISTS editor_links(user_id TEXT PRIMARY KEY REFERENCES users(id),registration_id TEXT NOT NULL UNIQUE,legacy_token TEXT NOT NULL,active INTEGER NOT NULL CHECK(active IN (0,1)),linked_at INTEGER NOT NULL)`),
   db.prepare(`CREATE TABLE IF NOT EXISTS ballot_roles(kind TEXT NOT NULL CHECK(kind IN ('piece','archive')),article_id TEXT NOT NULL,user_id TEXT NOT NULL REFERENCES users(id),editor INTEGER NOT NULL CHECK(editor IN (0,1)),PRIMARY KEY(kind,article_id,user_id))`),
   db.prepare(`CREATE TABLE IF NOT EXISTS archive_ratings(article_id TEXT NOT NULL,user_id TEXT NOT NULL REFERENCES users(id),writer_key TEXT,slug TEXT NOT NULL,title TEXT NOT NULL,rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 10),weight INTEGER NOT NULL CHECK(weight IN(1,2)),created_at INTEGER NOT NULL,PRIMARY KEY(article_id,user_id))`),
   db.prepare('CREATE INDEX IF NOT EXISTS reviews_user ON reviews(user_id)'),
   db.prepare('CREATE INDEX IF NOT EXISTS archive_ratings_writer ON archive_ratings(writer_key)'),
  ]).then(() => undefined).catch(error => { ready.delete(db); throw error; });
  ready.set(db, pending);
 }
 return pending;
}
