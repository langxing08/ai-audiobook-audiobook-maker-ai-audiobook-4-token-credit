-- shipsite_events: the layout kit's behavioral-event store (task_start /
-- task_complete / task_error, cta_click, paywall_shown, price_view).
-- Aggregate events (empty sid) carry no identifiers: the route strips
-- attempt_id / checkout / contact keys before INSERT, and stores sid NULL.
CREATE TABLE IF NOT EXISTS shipsite_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  name TEXT NOT NULL,
  path TEXT NOT NULL DEFAULT '',
  props TEXT NOT NULL DEFAULT '{}',
  sid TEXT,
  site_version_id TEXT
);
CREATE INDEX IF NOT EXISTS idx_shipsite_events_name_ts ON shipsite_events (name, ts);
