-- Cloud render jobs (deferred at launch: rendering runs in the visitor's
-- browser). Metadata only — manuscript text is never stored here.
CREATE TABLE IF NOT EXISTS render_jobs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  chars INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued',
  result_key TEXT,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
