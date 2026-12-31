-- Accounts and sessions. Sign-in is deferred at launch (free-first): no
-- rows exist until the auth flow ships, but the schema is in place so the
-- session-reading API routes can go live with it without another migration.
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  google_sub TEXT UNIQUE,
  email TEXT NOT NULL,
  tier TEXT NOT NULL DEFAULT 'free',
  credits_balance INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

-- Metered counts, keyed per visitor (free) or account (paid).
CREATE TABLE IF NOT EXISTS usage_counters (
  visitor_key TEXT NOT NULL,
  day TEXT NOT NULL,
  chars_used INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (visitor_key, day)
);
