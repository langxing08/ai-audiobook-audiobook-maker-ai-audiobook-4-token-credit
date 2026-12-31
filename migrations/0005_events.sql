-- Site measurement events: the store for POST /api/_site/events (the
-- measurement kit), in the shape this migration was first applied with
-- (2026-12-30). 0006_events_schema.sql rebuilds it into the required
-- shipsite_events shape (evt_<16 hex> TEXT id, occurred_at, sid NOT NULL
-- DEFAULT ''), keeping any rows already recorded.
CREATE TABLE IF NOT EXISTS shipsite_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  name TEXT NOT NULL,
  path TEXT NOT NULL DEFAULT '',
  props TEXT NOT NULL DEFAULT '{}',
  sid TEXT,
  site_version_id TEXT
);
CREATE INDEX IF NOT EXISTS idx_shipsite_events_name_ts
  ON shipsite_events (name, ts);
