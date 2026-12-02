-- Which school (läroanstalt) and programme (utbildning) the student attends. Per student, shown to the student and the handler.
ALTER TABLE placements ADD COLUMN school    TEXT NOT NULL DEFAULT '';
ALTER TABLE placements ADD COLUMN programme TEXT NOT NULL DEFAULT '';
