import type { FaqItem, LocationType, OnboardingInfo, PlacementInput, ResourceLink, TemplateDto } from "../shared/types";
import { validateOnboarding } from "./onboardingValidation";

const MAX_TEXT = 10_000;
const MAX_SHORT = 500;
const MAX_LIST = 100;
const LOCATION_TYPES: LocationType[] = ["remote", "hybrid", "onsite"];

type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj => typeof x === "object" && x !== null && !Array.isArray(x);

/** Only http(s) URLs are allowed; blocks javascript:, data: etc. An empty string is "no URL". */
export function isHttpUrl(value: string): boolean {
  try {
    const u = new URL(value);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

function str(o: Obj, key: string, max = MAX_TEXT): string | { error: string } {
  const v = o[key];
  if (typeof v !== "string") return { error: `${key} must be a string` };
  if (v.length > max) return { error: `${key} is too long` };
  return v;
}

/** Validates the fields shared by templates and placements. Returns the clean object or an error message. */
export function validateOnboardingInfo(x: unknown): OnboardingInfo | string {
  if (!isObj(x)) return "body must be an object";

  const out: Record<string, unknown> = {};
  const shortKeys = ["companyName", "companyWebsite", "contactName", "contactEmail", "contactPhone"];
  const textKeys = [
    "companyInfo", "address", "schedule", "supervisorInfo", "preboardingInfo",
    "firstDayInfo", "firstWeekInfo", "ongoingInfo", "glossary",
  ];
  for (const k of shortKeys) {
    const v = str(x, k, MAX_SHORT);
    if (typeof v !== "string") return v.error;
    out[k] = v;
  }
  for (const k of textKeys) {
    const v = str(x, k);
    if (typeof v !== "string") return v.error;
    out[k] = v;
  }

  if (out.companyWebsite !== "" && !isHttpUrl(out.companyWebsite as string)) {
    return "companyWebsite must be an http(s) URL";
  }
  if (!LOCATION_TYPES.includes(x.locationType as LocationType)) return "locationType is invalid";
  out.locationType = x.locationType;

  if (!Array.isArray(x.resources) || x.resources.length > MAX_LIST) return "resources must be a list";
  const resources: ResourceLink[] = [];
  for (const r of x.resources) {
    if (!isObj(r)) return "resource must be an object";
    if (r.kind !== "link" && r.kind !== "document") return "resource kind is invalid";
    const title = str(r, "title", MAX_SHORT);
    const description = str(r, "description", MAX_TEXT);
    const url = str(r, "url", 2000);
    if (typeof title !== "string") return title.error;
    if (typeof description !== "string") return description.error;
    if (typeof url !== "string") return url.error;
    if (title === "") return "resource title is required";
    if (!isHttpUrl(url)) return "resource url must be an http(s) URL";
    resources.push({ kind: r.kind, title, description, url });
  }
  out.resources = resources;

  if (!Array.isArray(x.faq) || x.faq.length > MAX_LIST) return "faq must be a list";
  const faq: FaqItem[] = [];
  for (const f of x.faq) {
    if (!isObj(f)) return "faq item must be an object";
    const question = str(f, "question", MAX_SHORT);
    const answer = str(f, "answer", MAX_TEXT);
    if (typeof question !== "string") return question.error;
    if (typeof answer !== "string") return answer.error;
    if (question === "") return "faq question is required";
    faq.push({ question, answer });
  }
  out.faq = faq;

  return out as unknown as OnboardingInfo;
}

export function validateChecklistEntry(x: unknown): { label: string; description: string } | string {
  if (!isObj(x)) return "checklist item must be an object";
  const label = str(x, "label", MAX_SHORT);
  const description = str(x, "description", MAX_TEXT);
  if (typeof label !== "string") return label.error;
  if (typeof description !== "string") return description.error;
  if (label.trim() === "") return "checklist label is required";
  return { label, description };
}

export function validateTemplate(x: unknown): TemplateDto | string {
  const info = validateOnboardingInfo(x);
  if (typeof info === "string") return info;
  const raw = (x as Obj).checklist;
  if (!Array.isArray(raw) || raw.length > MAX_LIST) return "checklist must be a list";
  const checklist: TemplateDto["checklist"] = [];
  for (const item of raw) {
    const c = validateChecklistEntry(item);
    if (typeof c === "string") return c;
    checklist.push(c);
  }
  const onboarding = validateOnboarding((x as Obj).onboarding);
  if (typeof onboarding === "string") return onboarding;
  return { ...info, checklist, onboarding };
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
function isRealDate(s: string): boolean {
  if (!DATE_RE.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(s);
}

export function validatePlacementInput(x: unknown): PlacementInput | string {
  if (!isObj(x)) return "body must be an object";
  const out: Record<string, string> = {};
  for (const [k, max] of [
    ["studentName", MAX_SHORT], ["studentEmail", MAX_SHORT], ["startDate", 10], ["endDate", 10],
    ["project", MAX_TEXT], ["learningGoals", MAX_TEXT], ["studentInfo", MAX_TEXT],
    ["school", MAX_SHORT], ["programme", MAX_SHORT],
  ] as const) {
    const v = str(x, k, max);
    if (typeof v !== "string") return v.error;
    out[k] = v;
  }
  if (out.studentName!.trim() === "") return "studentName is required";
  if (!isRealDate(out.startDate!)) return "startDate must be a valid YYYY-MM-DD date";
  if (!isRealDate(out.endDate!)) return "endDate must be a valid YYYY-MM-DD date";
  if (out.endDate! < out.startDate!) return "endDate must not be before startDate";
  return out as unknown as PlacementInput;
}

/** `done` for a checklist PATCH. */
export function validateChecklistPatch(
  x: unknown,
): { label?: string; description?: string; done?: boolean } | string {
  if (!isObj(x)) return "body must be an object";
  const out: { label?: string; description?: string; done?: boolean } = {};
  if ("label" in x) {
    const v = str(x, "label", MAX_SHORT);
    if (typeof v !== "string") return v.error;
    if (v.trim() === "") return "checklist label is required";
    out.label = v;
  }
  if ("description" in x) {
    const v = str(x, "description");
    if (typeof v !== "string") return v.error;
    out.description = v;
  }
  if ("done" in x) {
    if (typeof x.done !== "boolean") return "done must be a boolean";
    out.done = x.done;
  }
  return out;
}
