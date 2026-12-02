-- Onboardly: initialt schema. Mallen är en singleton (id = 1); placeringar får en kopia av den.

CREATE TABLE template (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  company_name      TEXT NOT NULL DEFAULT '',
  company_info      TEXT NOT NULL DEFAULT '',
  company_website   TEXT NOT NULL DEFAULT '',
  resources         TEXT NOT NULL DEFAULT '[]',
  contact_name      TEXT NOT NULL DEFAULT '',
  contact_email     TEXT NOT NULL DEFAULT '',
  contact_phone     TEXT NOT NULL DEFAULT '',
  location_type     TEXT NOT NULL DEFAULT 'onsite' CHECK (location_type IN ('remote','hybrid','onsite')),
  address           TEXT NOT NULL DEFAULT '',
  schedule          TEXT NOT NULL DEFAULT '',
  supervisor_info   TEXT NOT NULL DEFAULT '',
  preboarding_info  TEXT NOT NULL DEFAULT '',
  first_day_info    TEXT NOT NULL DEFAULT '',
  first_week_info   TEXT NOT NULL DEFAULT '',
  ongoing_info      TEXT NOT NULL DEFAULT '',
  glossary          TEXT NOT NULL DEFAULT '',
  faq               TEXT NOT NULL DEFAULT '[]'
);

INSERT INTO template (id) VALUES (1);

CREATE TABLE template_checklist_items (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  label       TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  position    INTEGER NOT NULL
);

CREATE TABLE placements (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  company_name      TEXT NOT NULL DEFAULT '',
  company_info      TEXT NOT NULL DEFAULT '',
  company_website   TEXT NOT NULL DEFAULT '',
  resources         TEXT NOT NULL DEFAULT '[]',
  contact_name      TEXT NOT NULL DEFAULT '',
  contact_email     TEXT NOT NULL DEFAULT '',
  contact_phone     TEXT NOT NULL DEFAULT '',
  location_type     TEXT NOT NULL DEFAULT 'onsite' CHECK (location_type IN ('remote','hybrid','onsite')),
  address           TEXT NOT NULL DEFAULT '',
  schedule          TEXT NOT NULL DEFAULT '',
  supervisor_info   TEXT NOT NULL DEFAULT '',
  preboarding_info  TEXT NOT NULL DEFAULT '',
  first_day_info    TEXT NOT NULL DEFAULT '',
  first_week_info   TEXT NOT NULL DEFAULT '',
  ongoing_info      TEXT NOT NULL DEFAULT '',
  glossary          TEXT NOT NULL DEFAULT '',
  faq               TEXT NOT NULL DEFAULT '[]',
  student_name     TEXT NOT NULL,
  student_email    TEXT NOT NULL DEFAULT '',
  start_date       TEXT NOT NULL,
  end_date         TEXT NOT NULL,
  project          TEXT NOT NULL DEFAULT '',
  learning_goals   TEXT NOT NULL DEFAULT '',
  student_info     TEXT NOT NULL DEFAULT '',
  token_hash       TEXT NOT NULL UNIQUE,
  link_revoked_at  TEXT,
  created_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  CHECK (end_date >= start_date)
);

CREATE TABLE checklist_items (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  placement_id INTEGER NOT NULL REFERENCES placements(id) ON DELETE CASCADE,
  label        TEXT NOT NULL,
  description  TEXT NOT NULL DEFAULT '',
  position     INTEGER NOT NULL,
  done_at      TEXT,
  done_by      TEXT
);

CREATE INDEX idx_checklist_items_placement ON checklist_items(placement_id, position);
