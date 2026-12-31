-- The contact form's store. POST /api/_site/contact inserts here; the
-- index backs the 5-per-hour per-visitor rate limit.
CREATE TABLE IF NOT EXISTS shipsite_contact_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT,
  email TEXT,
  message TEXT NOT NULL,
  visitor_ip TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS shipsite_contact_rate ON shipsite_contact_messages (visitor_ip, created_at);
