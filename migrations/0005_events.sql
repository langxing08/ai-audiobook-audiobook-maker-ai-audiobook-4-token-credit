-- The measurement kit's first-party event store. POST /api/_site/events
-- inserts each row the page's own kit reports (page_view / tool steps /
-- funnel marks); nothing else reads or writes it. No visitor identifier,
-- book content or raw text ever arrives here — only name, path, flat
-- props tags and, in session mode, the visit id. This is the schema the
-- live preview and production databases already carry.
CREATE TABLE IF NOT EXISTS shipsite_events (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  path TEXT NOT NULL,
  props TEXT NOT NULL,
  occurred_at TEXT NOT NULL,
  sid TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS shipsite_events_sid ON shipsite_events (sid, occurred_at);
CREATE INDEX IF NOT EXISTS shipsite_events_name ON shipsite_events (name, occurred_at);
