import type { Database } from './community-db';
const ready = new WeakMap<Database, Promise<void>>();
/** Additive and retryable: existing production tables, originals and votes are retained. */
export function ensureCommunitySchema(db: Database) {
 let pending = ready.get(db);
 if (!pending) {
  pending = (async()=>{
   const installed=await db.prepare("SELECT value FROM integration_state WHERE key='community-schema-version'").first<{value:string}>().catch(()=>null);
   if(installed?.value==='2026-12-23-desk-access-1')return;
   await db.batch([
   db.prepare('CREATE TABLE IF NOT EXISTS account_profile_cache(user_id TEXT PRIMARY KEY REFERENCES users(id),data TEXT NOT NULL,updated_at INTEGER NOT NULL)'),
   db.prepare('CREATE TABLE IF NOT EXISTS account_manuscript_identities(user_id TEXT NOT NULL REFERENCES users(id),source_id TEXT NOT NULL,registration_id TEXT NOT NULL,PRIMARY KEY(user_id,source_id))'),
   db.prepare("CREATE TABLE IF NOT EXISTS writer_bulletin_versions(kind TEXT NOT NULL CHECK(kind IN ('poll','announcement')),id TEXT NOT NULL,revision INTEGER NOT NULL,write_id TEXT NOT NULL DEFAULT '',updated_at INTEGER NOT NULL,updated_by TEXT NOT NULL,PRIMARY KEY(kind,id))"),
   db.prepare('CREATE TABLE IF NOT EXISTS writer_bulletin_history(kind TEXT NOT NULL,id TEXT NOT NULL,revision INTEGER NOT NULL,payload TEXT NOT NULL,archived_at INTEGER NOT NULL,editor_id TEXT NOT NULL,PRIMARY KEY(kind,id,revision))'),
   db.prepare('CREATE TABLE IF NOT EXISTS writer_poll_vote_history(poll_id TEXT NOT NULL,revision INTEGER NOT NULL,user_id TEXT NOT NULL,choice INTEGER NOT NULL,archived_at INTEGER NOT NULL,PRIMARY KEY(poll_id,revision,user_id))'),
   db.prepare('CREATE TABLE IF NOT EXISTS discussion_threads(id TEXT PRIMARY KEY,root_id TEXT NOT NULL,article_id TEXT NOT NULL,UNIQUE(root_id,article_id))'),
   db.prepare('CREATE TABLE IF NOT EXISTS discussion_replies(id TEXT PRIMARY KEY,thread_id TEXT NOT NULL REFERENCES discussion_threads(id),user_id TEXT NOT NULL REFERENCES users(id),parent_id TEXT REFERENCES discussion_replies(id),private INTEGER NOT NULL CHECK(private IN (0,1)),text TEXT NOT NULL,created_at TEXT NOT NULL)'),
   db.prepare('CREATE INDEX IF NOT EXISTS discussion_replies_thread ON discussion_replies(thread_id,created_at)'),
   db.prepare('CREATE INDEX IF NOT EXISTS discussion_replies_user ON discussion_replies(user_id,created_at)'),
   db.prepare('CREATE TABLE IF NOT EXISTS reply_notifications(id TEXT NOT NULL,user_id TEXT NOT NULL REFERENCES users(id),thread_id TEXT NOT NULL REFERENCES discussion_threads(id),article_id TEXT NOT NULL,title TEXT NOT NULL,text TEXT NOT NULL,created_at TEXT NOT NULL,PRIMARY KEY(id,user_id))'),
   db.prepare("CREATE TABLE IF NOT EXISTS writer_announcements(id TEXT PRIMARY KEY, title TEXT NOT NULL, body TEXT NOT NULL, created_at INTEGER NOT NULL)"),
   db.prepare("CREATE TABLE IF NOT EXISTS writer_polls(id TEXT PRIMARY KEY, question TEXT NOT NULL, options TEXT NOT NULL, created_at INTEGER NOT NULL, closed_at INTEGER)"),
   db.prepare("CREATE TABLE IF NOT EXISTS writer_poll_votes(poll_id TEXT NOT NULL REFERENCES writer_polls(id), user_id TEXT NOT NULL REFERENCES users(id), choice INTEGER NOT NULL, PRIMARY KEY(poll_id,user_id))"),
   db.prepare('CREATE TABLE IF NOT EXISTS account_identities(registration_id TEXT PRIMARY KEY COLLATE NOCASE,user_id TEXT NOT NULL REFERENCES users(id),name TEXT NOT NULL,legacy_token TEXT NOT NULL,linked_at INTEGER NOT NULL)'),
   db.prepare('CREATE TABLE IF NOT EXISTS editor_certificate_issues(id TEXT PRIMARY KEY,user_id TEXT NOT NULL,registration_id TEXT NOT NULL,name TEXT NOT NULL,issued_at INTEGER NOT NULL,day TEXT NOT NULL,UNIQUE(user_id,registration_id,day))'),
   db.prepare('CREATE TABLE IF NOT EXISTS writing_drafts(owner_id TEXT NOT NULL REFERENCES users(id),id TEXT NOT NULL,title TEXT NOT NULL,text TEXT NOT NULL,language TEXT NOT NULL,genre TEXT NOT NULL,revision INTEGER NOT NULL,last_save_id TEXT NOT NULL,updated_at INTEGER NOT NULL,PRIMARY KEY(owner_id,id))'),
   db.prepare('CREATE INDEX IF NOT EXISTS writing_drafts_owner ON writing_drafts(owner_id,updated_at DESC,id)'),
   db.prepare(`CREATE TABLE IF NOT EXISTS editor_leases(source_id TEXT PRIMARY KEY,token TEXT NOT NULL,expires INTEGER NOT NULL)`),
   db.prepare(`CREATE TABLE IF NOT EXISTS publication_calendar(release_at INTEGER PRIMARY KEY,issue_number INTEGER NOT NULL UNIQUE)`),
   db.prepare(`CREATE TABLE IF NOT EXISTS editor_releases(piece_id TEXT PRIMARY KEY,release_at INTEGER NOT NULL,issue_number INTEGER NOT NULL,scheduled_at INTEGER NOT NULL)`),
   db.prepare(`CREATE TABLE IF NOT EXISTS editor_holds(piece_id TEXT PRIMARY KEY,actor TEXT NOT NULL,note TEXT NOT NULL,revisit_at INTEGER NOT NULL,created_at INTEGER NOT NULL)`),
   db.prepare(`CREATE TABLE IF NOT EXISTS editor_feedback(piece_id TEXT NOT NULL,user_id TEXT NOT NULL,text TEXT NOT NULL,public_consent INTEGER NOT NULL,created_at INTEGER NOT NULL,PRIMARY KEY(piece_id,user_id))`),
   db.prepare(`CREATE TABLE IF NOT EXISTS source_owners(source_id TEXT PRIMARY KEY,user_id TEXT NOT NULL)`),
   db.prepare(`CREATE TABLE IF NOT EXISTS writer_notifications(id TEXT PRIMARY KEY,source_id TEXT NOT NULL,article_id TEXT NOT NULL,title TEXT NOT NULL,type TEXT NOT NULL,text TEXT NOT NULL,created_at TEXT NOT NULL)`),
   db.prepare(`CREATE INDEX IF NOT EXISTS writer_notifications_source ON writer_notifications(source_id,created_at)`),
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
  ]);
   await db.prepare("INSERT INTO integration_state(key,value) VALUES('community-schema-version','2026-12-23-desk-access-1') ON CONFLICT(key) DO UPDATE SET value=excluded.value").run();
  })().catch(error => { ready.delete(db); throw error; });
  ready.set(db, pending);
 }
 return pending;
}
