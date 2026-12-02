-- Local development sample data: Chas Academy as the example company that receives the interns.
-- All text is SAMPLE content so the app looks complete; replace it on the Template page.
-- Run with: npm run db:seed:local   (local D1 only)
-- This only touches the single template row and its checklist; it never touches placements.

UPDATE template
SET company_name    = 'Chas Academy',
    company_website = 'https://chasacademy.se',
    company_info    = 'Chas Academy is a tech company built around real work. Our teams build projects with and for companies, and interns join those teams as colleagues from day one.' || char(10) || char(10) || 'We value curiosity, honest feedback and learning by doing. You will get a supervisor, real tasks and a team that wants you to succeed.',
    resources       = '[
      {"kind":"link","title":"Our programmes","description":"See what you and your colleagues are working on at Chas Academy","url":"https://chasacademy.se"},
      {"kind":"link","title":"Chas Playground","description":"How we practise with hackathons, sharp assignments and judged demos","url":"https://chasacademy.se"},
      {"kind":"document","title":"Non-disclosure agreement (NDA)","description":"Read it before you sign on your first day","url":"https://example.com/nda.pdf"},
      {"kind":"document","title":"Welcome guide","description":"Practical information for your first week","url":"https://example.com/welcome-guide.pdf"}
    ]',
    contact_name    = 'Sara Lindqvist',
    contact_email   = 'sara.lindqvist@example.com',
    contact_phone   = '+46 70 123 45 67',
    location_type   = 'hybrid',
    address         = 'Stockholm office' || char(10) || 'Ask at the reception on the ground floor',
    schedule        = 'Monday to Friday, 09:00–17:00.' || char(10) || 'Stand-up every morning at 09:15. Remote days are agreed with your supervisor.',
    supervisor_info = 'Sara has time set aside in her calendar to coach you throughout the internship. Get in touch if anything is unclear.',
    preboarding_info = 'Tech and access' || char(10) || 'We set up your accounts and tools before you start. You will get an email when everything is ready.' || char(10) || char(10) || 'Agreement' || char(10) || 'You sign the NDA on your first day. You can find it under Links and documents.',
    first_day_info  = 'Arrive at 09:30 and ask for Sara at the reception.' || char(10) || '• Meet the team and get a tour of the office' || char(10) || '• Pick up your laptop and sign the NDA' || char(10) || '• Lunch with your team',
    first_week_info = 'Introduction to the business' || char(10) || 'A short walkthrough of our customers and how the team contributes.' || char(10) || char(10) || 'Shadowing' || char(10) || 'Sit with colleagues and follow meetings and daily work to see how the processes work.' || char(10) || char(10) || 'Your project' || char(10) || 'A limited project you finish during the internship, together with two developers.',
    ongoing_info    = 'Weekly check-ins' || char(10) || '15–30 minutes every week. You and Sara go through feedback, questions and anything your education requires.' || char(10) || char(10) || 'Networking' || char(10) || 'Have a coffee with people in other roles. It gives you a broader picture of the industry.' || char(10) || char(10) || 'Wrap-up' || char(10) || 'We finish with an evaluation conversation and fill in any certificate your education needs.',
    glossary        = 'Internship (LIA): learning at work, the workplace part of your education.' || char(10) || 'Stand-up: a short morning meeting at 09:15.' || char(10) || 'Onboarding: everything that helps you get started in a new workplace.' || char(10) || 'Pull request: a proposed code change that a colleague reviews before it is merged.' || char(10) || 'Sprint: a short, fixed period of work, usually one or two weeks.',
    faq             = '[
      {"question":"What should I wear?","answer":"Everyday clothes. There is no dress code, so wear what you feel comfortable in."},
      {"question":"What do I do if I get sick?","answer":"Let Sara know as early as you can, preferably before 09:00 by message or phone. Rest and get well."},
      {"question":"Do I need to bring my own laptop?","answer":"No. You get a laptop on your first day. You are welcome to bring your own charger and headphones."},
      {"question":"What if I have not been given access to a system?","answer":"Tell Sara or write in the team channel. Access is usually fixed within a day."},
      {"question":"How often do I meet my supervisor?","answer":"You have a short check-in with Sara every week, and you can always ask for extra time."},
      {"question":"Do I have to sign anything?","answer":"Yes, the non-disclosure agreement (NDA) on your first day. You can read it in advance under Links and documents."}
    ]'
WHERE id = 1;

DELETE FROM template_checklist_items;
INSERT INTO template_checklist_items (label, description, position) VALUES
  ('Sign the NDA', 'Read the agreement under Links and documents and sign it on your first day.', 0),
  ('Confirm your start time', 'Reply to Sara''s email to confirm that 09:30 on day one works.', 1),
  ('Read the welcome guide', 'Practical information about the office, lunch and who to contact.', 2),
  ('Get access to your accounts', 'Email, chat, code repository and the project board.', 3),
  ('Set up your laptop', 'Install the tools listed in the welcome guide.', 4),
  ('Meet your supervisor', 'A short introduction call or coffee with Sara before you start.', 5);
