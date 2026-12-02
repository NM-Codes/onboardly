-- Local development example data: Chas Academy as the example company.
-- Only the company name and website are set; everything else is left for the handler to fill in
-- (no invented facts). Run with: npm run db:seed:local
-- This only touches the single template row; it never touches placements.

UPDATE template
SET company_name    = 'Chas Academy',
    company_website = 'https://chasacademy.se'
WHERE id = 1;

DELETE FROM template_checklist_items;
INSERT INTO template_checklist_items (label, description, position) VALUES
  ('Sign the NDA', 'Sample item: replace with your own checklist.', 0),
  ('Get access to the systems you need', 'Sample item.', 1),
  ('Meet your supervisor', 'Sample item.', 2);
