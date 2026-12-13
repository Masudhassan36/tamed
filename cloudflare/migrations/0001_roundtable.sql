CREATE TABLE users (
 id TEXT PRIMARY KEY, google_sub TEXT NOT NULL UNIQUE, email TEXT NOT NULL UNIQUE,
 real_name TEXT NOT NULL, pen_name TEXT NOT NULL, pen_changed_at INTEGER NOT NULL DEFAULT 0,
 registration_id TEXT, legacy_token TEXT, linked_at INTEGER NOT NULL DEFAULT 0,
 rank INTEGER, rank_points REAL NOT NULL DEFAULT 0, untamed INTEGER NOT NULL DEFAULT 0, library_migrated INTEGER NOT NULL DEFAULT 0,
 last_read TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX registered_identity ON users(registration_id) WHERE registration_id IS NOT NULL;
CREATE TABLE sessions (hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), expires INTEGER NOT NULL);
CREATE INDEX sessions_expiry ON sessions(expires);
CREATE TABLE login_nonces (hash TEXT PRIMARY KEY, expires INTEGER NOT NULL);
CREATE TABLE annotations (user_id TEXT NOT NULL REFERENCES users(id), id TEXT NOT NULL, slug TEXT NOT NULL, data TEXT NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY(user_id,id));
CREATE INDEX annotations_article ON annotations(user_id,slug,updated_at);
CREATE TABLE issues (
 id TEXT PRIMARY KEY, title TEXT NOT NULL, starts_at INTEGER NOT NULL, ends_at INTEGER NOT NULL,
 snapshot_ready INTEGER NOT NULL DEFAULT 0,
 state TEXT NOT NULL DEFAULT 'review' CHECK(state IN ('review','closed')),
 CHECK(starts_at < ends_at)
);
CREATE TABLE pieces (
 id TEXT PRIMARY KEY, issue_id TEXT NOT NULL REFERENCES issues(id), owner_id TEXT NOT NULL REFERENCES users(id),
 submission_id TEXT NOT NULL UNIQUE, review_title TEXT NOT NULL, review_text TEXT NOT NULL,
 public_title TEXT NOT NULL, public_text TEXT NOT NULL, cover_url TEXT NOT NULL DEFAULT '',
 language TEXT NOT NULL, genre TEXT NOT NULL, consent_at INTEGER NOT NULL,
 moderation TEXT NOT NULL DEFAULT 'pending' CHECK(moderation IN ('pending','approved','held')),
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','accepted','rejected','held')),
 score REAL, review_count INTEGER NOT NULL DEFAULT 0, published_byline TEXT, published_at INTEGER,
 created_at INTEGER NOT NULL
);
CREATE INDEX pieces_issue ON pieces(issue_id,status,moderation);
CREATE INDEX pieces_owner ON pieces(owner_id,created_at);
CREATE TABLE issue_members (
 issue_id TEXT NOT NULL REFERENCES issues(id), user_id TEXT NOT NULL REFERENCES users(id),
 weight INTEGER NOT NULL CHECK(weight IN (1,2)), rank_points REAL NOT NULL,
 PRIMARY KEY(issue_id,user_id)
);
CREATE TABLE issue_badges(issue_id TEXT NOT NULL REFERENCES issues(id),writer_key TEXT NOT NULL,weight INTEGER NOT NULL,rank_points REAL NOT NULL,PRIMARY KEY(issue_id,writer_key));
CREATE TABLE assignments (
 id TEXT PRIMARY KEY, issue_id TEXT NOT NULL REFERENCES issues(id), piece_id TEXT NOT NULL REFERENCES pieces(id),
 reviewer_id TEXT NOT NULL REFERENCES users(id), weight INTEGER NOT NULL CHECK(weight IN (1,2)),
 extra INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL,
 UNIQUE(piece_id,reviewer_id)
);
CREATE INDEX reviewer_assignments ON assignments(reviewer_id,issue_id,extra);
CREATE TABLE reviews (
 piece_id TEXT NOT NULL REFERENCES pieces(id), user_id TEXT NOT NULL REFERENCES users(id),
 assignment_id TEXT UNIQUE REFERENCES assignments(id), weight INTEGER NOT NULL CHECK(weight IN (1,2)),
 rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 10),
 feedback TEXT NOT NULL, public_consent INTEGER NOT NULL DEFAULT 0,
 public_approved INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
 PRIMARY KEY(piece_id,user_id)
);
CREATE TABLE conflicts (reviewer_id TEXT NOT NULL REFERENCES users(id), owner_id TEXT NOT NULL REFERENCES users(id), PRIMARY KEY(reviewer_id,owner_id));
CREATE TABLE likes (article_id TEXT NOT NULL, user_id TEXT NOT NULL REFERENCES users(id), created_at TEXT NOT NULL, PRIMARY KEY(article_id,user_id));
CREATE INDEX article_likes ON likes(article_id);
CREATE TABLE comments (id TEXT PRIMARY KEY, article_id TEXT NOT NULL, user_id TEXT NOT NULL REFERENCES users(id), text TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE INDEX article_comments ON comments(article_id,created_at);
CREATE INDEX user_comments ON comments(user_id,created_at);
CREATE TABLE activity (id TEXT PRIMARY KEY, owner_id TEXT NOT NULL REFERENCES users(id), article_id TEXT NOT NULL, type TEXT NOT NULL, text TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE INDEX owner_activity ON activity(owner_id,created_at);
CREATE TABLE audit (id TEXT PRIMARY KEY, action TEXT NOT NULL, actor TEXT NOT NULL, target TEXT NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE writer_rankings (writer_key TEXT PRIMARY KEY, name TEXT NOT NULL, user_id TEXT UNIQUE REFERENCES users(id), legacy_points REAL NOT NULL, legacy_total REAL NOT NULL, legacy_count INTEGER NOT NULL, points REAL NOT NULL, average REAL, rank INTEGER, untamed INTEGER NOT NULL DEFAULT 0);
CREATE TABLE article_owners(article_id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id));
CREATE INDEX owned_articles ON article_owners(user_id);
