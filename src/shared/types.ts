export type LocationType = "remote" | "hybrid" | "onsite";
export interface ResourceLink {
  kind: "link" | "document";
  title: string;
  description: string;
  url: string; // must be http(s)
}
export interface FaqItem {
  question: string;
  answer: string;
}
export interface OnboardingInfo {
  companyName: string;
  companyInfo: string;
  companyWebsite: string;
  resources: ResourceLink[];
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  locationType: LocationType;
  address: string;
  schedule: string;
  firstDayInfo: string;
  glossary: string;
  faq: FaqItem[];
}
export interface TemplateDto extends OnboardingInfo {
  checklist: { label: string; description: string }[];
  onboarding: OnboardingContent;
}
export interface PlacementInput {
  studentName: string;
  studentEmail: string;
  startDate: string;
  endDate: string; // YYYY-MM-DD
  project: string;
  learningGoals: string;
  studentInfo: string;
  school: string; // the student's school (lärosäte)
  programme: string; // the student's programme (utbildning)
}
export interface ChecklistItem {
  id: number;
  label: string;
  description: string;
  position: number;
  doneAt: string | null;
  doneBy: string | null; // done = doneAt != null, otherwise "pending"
}
export interface PlacementDto extends OnboardingInfo, PlacementInput {
  id: number;
  linkRevokedAt: string | null;
  checklist: ChecklistItem[];
  /** Completed steps that still exist in the current template, and the template's step count. */
  stepsDone: number;
  stepsTotal: number;
}
/** What the student's link returns. Personal data comes from the placement, `company` and `onboarding` from the live template. */
export interface StudentViewDto {
  studentName: string;
  startDate: string;
  endDate: string;
  school: string;
  programme: string;
  internship: {
    contactName: string;
    contactEmail: string;
    contactPhone: string;
    locationType: LocationType;
    address: string;
    schedule: string;
    firstDayInfo: string;
    project: string;
    learningGoals: string;
    studentInfo: string;
    checklist: Omit<ChecklistItem, "doneBy">[];
  };
  company: {
    name: string;
    info: string;
    website: string;
    resources: ResourceLink[];
    glossary: string;
    faq: FaqItem[];
  };
  onboarding: PublicOnboarding;
  progress: StudentProgress;
  notes: string;
}

export type QuestionType = "choice" | "text" | "match" | "order";
export interface ChoiceQuestion {
  id: string;
  type: "choice";
  prompt: string;
  options: { id: string; text: string }[];
  correctOptionId: string;
  explanation: string;
}
export interface TextQuestion {
  id: string;
  type: "text";
  prompt: string;
}
export interface MatchQuestion {
  id: string;
  type: "match";
  prompt: string;
  // id identifies the row (left side); rightId identifies the right side shown as a choice.
  // They are independent so the public choices cannot be linked to rows by id.
  pairs: { id: string; left: string; right: string; rightId: string }[];
  explanation: string;
}
export interface OrderQuestion {
  id: string;
  type: "order";
  prompt: string;
  items: { id: string; text: string }[]; // in the correct order
  explanation: string;
}
export type Question = ChoiceQuestion | TextQuestion | MatchQuestion | OrderQuestion;
export interface Step {
  id: string;
  title: string;
  body: string;
  questions: Question[];
}
export interface Category {
  id: string;
  title: string;
  steps: Step[];
}
export interface OnboardingContent {
  categories: Category[];
}

// Public variants: no answer key
export type PublicQuestion =
  | { id: string; type: "choice"; prompt: string; options: { id: string; text: string }[] }
  | { id: string; type: "text"; prompt: string }
  | {
      id: string;
      type: "match";
      prompt: string;
      rows: { id: string; left: string }[];
      choices: { id: string; text: string }[]; // id = pair rightId, never the pair id
    }
  | { id: string; type: "order"; prompt: string; items: { id: string; text: string }[] }; // shuffled
export interface PublicStep {
  id: string;
  title: string;
  body: string;
  questions: PublicQuestion[];
}
export interface PublicCategory {
  id: string;
  title: string;
  steps: PublicStep[];
}
export interface PublicOnboarding {
  categories: PublicCategory[];
}

export type Answer =
  | { optionId: string }
  | { text: string }
  | { pairs: Record<string, string> } // row id (pair id) -> chosen choice id (pair rightId)
  | { order: string[] };
export interface AnswerResult {
  correct: boolean;
  wrong: string[];
  explanation: string; // only after a correct answer or once the tries are used up
  attempts: number;
  attemptsLeft: number;
  solution: Answer | null; // only once a gradable question's tries are used up without a correct answer
}
export interface QuestionProgress {
  attempts: number;
  correct: boolean;
  answer: Answer | null;
  // Filled only in the student view, for a gradable question whose tries are used up without a correct answer.
  solution: Answer | null;
  // Filled with `solution`: the question's explanation, so a reload shows the same as the last try did. "" otherwise.
  explanation: string;
}
export interface StudentProgress {
  questions: Record<string, QuestionProgress>;
  completedStepIds: string[];
}

/** One answered question as the handler sees it. Only questions still in the live template are listed. */
export interface AdminAnswerRow {
  questionId: string;
  stepId: string;
  stepTitle: string;
  type: QuestionType;
  prompt: string;
  attempts: number;
  correct: boolean;
  /** Gradable question, not correct, and MAX_TRIES used: the student was allowed to continue anyway. */
  triesUsedUp: boolean;
  /** null for free text (not graded). */
  firstTryCorrect: boolean | null;
  answer: Answer | null;
}
export interface AdminOnboardingDto {
  notes: string;
  completedStepIds: string[];
  byHandlerStepIds: string[];
  answers: AdminAnswerRow[];
}
export interface QuestionStat {
  questionId: string;
  stepTitle: string;
  prompt: string;
  students: number;
  firstTryCorrect: number;
}

/** Outcome of trying to email a student link. `email` is omitted from responses when nothing was attempted. */
export type EmailResult =
  | { status: "sent" }
  | { status: "not_sent"; reason: "not_configured" | "limit_reached" | "not_allowed" };
