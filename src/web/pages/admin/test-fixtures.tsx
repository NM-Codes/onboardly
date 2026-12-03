import type { AdminOnboardingDto, PlacementDto, TemplateDto } from "@shared/types";
import { render } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router";
import { App } from "../../App";

/** Test data and a helper that renders the whole app at a path (the api module is mocked by each test file). */

export const LINK = "https://onboardly.example.com/s/AbCdEfGhIjKlMnOpQrStUv";

export const placement = (over: Partial<PlacementDto> = {}): PlacementDto => ({
  id: 7, studentName: "Maja Lindqvist", studentEmail: "maja@example.com",
  startDate: "2026-01-12", endDate: "2026-03-20", project: "Build a thing", learningGoals: "Learn", studentInfo: "",
  school: "Chas Academy", programme: "Fullstack JavaScript", stepsDone: 0, stepsTotal: 0,
  companyName: "Chas Academy", companyInfo: "", companyWebsite: "https://chasacademy.se", resources: [],
  contactName: "", contactEmail: "", contactPhone: "", locationType: "hybrid", address: "Main St 1", schedule: "9-17",
  firstDayInfo: "", glossary: "", faq: [],
  linkRevokedAt: null,
  checklist: [
    { id: 11, label: "Sign NDA", description: "", position: 0, doneAt: "2026-01-05T10:00:00.000Z", doneBy: "h@example.com" },
    { id: 12, label: "Get laptop", description: "From IT", position: 1, doneAt: null, doneBy: null },
  ],
  ...over,
});

export const template = (over: Partial<TemplateDto> = {}): TemplateDto => ({
  companyName: "Acme AB", companyInfo: "We build things", companyWebsite: "https://acme.example.com",
  resources: [{ kind: "link", title: "Handbook", description: "Read first", url: "https://acme.example.com/h" }],
  contactName: "Sam", contactEmail: "sam@acme.example.com", contactPhone: "123",
  locationType: "hybrid", address: "Main St 1", schedule: "9-17",
  firstDayInfo: "d",
  glossary: "Internship", faq: [{ question: "Dress code?", answer: "Casual" }],
  checklist: [{ label: "Sign NDA", description: "" }, { label: "Get laptop", description: "From IT" }],
  onboarding: { categories: [] },
  ...over,
});

export const progress = (over: Partial<AdminOnboardingDto> = {}): AdminOnboardingDto => ({
  notes: "", completedStepIds: [], byHandlerStepIds: [], answers: [], ...over,
});

let currentPath = "";
/** The path the app is on (updated on every navigation). */
export const pathname = () => currentPath;

function PathSpy() {
  currentPath = useLocation().pathname;
  return null;
}

export function renderAdmin(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
      <PathSpy />
    </MemoryRouter>,
  );
}
