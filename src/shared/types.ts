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
  supervisorInfo: string;
  preboardingInfo: string;
  firstDayInfo: string;
  firstWeekInfo: string;
  ongoingInfo: string; // free text per phase
  glossary: string;
  faq: FaqItem[];
}
export interface TemplateDto extends OnboardingInfo {
  checklist: { label: string; description: string }[];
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
}
export type StudentViewDto = Omit<PlacementDto, "id" | "studentEmail" | "linkRevokedAt" | "checklist"> & {
  checklist: Omit<ChecklistItem, "doneBy">[];
};
