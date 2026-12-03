// Shared test data for the student pages. Imported only by tests.
import type { AnswerResult, PublicOnboarding, StudentProgress, StudentViewDto } from "@shared/types";

export const onboarding: PublicOnboarding = {
  categories: [
    {
      id: "c1",
      title: "Welcome & company",
      steps: [
        {
          id: "s1",
          title: "Who are we?",
          body: "We build learning tools. More text here.\nSecond line.",
          questions: [
            {
              id: "q1",
              type: "choice",
              prompt: "What do we build?",
              options: [
                { id: "o1", text: "Boats" },
                { id: "o2", text: "Learning tools" },
                { id: "o3", text: "Bread" },
              ],
            },
            { id: "q2", type: "text", prompt: "What do you look forward to?" },
          ],
        },
        { id: "s2", title: "Team & roles", body: "Meet the team.", questions: [] },
      ],
    },
    {
      id: "c2",
      title: "Everyday & culture",
      steps: [
        {
          id: "s3",
          title: "Communication",
          body: "Where to ask what.",
          questions: [
            {
              id: "q3",
              type: "match",
              prompt: "Match the situation to the channel",
              rows: [
                { id: "r1", left: "Urgent bug" },
                { id: "r2", left: "Lunch plans" },
              ],
              choices: [
                { id: "k9", text: "Chat" },
                { id: "k4", text: "Phone" },
              ],
            },
          ],
        },
        {
          id: "s4",
          title: "Practical",
          body: "How a week looks.",
          questions: [
            {
              id: "q4",
              type: "order",
              prompt: "Put the phases in order",
              items: [
                { id: "i3", text: "Wrap-up" },
                { id: "i1", text: "Intro" },
                { id: "i2", text: "Project work" },
              ],
            },
          ],
        },
      ],
    },
  ],
};

export const emptyProgress = (): StudentProgress => ({ questions: {}, completedStepIds: [] });

export const view = (over: Partial<StudentViewDto> = {}): StudentViewDto => ({
  studentName: "Maja Lindqvist",
  startDate: "2026-01-12",
  endDate: "2026-03-20",
  school: "Chas Academy",
  programme: "Fullstack JavaScript",
  internship: {
    contactName: "Sam Supervisor",
    contactEmail: "sam@example.com",
    contactPhone: "+46 70 000 00 00",
    locationType: "hybrid",
    address: "Main St 1",
    schedule: "Mon-Fri 9-17",
    firstDayInfo: "Day one text",
    project: "Build a thing",
    learningGoals: "Learn React",
    studentInfo: "Likes cats",
    checklist: [
      { id: 1, label: "Sign NDA", description: "", position: 0, doneAt: "2026-01-05T10:00:00.000Z" },
      { id: 2, label: "Get laptop", description: "From IT", position: 1, doneAt: null },
    ],
  },
  company: {
    name: "Chas Academy",
    info: "A company.\nSecond line",
    website: "https://chasacademy.se",
    resources: [
      { kind: "link", title: "Handbook", description: "Read first", url: "https://chasacademy.se/handbook" },
      { kind: "document", title: "NDA", description: "", url: "https://chasacademy.se/nda.pdf" },
    ],
    glossary: "Internship - workplace learning",
    faq: [
      { question: "Dress code?", answer: "Casual" },
      { question: "Lunch?", answer: "At noon" },
    ],
  },
  onboarding,
  progress: emptyProgress(),
  notes: "",
  ...over,
});

export const result = (over: Partial<AnswerResult> = {}): AnswerResult => ({
  correct: true,
  wrong: [],
  explanation: "",
  attempts: 1,
  attemptsLeft: 2,
  solution: null,
  ...over,
});
