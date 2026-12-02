ALTER TABLE template ADD COLUMN onboarding TEXT NOT NULL DEFAULT '{"categories":[]}';
ALTER TABLE placements ADD COLUMN student_notes TEXT NOT NULL DEFAULT '';

CREATE TABLE step_answers (
  placement_id INTEGER NOT NULL REFERENCES placements(id) ON DELETE CASCADE,
  question_id TEXT NOT NULL,
  value TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  correct_at TEXT,
  first_try_correct INTEGER,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (placement_id, question_id)
);

CREATE TABLE step_completions (
  placement_id INTEGER NOT NULL REFERENCES placements(id) ON DELETE CASCADE,
  step_id TEXT NOT NULL,
  completed_at TEXT NOT NULL,
  by_handler INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (placement_id, step_id)
);
