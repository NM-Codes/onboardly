import type { PlacementInput } from "@shared/types";
import { Input } from "@/components/motion/input";
import { TextArea } from "./form";

/** The per-student fields, shared by the "new student" form and the student detail page. */
export function StudentFields({
  value,
  onChange,
}: {
  value: PlacementInput;
  onChange: (patch: Partial<PlacementInput>) => void;
}) {
  return (
    <>
      <div className="grid gap-4 md:grid-cols-2">
        <Input label="Student name" value={value.studentName} onChange={(v) => onChange({ studentName: v })} />
        <Input label="Student email" type="email" value={value.studentEmail} onChange={(v) => onChange({ studentEmail: v })} />
        <Input label="School" value={value.school} onChange={(v) => onChange({ school: v })} />
        <Input label="Programme" value={value.programme} onChange={(v) => onChange({ programme: v })} />
        <Input label="Start date" type="date" value={value.startDate} onChange={(v) => onChange({ startDate: v })} />
        <Input label="End date" type="date" value={value.endDate} onChange={(v) => onChange({ endDate: v })} />
      </div>
      <TextArea label="Internship project" rows={3} value={value.project} onChange={(v) => onChange({ project: v })} />
      <TextArea label="Learning goals" rows={3} value={value.learningGoals} onChange={(v) => onChange({ learningGoals: v })} />
      <TextArea label="About the student" rows={3} value={value.studentInfo} onChange={(v) => onChange({ studentInfo: v })} />
    </>
  );
}
