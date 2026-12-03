-- Workspaces (owner + per-visitor demos) and auth tables. Workspace 1 is always the owner's.
PRAGMA defer_foreign_keys = true;

CREATE TABLE workspaces (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  kind       TEXT NOT NULL CHECK (kind IN ('owner','demo')),
  name       TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  expires_at TEXT
);

INSERT INTO workspaces (id, kind, name) VALUES (1, 'owner', 'My workspace');

-- Rebuild template: the singleton id = 1 becomes workspace_id (one template per workspace).
CREATE TABLE template_new (
  workspace_id INTEGER PRIMARY KEY REFERENCES workspaces(id) ON DELETE CASCADE,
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
  onboarding        TEXT NOT NULL DEFAULT '{"categories":[]}'
);

INSERT INTO template_new (
  workspace_id, company_name, company_info, company_website, resources,
  contact_name, contact_email, contact_phone, location_type, address, schedule,
  supervisor_info, preboarding_info, first_day_info, first_week_info, ongoing_info,
  glossary, faq, onboarding
)
SELECT
  1, company_name, company_info, company_website, resources,
  contact_name, contact_email, contact_phone, location_type, address, schedule,
  supervisor_info, preboarding_info, first_day_info, first_week_info, ongoing_info,
  glossary, faq, onboarding
FROM template;

DROP TABLE template;
ALTER TABLE template_new RENAME TO template;

-- Nullable: SQLite does not allow ADD COLUMN with a REFERENCES clause and a non-NULL default.
ALTER TABLE template_checklist_items ADD COLUMN workspace_id INTEGER REFERENCES workspaces(id) ON DELETE CASCADE;
ALTER TABLE placements ADD COLUMN workspace_id INTEGER REFERENCES workspaces(id) ON DELETE CASCADE;
UPDATE template_checklist_items SET workspace_id = 1;
UPDATE placements SET workspace_id = 1;
CREATE INDEX idx_template_checklist_items_workspace ON template_checklist_items(workspace_id, position);
CREATE INDEX idx_placements_workspace ON placements(workspace_id);

CREATE TABLE users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  username      TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  workspace_id  INTEGER NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_users_workspace ON users(workspace_id);

CREATE TABLE sessions (
  id_hash      TEXT PRIMARY KEY,
  workspace_id INTEGER NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id      INTEGER REFERENCES users(id) ON DELETE CASCADE,
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  expires_at   TEXT NOT NULL
);
CREATE INDEX idx_sessions_workspace ON sessions(workspace_id);
CREATE INDEX idx_sessions_expires ON sessions(expires_at);

CREATE TABLE login_attempts (
  key TEXT NOT NULL,
  at  TEXT NOT NULL
);
CREATE INDEX idx_login_attempts_key ON login_attempts(key, at);

CREATE TABLE email_log (
  workspace_id INTEGER,
  at           TEXT NOT NULL,
  ok           INTEGER NOT NULL
);
CREATE INDEX idx_email_log_workspace ON email_log(workspace_id, at);
