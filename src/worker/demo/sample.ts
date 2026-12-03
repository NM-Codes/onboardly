// The ONE copy of the sample content: used by the demo sandbox, and checked against
// seed/dev-chas-academy.sql and the tests. Change the text here AND in the seed SQL (a test compares them).
import type { OnboardingContent, TemplateDto } from "../../shared/types";
import onboardingJson from "../../../seed/onboarding-sample.json";

export const sampleOnboarding = onboardingJson as OnboardingContent;

export const sampleTemplate: TemplateDto = {
  companyName: "Chas Academy",
  companyWebsite: "https://chasacademy.se",
  companyInfo:
    "Chas Academy is a tech company built around real work. Our teams build projects with and for companies, and interns join those teams as colleagues from day one.\n\nWe value curiosity, honest feedback and learning by doing. You will get a supervisor, real tasks and a team that wants you to succeed.",
  resources: [
    { kind: "link", title: "Our programmes", description: "See what you and your colleagues are working on at Chas Academy", url: "https://chasacademy.se" },
    { kind: "link", title: "Chas Playground", description: "How we practise with hackathons, sharp assignments and judged demos", url: "https://chasacademy.se" },
    { kind: "document", title: "Non-disclosure agreement (NDA)", description: "Read it before you sign on your first day", url: "https://example.com/nda.pdf" },
    { kind: "document", title: "Welcome guide", description: "Practical information for your first week", url: "https://example.com/welcome-guide.pdf" },
  ],
  contactName: "Sara Lindqvist",
  contactEmail: "sara.lindqvist@example.com",
  contactPhone: "+46 70 123 45 67",
  locationType: "hybrid",
  address: "Chas Academy, Stockholm office",
  schedule: "Monday to Friday, 09:00–17:00.\nStand-up every morning at 09:15. Remote days are agreed with your supervisor.",
  firstDayInfo:
    "Arrive at 09:30 and ask for Sara at the reception.\n• Meet the team and get a tour of the office\n• Pick up your laptop and sign the NDA\n• Lunch with your team",
  glossary:
    "Internship (LIA): learning at work, the workplace part of your education.\nStand-up: a short morning meeting at 09:15.\nOnboarding: everything that helps you get started in a new workplace.\nPull request: a proposed code change that a colleague reviews before it is merged.\nSprint: a short, fixed period of work, usually one or two weeks.",
  faq: [
    { question: "What should I wear?", answer: "Everyday clothes. There is no dress code, so wear what you feel comfortable in." },
    { question: "What do I do if I get sick?", answer: "Let Sara know as early as you can, preferably before 09:00 by message or phone. Rest and get well." },
    { question: "Do I need to bring my own laptop?", answer: "No. You get a laptop on your first day. You are welcome to bring your own charger and headphones." },
    { question: "What if I have not been given access to a system?", answer: "Tell Sara or write in the team channel. Access is usually fixed within a day." },
    { question: "How often do I meet my supervisor?", answer: "You have a short check-in with Sara every week, and you can always ask for extra time." },
    { question: "Do I have to sign anything?", answer: "Yes, the non-disclosure agreement (NDA) on your first day. You can read it in advance under Links and documents." },
  ],
  checklist: [
    { label: "Sign the NDA", description: "Read the agreement under Links and documents and sign it on your first day." },
    { label: "Confirm your start time", description: "Reply to Sara's email to confirm that 09:30 on day one works." },
    { label: "Read the welcome guide", description: "Practical information about the office, lunch and who to contact." },
    { label: "Get access to your accounts", description: "Email, chat, code repository and the project board." },
    { label: "Set up your laptop", description: "Install the tools listed in the welcome guide." },
    { label: "Meet your supervisor", description: "A short introduction call or coffee with Sara before you start." },
  ],
  onboarding: sampleOnboarding,
};

/** Sample students. `progress` is played back through the real grading path by createDemo. */
export type SampleStudent = {
  studentName: string;
  studentEmail: string;
  project: string;
  learningGoals: string;
  school: string;
  programme: string;
  /** How many steps (in display order) are completed. */
  stepsDone: number;
  /** The step (by id) that has a question answered wrong until its tries are used up, if any. */
  usedAllTriesOn?: string;
  /** Extra partial progress: answers questions in this step without completing it. */
  startedStepId?: string;
  note?: string;
};

export const sampleFreeTextAnswer = "I want to learn how a real team plans, reviews and ships software together.";

export const sampleStudents: SampleStudent[] = [
  {
    studentName: "Maja Berg",
    studentEmail: "maja.berg@example.com",
    project: "Internal dashboard for the support team",
    learningGoals: "Learn code review, testing and how a team plans its work.",
    school: "Chas Academy",
    programme: "Fullstack JavaScript developer",
    stepsDone: 8,
    usedAllTriesOn: "confidentiality",
  },
  {
    studentName: "Omar Haddad",
    studentEmail: "omar.haddad@example.com",
    project: "Accessibility improvements in the customer portal",
    learningGoals: "Get comfortable with React and working in sprints.",
    school: "Chas Academy",
    programme: "Frontend developer",
    stepsDone: 3,
    startedStepId: "daily-routine",
    note: "Remember to ask Sara about access to the code repository.",
  },
  {
    studentName: "Elin Strand",
    studentEmail: "elin.strand@example.com",
    project: "API integration for the booking system",
    learningGoals: "Learn Node.js and how to design a small API.",
    school: "Chas Academy",
    programme: "Backend developer",
    stepsDone: 0,
  },
];
