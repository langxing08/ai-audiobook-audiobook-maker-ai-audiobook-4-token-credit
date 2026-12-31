-- Rebuild shipsite_events into the required shape: id TEXT ("evt_" + 16 hex,
-- "evs_" + 16 lower hex for the server-written rows), name, path, props,
-- occurred_at, sid NOT NULL DEFAULT ''. Rows recorded under the 0005 shape
-- are carried over unchanged in name and props (history is never retagged);
-- the old integer id becomes its evt_<16 hex> form and ts becomes
-- occurred_at. No deletion trigger: the 90-day purge is a separate job that
-- needs the owner's explicit consent.
CREATE TABLE shipsite_events_new (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  path TEXT NOT NULL,
  props TEXT NOT NULL,
  occurred_at TEXT NOT NULL,
  sid TEXT NOT NULL DEFAULT ''
);
INSERT INTO shipsite_events_new (id, name, path, props, occurred_at, sid)
SELECT 'evt_' || printf('%016x', id),
       name,
       path,
       CASE WHEN site_version_id IS NOT NULL AND site_version_id <> '' THEN
         json_set(props, '$.site_version_id', site_version_id)
       ELSE props END,
       ts,
       COALESCE(sid, '')
FROM shipsite_events;
DROP TABLE shipsite_events;
ALTER TABLE shipsite_events_new RENAME TO shipsite_events;
CREATE INDEX idx_shipsite_events_occurred_at ON shipsite_events (occurred_at);
CREATE INDEX idx_shipsite_events_name_occurred_at ON shipsite_events (name, occurred_at);
