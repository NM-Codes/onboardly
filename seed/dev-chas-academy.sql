-- Local development sample data: Chas Academy as the example company that receives the interns.
-- All text is SAMPLE content so the app looks complete; replace it on the Template page.
-- Run with: npm run db:seed:local   (local D1 only)
-- This only touches workspace 1's template row and checklist (plus the `dev` account); it never touches placements.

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
    address         = 'Chas Academy, Stockholm office',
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
WHERE workspace_id = 1;

DELETE FROM template_checklist_items WHERE workspace_id = 1;
INSERT INTO template_checklist_items (workspace_id, label, description, position) VALUES
  (1, 'Sign the NDA', 'Read the agreement under Links and documents and sign it on your first day.', 0),
  (1, 'Confirm your start time', 'Reply to Sara''s email to confirm that 09:30 on day one works.', 1),
  (1, 'Read the welcome guide', 'Practical information about the office, lunch and who to contact.', 2),
  (1, 'Get access to your accounts', 'Email, chat, code repository and the project board.', 3),
  (1, 'Set up your laptop', 'Install the tools listed in the welcome guide.', 4),
  (1, 'Meet your supervisor', 'A short introduction call or coffee with Sara before you start.', 5);

-- The guided onboarding: 4 categories, 8 steps, every question type at least once.
-- Same content as seed/onboarding-sample.json (a test checks that they match and that it passes validation).
-- Needs migration 0003 (npm run db:migrate:local) first.
UPDATE template
SET onboarding = '{
    "categories": [
      {
        "id": "welcome",
        "title": "Welcome",
        "steps": [
          {
            "id": "about-us",
            "title": "About Chas Academy",
            "body": "Chas Academy trains developers for the tech industry.\n\n• We work in small, cross-functional teams\n• Students learn by building real products\n• You will be part of a team from day one",
            "questions": [
              {
                "id": "q-about-1",
                "type": "choice",
                "prompt": "How do we mostly work?",
                "options": [
                  {
                    "id": "o7kx",
                    "text": "Alone, one task at a time"
                  },
                  {
                    "id": "o2mq",
                    "text": "In small, cross-functional teams"
                  },
                  {
                    "id": "o9tw",
                    "text": "Only in large departments"
                  }
                ],
                "correctOptionId": "o2mq",
                "explanation": "Teams are small and mix different skills."
              }
            ]
          },
          {
            "id": "your-role",
            "title": "Your role as an intern",
            "body": "You are here to learn and contribute.\n\n• Ask questions early – nobody expects you to know everything\n• Your supervisor is your first contact\n• Share what you are working on in the daily stand-up",
            "questions": [
              {
                "id": "q-role-1",
                "type": "choice",
                "prompt": "True or false: you should wait a few days before asking for help.",
                "options": [
                  {
                    "id": "t4ra",
                    "text": "True"
                  },
                  {
                    "id": "f8zb",
                    "text": "False"
                  }
                ],
                "correctOptionId": "f8zb",
                "explanation": "Ask early. It saves time for everyone."
              },
              {
                "id": "q-role-2",
                "type": "text",
                "prompt": "What do you most want to learn during your internship?"
              }
            ]
          }
        ]
      },
      {
        "id": "how-we-work",
        "title": "How we work",
        "steps": [
          {
            "id": "tools",
            "title": "Tools and communication",
            "body": "These are the tools you will use every day.\n\n• Slack – quick questions and team chat\n• GitHub – code and pull requests\n• Google Calendar – meetings and stand-ups",
            "questions": [
              {
                "id": "q-tools-1",
                "type": "match",
                "prompt": "Match each tool with what we use it for.",
                "pairs": [
                  {
                    "id": "p-slack",
                    "left": "Slack",
                    "right": "Team chat",
                    "rightId": "k9x2"
                  },
                  {
                    "id": "p-github",
                    "left": "GitHub",
                    "right": "Code and pull requests",
                    "rightId": "m3q7"
                  },
                  {
                    "id": "p-cal",
                    "left": "Google Calendar",
                    "right": "Meetings",
                    "rightId": "b8w1"
                  }
                ],
                "explanation": "Slack for chat, GitHub for code, Calendar for meetings."
              }
            ]
          },
          {
            "id": "daily-routine",
            "title": "A normal day",
            "body": "Most days follow the same rhythm.\n\n1. Check Slack and your calendar\n2. Stand-up with your team at 09:15\n3. Focused work on your task\n4. Push your work and write a short update",
            "questions": [
              {
                "id": "q-day-1",
                "type": "order",
                "prompt": "Put the day in the right order.",
                "items": [
                  {
                    "id": "d-check",
                    "text": "Check Slack and your calendar"
                  },
                  {
                    "id": "d-standup",
                    "text": "Stand-up with your team"
                  },
                  {
                    "id": "d-work",
                    "text": "Focused work on your task"
                  },
                  {
                    "id": "d-push",
                    "text": "Push your work and write an update"
                  }
                ],
                "explanation": "Start informed, sync with the team, work, then share."
              }
            ]
          }
        ]
      },
      {
        "id": "security",
        "title": "Security and rules",
        "steps": [
          {
            "id": "confidentiality",
            "title": "Confidentiality",
            "body": "Some information must stay inside the company.\n\n• Never share customer data outside our tools\n• Do not post code or screenshots publicly\n• If you are unsure, ask your supervisor",
            "questions": [
              {
                "id": "q-conf-1",
                "type": "choice",
                "prompt": "You want to show a friend a screenshot of a customer project. What do you do?",
                "options": [
                  {
                    "id": "c5n8",
                    "text": "Post it on social media"
                  },
                  {
                    "id": "z7t4",
                    "text": "Ask your supervisor first"
                  },
                  {
                    "id": "h2v6",
                    "text": "Send it privately"
                  }
                ],
                "correctOptionId": "z7t4",
                "explanation": "Customer work is confidential. Always ask first."
              }
            ]
          },
          {
            "id": "accounts",
            "title": "Accounts and passwords",
            "body": "Keep your accounts safe.\n\n• Use a password manager\n• Turn on two-factor login\n• Lock your screen when you leave",
            "questions": [
              {
                "id": "q-acc-1",
                "type": "choice",
                "prompt": "True or false: it is fine to share your password with a teammate.",
                "options": [
                  {
                    "id": "w4h6",
                    "text": "True"
                  },
                  {
                    "id": "r1j9",
                    "text": "False"
                  }
                ],
                "correctOptionId": "r1j9",
                "explanation": "Never share passwords. Ask for your own access instead."
              }
            ]
          }
        ]
      },
      {
        "id": "getting-started",
        "title": "Getting started",
        "steps": [
          {
            "id": "first-week",
            "title": "Your first week",
            "body": "In your first week you will:\n\n• Meet your team and supervisor\n• Set up your computer and accounts\n• Pick up your first small task",
            "questions": []
          },
          {
            "id": "feedback",
            "title": "Feedback and goals",
            "body": "We follow up on your goals every second week.\n\n• Short check-in with your supervisor\n• You bring one thing that went well and one to improve",
            "questions": [
              {
                "id": "q-fb-1",
                "type": "choice",
                "prompt": "How often do we follow up on your goals?",
                "options": [
                  {
                    "id": "e3p5",
                    "text": "Every second week"
                  },
                  {
                    "id": "y6g2",
                    "text": "Only at the end"
                  },
                  {
                    "id": "u8c4",
                    "text": "Never"
                  }
                ],
                "correctOptionId": "e3p5",
                "explanation": "A short check-in every second week."
              }
            ]
          }
        ]
      }
    ]
  }'
WHERE workspace_id = 1;

-- LOCAL DEVELOPMENT ONLY – never run against production.
-- Development account: username `dev`, password `dev` (hash precomputed with scripts/create-user.mjs).
-- Attached to workspace 1. Re-running the seed keeps the existing row.
INSERT OR IGNORE INTO users (username, password_hash, workspace_id)
VALUES ('dev', 'pbkdf2-sha256$100000$iP07okBV3x2OoNDIKCFeCw$LSg19z9bJQFNgw3mqWx9CzmGgrgGtmUD1Z6ZlpSJEIc', 1);
