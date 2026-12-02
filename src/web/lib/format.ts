import type { PlacementInput } from "@shared/types";

const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const dateTime = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });

/** "2026-01-12" -> "12 Jan 2026". Dates are calendar days, so always formatted in UTC. */
export const formatDate = (iso: string) => day.format(new Date(`${iso.slice(0, 10)}T00:00:00Z`));
export const formatDateTime = (iso: string) => `${dateTime.format(new Date(iso))} UTC`;

/** Client-side checks that give a quick message; the API validates again. Returns an error or null. */
export function validateStudent(i: Pick<PlacementInput, "studentName" | "startDate" | "endDate">): string | null {
  if (i.studentName.trim() === "") return "Enter the student's name.";
  if (!i.startDate) return "Choose a start date.";
  if (!i.endDate) return "Choose an end date.";
  if (i.endDate < i.startDate) return "The end date cannot be before the start date.";
  return null;
}
